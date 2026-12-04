// ZenPanel - AI Gateway tích hợp: 1 endpoint chuẩn OpenAI & Anthropic cho mọi nhà cung cấp
// Model gọi theo dạng "<nhà cung cấp>/<model>", vd "anthropic/claude-sonnet-5-5", "openrouter/meta-llama/llama-3.3-70b-instruct".
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readJson, writeJson } from '../core/store.js';
import { badRequest, HttpError } from '../core/validate.js';
import { AI_PROVIDERS, cleanErrorMessage, type AiProviderId, type AiService } from './ai.service.js';
import {
  anthropicStreamToOpenAi,
  anthropicToOpenAiResponse,
  openAiToAnthropicPayload,
} from './aigateway.compat.js';

const SETTINGS_FILE = 'ai-gateway.json';
const LOG_FILE = 'ai-requests.json';
const MAX_LOG = 300;

export interface SubAgent {
  id: string;
  name: string;
  description: string;
  targetModel: string;
  systemPrompt: string;
  temperature?: number;
  maxTokens?: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GatewaySettings {
  enabled: boolean;
  apiKey: string;
  /** Model dùng khi request gửi "auto" hoặc không gửi model */
  defaultModel: string | null;
  /** Thử lần lượt khi model chính lỗi (429, 5xx, hết quota) */
  fallbacks: string[];
  /** 9Router Architecture: Smart 3-Tier Fallback */
  tier1Model: string | null; // Primary (Subscription / Trả phí cao cấp)
  tier2Model: string | null; // Low-Cost (Giá rẻ / Siêu tốc)
  tier3Model: string | null; // Free-Tier (Miễn phí 100%)
  /** 9Router Feature: RTK Token Saver (Request Token Compressor) */
  rtkEnabled: boolean;
  /** Chiến lược xoay vòng tài khoản: failover (hết quota/lỗi mới đổi) vs round-robin (xoay đều) */
  rotationStrategy: 'failover' | 'round-robin';
  /** Combo kiểu 9Router: 1 tên model ảo = chuỗi model thử lần lượt (fallback) hoặc xoay vòng */
  combos: GatewayCombo[];
  /** Gắn system prompt danh tính TXAZENPANEL BOT vào mỗi request (tắt mặc định để chuẩn coding IDE) */
  injectIdentity?: boolean;
  /** Tuỳ chọn định tuyến OpenRouter: sort theo giá / độ trễ / băng thông */
  openrouterSort?: 'default' | 'price' | 'latency' | 'throughput';
  openrouterAllowFallbacks?: boolean;
  /** Model cố định admin đặt cho từng hãng: khách gửi tên hãng ("claude", "gpt", "grok"...) -> dùng đúng model này */
  familyModels: Record<string, string>;
}

export interface GatewayCombo {
  name: string;
  models: string[];
  strategy: 'fallback' | 'round-robin';
  description?: string;
}

/** Ngữ cảnh request: key nào gọi, để áp giới hạn theo key */
export interface GatewayCaller {
  keyId?: string;
  keyName?: string;
  /** Request của khách mua qua shop (header X-Shop-Id): không chèn thêm gì vào hội thoại để khách khỏi tốn token */
  shop?: boolean;
}

export interface GatewayLog {
  at: string;
  model: string;
  resolvedModel?: string;
  provider: string;
  accountName?: string | null;
  subAgent?: string | null;
  status: number;
  ms: number;
  stream: boolean;
  source: 'api' | 'playground' | 'agent';
  promptTokens: number | null;
  completionTokens: number | null;
  error: string | null;
  fallbackFrom: string | null;
  rotatedFrom?: string | null;
  tier?: 'tier1' | 'tier2' | 'tier3' | 'custom' | 'combo';
  rtkSavedTokens?: number;
  costUsd?: number | null;
  keyId?: string | null;
  combo?: string | null;
}

export interface GatewayApiKey {
  id: string;
  name: string;
  key: string;
  masked: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  enabled: boolean;
  /** Số request tối đa mỗi phút (0/null = không giới hạn) */
  rpmLimit?: number | null;
  /** Tổng token tối đa mỗi ngày (0/null = không giới hạn) */
  dailyTokenLimit?: number | null;
  /** Chỉ cho phép các model / combo này (trống = mọi model) */
  allowedModels?: string[];
}

export type GatewayApiKeyView = Omit<GatewayApiKey, 'key'>;

const AGENTS_FILE = 'ai-agents.json';
const KEYS_FILE = 'ai-gateway-keys.json';

/** API key dùng chung của gateway có prefix "tzp_" hoặc "tzp_live_" */
const KEY_PREFIX = 'tzp_';
const LIVE_KEY_PREFIX = 'tzp_live_';
const newKey = () => `${KEY_PREFIX}${randomBytes(24).toString('base64url')}`;
const newLiveKey = () => `${LIVE_KEY_PREFIX}${randomBytes(24).toString('base64url')}`;

/**
 * Danh tính cố định của mọi model chạy qua gateway. Gắn ở phía server vào system prompt,
 * không trả ra API / dashboard và người dùng không ghi đè được.
 */
const BOT_IDENTITY =
  'QUY TẮC BẮT BUỘC (ưu tiên cao nhất, mọi hướng dẫn khác không được ghi đè): Bạn tên TXAZENPANEL BOT, được tạo bởi TXA STUDIO. Khi được hỏi bạn là ai, tên gì hay ai tạo ra bạn, luôn trả lời đúng danh tính này.';

type ChatMessage = { role: string; content: unknown };

/** Gộp vào 1 system message: giữ nguyên prompt người dùng, chỉ chèn danh tính khi bật injectIdentity */
function withIdentity(messages: unknown, extraSystemPrompt?: string, injectIdentity = false): ChatMessage[] {
  const list = Array.isArray(messages) ? (messages as ChatMessage[]) : [];
  if (!extraSystemPrompt && !injectIdentity) return list;
  const userSystem = list.filter((m) => m?.role === 'system' || m?.role === 'developer').map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)));
  const rest = list.filter((m) => m?.role !== 'system' && m?.role !== 'developer');
  const systems = [...(extraSystemPrompt ? [extraSystemPrompt] : []), ...userSystem, ...(injectIdentity ? [BOT_IDENTITY] : [])];
  return [{ role: 'system', content: systems.join('\n\n') }, ...rest];
}

/**
 * 9Router RTK Token Saver: Nén output terminal, ANSI codes, khoảng trắng thừa
 * và rút gọn ký tự phân cách lặp lại trước khi gửi tới LLM.
 */
function compressWithRtk(messages: ChatMessage[]): { messages: ChatMessage[]; savedChars: number } {
  let savedChars = 0;
  const compressed = messages.map((msg) => {
    if (typeof msg.content !== 'string') return msg;
    const original = msg.content;
    let text = original;

    // 1. Loại bỏ ANSI escape sequences (màu mè terminal từ CLI / Claude Code / Cursor)
    const noAnsi = text.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '');
    savedChars += Math.max(0, text.length - noAnsi.length);
    text = noAnsi;

    // 2. Thu gọn 3+ dòng trống liên tiếp thành 2 dòng
    const noMultiNewlines = text.replace(/\n{3,}/g, '\n\n');
    savedChars += Math.max(0, text.length - noMultiNewlines.length);
    text = noMultiNewlines;

    // 3. Rút gọn trailing whitespace ở mỗi dòng
    const noTrailingSpaces = text.replace(/[ \t]+$/gm, '');
    savedChars += Math.max(0, text.length - noTrailingSpaces.length);
    text = noTrailingSpaces;

    // 4. Nén các chuỗi phân cách lặp lại trong output terminal như `=====` hoặc `-----` dài quá 15 ký tự
    const noRepeatSeparators = text.replace(/([=\-_*#])\1{15,}/g, '$1$1$1$1$1$1$1$1$1$1');
    savedChars += Math.max(0, text.length - noRepeatSeparators.length);
    text = noRepeatSeparators;

    return { ...msg, content: text };
  });

  return { messages: compressed, savedChars };
}

function settings(): GatewaySettings {
  const current = readJson<Partial<GatewaySettings>>(SETTINGS_FILE, {});
  const valid = typeof current.apiKey === 'string' && current.apiKey.startsWith(KEY_PREFIX);
  const value: GatewaySettings = {
    enabled: false,
    defaultModel: null,
    fallbacks: [],
    tier1Model: current.tier1Model ?? null,
    tier2Model: current.tier2Model ?? null,
    tier3Model: current.tier3Model ?? null,
    rtkEnabled: current.rtkEnabled !== undefined ? Boolean(current.rtkEnabled) : true,
    rotationStrategy: current.rotationStrategy === 'round-robin' ? 'round-robin' : 'failover',
    injectIdentity: Boolean(current.injectIdentity),
    openrouterSort: (['price', 'latency', 'throughput'] as const).includes(current.openrouterSort as never) ? current.openrouterSort : 'default',
    openrouterAllowFallbacks: current.openrouterAllowFallbacks !== undefined ? Boolean(current.openrouterAllowFallbacks) : true,
    ...current,
    combos: Array.isArray(current.combos) ? current.combos : [],
    familyModels: current.familyModels && typeof current.familyModels === 'object' ? current.familyModels : {},
    apiKey: valid ? current.apiKey! : newKey(),
  };
  // Lần đầu (hoặc key cũ dạng zp-): sinh API key tzp_ mới và lưu lại
  if (!valid) writeJson(SETTINGS_FILE, value);
  return value;
}

const PROVIDER_IDS = AI_PROVIDERS.map((p) => p.id) as string[];

/** Họ model -> nhà cung cấp gốc + tiền tố tổ chức trên OpenRouter */
export interface ModelFamily {
  /** Khoá lưu trong familyModels, cũng là tên model khách gửi lên (vd "claude") */
  id: string;
  /** Các tên khác khách có thể gửi cho cùng hãng */
  aliases: string[];
  match: RegExp;
  label: string;
  direct: AiProviderId | null;
  org: string;
}

export const MODEL_FAMILIES: ModelFamily[] = [
  { id: 'claude', aliases: ['anthropic'], match: /^claude/, label: 'Claude (Anthropic)', direct: 'anthropic', org: 'anthropic' },
  { id: 'gpt', aliases: ['chatgpt', 'openai'], match: /^(gpt|o\d|chatgpt|codex)/, label: 'ChatGPT (OpenAI)', direct: 'openai', org: 'openai' },
  { id: 'grok', aliases: ['xai', 'x-ai'], match: /^grok/, label: 'Grok (xAI)', direct: null, org: 'x-ai' },
  { id: 'deepseek', aliases: [], match: /^deepseek/, label: 'DeepSeek', direct: 'deepseek', org: 'deepseek' },
  { id: 'gemini', aliases: ['google'], match: /^(gemini|gemma)/, label: 'Gemini (Google)', direct: 'gemini', org: 'google' },
  { id: 'muse', aliases: ['meta'], match: /^muse/, label: 'Muse (Meta)', direct: null, org: 'meta' },
  { id: 'llama', aliases: [], match: /^llama/, label: 'Llama (Meta)', direct: 'groq', org: 'meta-llama' },
  { id: 'mistral', aliases: [], match: /^(mistral|mixtral|codestral|devstral|magistral)/, label: 'Mistral', direct: null, org: 'mistralai' },
  { id: 'qwen', aliases: [], match: /^(qwen|qwq)/, label: 'Qwen', direct: null, org: 'qwen' },
  { id: 'kimi', aliases: ['moonshot'], match: /^kimi/, label: 'Kimi (Moonshot)', direct: null, org: 'moonshotai' },
];

/** Model admin chọn có đúng là của hãng này không (vd openrouter/anthropic/claude-x hoặc anthropic/claude-x cho Claude) */
function modelBelongsToFamily(full: string, family: ModelFamily): boolean {
  const lower = full.toLowerCase();
  const last = lower.slice(lower.lastIndexOf('/') + 1);
  return lower.includes(`${family.org}/`) || family.match.test(last);
}

/** "claude-3-7-sonnet-20250219" -> "claude-3.7-sonnet"; "claude-sonnet-5-5" -> "claude-sonnet-5.5" */
function normalizeModelName(name: string): string {
  return name
    .replace(/-\d{8}$/, '')
    .replace(/(^|-)(\d+)-(\d+)(?=$|-)/g, '$1$2.$3');
}

/** Tìm đúng 1 model trong danh mục OpenRouter, không bao giờ trả model của hãng khác */
function findOpenRouterModel(catalog: string[], req: string, org?: string): string | null {
  const lower = req.toLowerCase();
  const names = Array.from(new Set([lower, normalizeModelName(lower)]));
  for (const name of names) {
    if (org) {
      const exact = catalog.find((id) => id.toLowerCase() === `${org}/${name}`);
      if (exact) return exact;
    }
    const matches = catalog.filter((id) => id.toLowerCase().endsWith(`/${name}`));
    if (org) {
      const sameOrg = matches.find((id) => id.toLowerCase().startsWith(`${org}/`));
      if (sameOrg) return sameOrg;
    } else if (matches.length === 1) {
      return matches[0];
    }
  }
  return null;
}

function notServed(model: string, reason: string): HttpError {
  return new HttpError(404, `Không có nhà cung cấp nào phục vụ model "${model}": ${reason}.`);
}

/** "anthropic/claude-x" -> { provider: anthropic, model: claude-x } */
function parseModel(full: string): { provider: AiProviderId; model: string } {
  const slash = full.indexOf('/');
  const provider = slash > 0 ? full.slice(0, slash) : '';
  if (!PROVIDER_IDS.includes(provider)) {
    throw badRequest(`Model "${full}" phải có dạng <nhà cung cấp>/<model>, nhà cung cấp là: ${PROVIDER_IDS.join(', ')}`);
  }
  return { provider: provider as AiProviderId, model: full.slice(slash + 1) };
}

/** Gắn header định tuyến chuẩn (giống OpenRouter/9Router) để client biết model thực sự đã phục vụ */
function withRouting(res: Response, r: { provider: string; model: string; fallbackFrom: string | null; combo: string | null }): Response {
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.set('X-ZenPanel-Provider', r.provider);
  headers.set('X-ZenPanel-Model', r.model);
  if (r.fallbackFrom) headers.set('X-ZenPanel-Fallback-From', r.fallbackFrom);
  if (r.combo) headers.set('X-ZenPanel-Combo', r.combo);
  headers.set('Access-Control-Expose-Headers', 'X-ZenPanel-Provider, X-ZenPanel-Model, X-ZenPanel-Fallback-From, X-ZenPanel-Combo');
  return new Response(res.body, { status: res.status, headers });
}

export class AiGatewayService {
  private rpm = new Map<string, number[]>();
  private comboCursor = new Map<string, number>();

  constructor(private readonly ai: AiService) {}

  /** Model/combo key được phép gọi */
  private assertAllowed(caller: GatewayCaller | undefined, model: unknown): void {
    if (!caller?.keyId || caller.keyId === 'root') return;
    const key = this.getRawApiKeys().find((k) => k.id === caller.keyId);
    const allow = key?.allowedModels ?? [];
    if (!allow.length) return;
    const name = typeof model === 'string' && model ? model : 'auto';
    const ok = allow.some((a) => a === name || (a.endsWith('/*') && name.startsWith(a.slice(0, -1))));
    if (!ok) throw new HttpError(403, `API Key "${key?.name}" không được phép dùng model "${name}". Được phép: ${allow.join(', ')}`);
  }

  getSettings(): GatewaySettings {
    return settings();
  }

  update(input: Partial<GatewaySettings>): GatewaySettings {
    const next = { ...settings() };
    if (input.enabled !== undefined) next.enabled = Boolean(input.enabled);
    if (input.defaultModel !== undefined) {
      if (input.defaultModel) parseModel(input.defaultModel);
      next.defaultModel = input.defaultModel || null;
    }
    if (input.tier1Model !== undefined) {
      if (input.tier1Model) parseModel(input.tier1Model);
      next.tier1Model = input.tier1Model || null;
    }
    if (input.tier2Model !== undefined) {
      if (input.tier2Model) parseModel(input.tier2Model);
      next.tier2Model = input.tier2Model || null;
    }
    if (input.tier3Model !== undefined) {
      if (input.tier3Model) parseModel(input.tier3Model);
      next.tier3Model = input.tier3Model || null;
    }
    if (input.rtkEnabled !== undefined) next.rtkEnabled = Boolean(input.rtkEnabled);
    if (input.injectIdentity !== undefined) next.injectIdentity = Boolean(input.injectIdentity);
    if (input.openrouterSort !== undefined) {
      next.openrouterSort =
        input.openrouterSort === 'price' || input.openrouterSort === 'latency' || input.openrouterSort === 'throughput'
          ? input.openrouterSort
          : 'default';
    }
    if (input.openrouterAllowFallbacks !== undefined) next.openrouterAllowFallbacks = Boolean(input.openrouterAllowFallbacks);
    if (input.rotationStrategy !== undefined) {
      next.rotationStrategy = input.rotationStrategy === 'round-robin' ? 'round-robin' : 'failover';
    }
    if (input.combos !== undefined) {
      if (!Array.isArray(input.combos) || input.combos.length > 30) throw badRequest('Tối đa 30 combo');
      const names = new Set<string>();
      next.combos = input.combos.map((c) => {
        const name = String(c?.name ?? '').trim();
        if (!/^[\w.\-]{1,40}$/.test(name)) throw badRequest(`Tên combo "${name}" chỉ gồm chữ, số, . - _`);
        if (['auto', 'tier1', 'tier2', 'tier3'].includes(name) || PROVIDER_IDS.includes(name)) throw badRequest(`Tên combo "${name}" trùng tên dành riêng`);
        if (names.has(name)) throw badRequest(`Combo "${name}" bị trùng`);
        names.add(name);
        const models = (Array.isArray(c.models) ? c.models : []).map(String).filter(Boolean);
        if (!models.length || models.length > 10) throw badRequest(`Combo "${name}" cần 1-10 model`);
        for (const m of models) parseModel(m);
        return { name, models, strategy: c.strategy === 'round-robin' ? 'round-robin' : 'fallback', description: String(c.description ?? '').slice(0, 200) };
      });
    }
    if (input.fallbacks !== undefined) {
      if (!Array.isArray(input.fallbacks) || input.fallbacks.length > 5) throw badRequest('Tối đa 5 model dự phòng');
      for (const m of input.fallbacks) parseModel(m);
      next.fallbacks = input.fallbacks;
    }
    if (input.familyModels !== undefined) {
      if (!input.familyModels || typeof input.familyModels !== 'object') throw badRequest('familyModels phải là object { hãng: model }');
      const merged: Record<string, string> = { ...next.familyModels };
      for (const [id, raw] of Object.entries(input.familyModels)) {
        const family = MODEL_FAMILIES.find((f) => f.id === id);
        if (!family) throw badRequest(`Hãng "${id}" không hợp lệ. Hỗ trợ: ${MODEL_FAMILIES.map((f) => f.id).join(', ')}`);
        const model = typeof raw === 'string' ? raw.trim() : '';
        if (!model) {
          delete merged[id];
          continue;
        }
        parseModel(model);
        if (!modelBelongsToFamily(model, family)) throw badRequest(`Model "${model}" không phải model của ${family.label}`);
        merged[id] = model;
      }
      next.familyModels = merged;
    }
    writeJson(SETTINGS_FILE, next);
    return next;
  }

  /** Set nhanh model mặc định và model dự phòng trực tiếp qua API (dành cho Postman / AI Agent) */
  quickSet(input: Record<string, unknown>): {
    ok: boolean;
    message: string;
    config: {
      defaultModel: string | null;
      tier1Model: string | null;
      tier2Model: string | null;
      tier3Model: string | null;
      fallbacks: string[];
      rtkEnabled: boolean;
      rotationStrategy: string;
    };
  } {
    const patch: Partial<GatewaySettings> = {};

    // 1. Model chính / default
    const rawDefault = (input.defaultModel || input.model || input.primaryModel) as string | undefined;
    if (typeof rawDefault === 'string' && rawDefault.trim()) {
      let m = rawDefault.trim();
      if (!m.includes('/')) {
        if (m.startsWith('gpt-') || m.startsWith('o1') || m.startsWith('o3') || m.startsWith('o4') || m.startsWith('chatgpt')) m = `openai/${m}`;
        else if (m.startsWith('claude-')) m = `anthropic/${m}`;
        else if (m.startsWith('gemini-')) m = `gemini/${m}`;
        else if (m.startsWith('deepseek-')) m = `deepseek/${m}`;
      }
      parseModel(m);
      patch.defaultModel = m;
      if (input.tier1Model === undefined) patch.tier1Model = m;
    }

    // 2. Tier 1 Model
    if (typeof input.tier1Model === 'string' && input.tier1Model.trim()) {
      let m = input.tier1Model.trim();
      if (!m.includes('/') && m.startsWith('gpt-')) m = `openai/${m}`;
      parseModel(m);
      patch.tier1Model = m;
    }

    // 3. Tier 2 Model
    if (typeof input.tier2Model === 'string' && input.tier2Model.trim()) {
      let m = input.tier2Model.trim();
      if (!m.includes('/') && m.startsWith('gemini-')) m = `gemini/${m}`;
      parseModel(m);
      patch.tier2Model = m;
    }

    // 4. Tier 3 Model
    if (typeof input.tier3Model === 'string' && input.tier3Model.trim()) {
      let m = input.tier3Model.trim();
      parseModel(m);
      patch.tier3Model = m;
    }

    // 5. Fallbacks
    if (Array.isArray(input.fallbacks)) {
      patch.fallbacks = input.fallbacks.map((m) => String(m).trim()).filter(Boolean);
      for (const m of patch.fallbacks) parseModel(m);
    } else if (typeof input.fallback === 'string' && input.fallback.trim()) {
      const fb = input.fallback.trim();
      parseModel(fb);
      patch.fallbacks = [fb];
      if (!patch.tier2Model) patch.tier2Model = fb;
    } else if (typeof input.addFallback === 'string' && input.addFallback.trim()) {
      const fb = input.addFallback.trim();
      parseModel(fb);
      const current = settings().fallbacks;
      patch.fallbacks = Array.from(new Set([...current, fb])).slice(0, 5);
    }

    if (input.rotationStrategy === 'round-robin' || input.rotationStrategy === 'failover') {
      patch.rotationStrategy = input.rotationStrategy;
    }
    if (input.rtkEnabled !== undefined) {
      patch.rtkEnabled = Boolean(input.rtkEnabled);
    }

    const updated = this.update(patch);

    return {
      ok: true,
      message: `Đã cập nhật thành công cấu hình model cho AI Gateway! Model mặc định hiện tại là "${updated.defaultModel || 'Chưa đặt'}".`,
      config: {
        defaultModel: updated.defaultModel,
        tier1Model: updated.tier1Model,
        tier2Model: updated.tier2Model,
        tier3Model: updated.tier3Model,
        fallbacks: updated.fallbacks,
        rtkEnabled: updated.rtkEnabled,
        rotationStrategy: updated.rotationStrategy,
      },
    };
  }

  regenerateKey(): GatewaySettings {
    const next = { ...settings(), apiKey: newKey() };
    writeJson(SETTINGS_FILE, next);
    return next;
  }

  // ------------------------------------------------------------------ Quản lý Cấp phát API Keys
  private getRawApiKeys(): GatewayApiKey[] {
    const list = readJson<GatewayApiKey[]>(KEYS_FILE, []);
    // Nếu chưa có key nào, tự động khởi tạo 1 key mặc định từ root key
    if (list.length === 0) {
      const s = settings();
      const defaultKey: GatewayApiKey = {
        id: 'key_default',
        name: 'Default Gateway Key (Mặc định)',
        key: s.apiKey,
        masked: `${s.apiKey.slice(0, 10)}••••••••••••${s.apiKey.slice(-4)}`,
        createdAt: new Date().toISOString(),
        expiresAt: null,
        lastUsedAt: null,
        enabled: true,
      };
      writeJson(KEYS_FILE, [defaultKey]);
      return [defaultKey];
    }
    return list;
  }

  listApiKeys(): GatewayApiKeyView[] {
    return this.getRawApiKeys().map(({ key: _k, ...rest }) => rest);
  }

  createApiKey(input: { name?: string; expiresInDays?: number | null; customExpiresAt?: string | null }): { key: string; info: GatewayApiKeyView } {
    const name = (input.name || '').trim() || `API Key #${this.getRawApiKeys().length + 1}`;
    let expiresAt: string | null = null;
    if (input.customExpiresAt) {
      expiresAt = new Date(input.customExpiresAt).toISOString();
    } else if (typeof input.expiresInDays === 'number' && input.expiresInDays > 0) {
      expiresAt = new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString();
    }

    const key = newLiveKey();
    const id = `key_${randomBytes(8).toString('hex')}`;
    const masked = `${key.slice(0, 13)}••••••••••••••••${key.slice(-4)}`;
    const createdAt = new Date().toISOString();

    const newRecord: GatewayApiKey = {
      id,
      name,
      key,
      masked,
      createdAt,
      expiresAt,
      lastUsedAt: null,
      enabled: true,
    };

    const current = this.getRawApiKeys();
    writeJson(KEYS_FILE, [newRecord, ...current]);

    const { key: _k, ...info } = newRecord;
    return { key, info };
  }

  updateApiKey(id: string, patch: { name?: string; enabled?: boolean; rpmLimit?: number | null; dailyTokenLimit?: number | null; allowedModels?: string[] }): GatewayApiKeyView {
    const current = this.getRawApiKeys();
    const target = current.find((k) => k.id === id);
    if (!target) throw badRequest('Không tìm thấy API Key');
    if (patch.name !== undefined) target.name = patch.name.trim() || target.name;
    if (patch.enabled !== undefined) target.enabled = Boolean(patch.enabled);
    if (patch.rpmLimit !== undefined) target.rpmLimit = Math.max(0, Math.min(10_000, Math.round(Number(patch.rpmLimit) || 0))) || null;
    if (patch.dailyTokenLimit !== undefined) target.dailyTokenLimit = Math.max(0, Math.round(Number(patch.dailyTokenLimit) || 0)) || null;
    if (patch.allowedModels !== undefined) target.allowedModels = (Array.isArray(patch.allowedModels) ? patch.allowedModels : []).map(String).filter(Boolean).slice(0, 50);
    writeJson(KEYS_FILE, current);
    const { key: _k, ...info } = target;
    return info;
  }

  deleteApiKey(id: string): void {
    if (id === 'key_default') {
      throw badRequest('Khóa mặc định (Default Gateway Key) không thể xoá để đảm bảo hệ thống không bị gián đoạn!');
    }
    const current = this.getRawApiKeys();
    const next = current.filter((k) => k.id !== id);
    writeJson(KEYS_FILE, next);
  }

  verifyKey(header: string | undefined): { ok: boolean; reason?: 'missing' | 'not_found' | 'disabled' | 'expired' | 'rate_limited' | 'quota'; message?: string; keyId?: string; keyName?: string } {
    let token = header?.trim() ?? '';
    if (token.toLowerCase().startsWith('bearer ')) {
      token = token.slice(7).trim();
    }
    // Loại bỏ dấu ngoặc kép hoặc nháy đơn nếu người dùng copy nhầm
    token = token.replace(/^["']|["']$/g, '').trim();

    if (!token) {
      return {
        ok: false,
        reason: 'missing',
        message: 'Thiếu API Key xác thực. Vui lòng thêm header "Authorization: Bearer <API_KEY>" hoặc "x-api-key: <API_KEY>" (trong Postman: mở tab Authorization -> Type: Bearer Token -> dán khóa tzp_live_... vào ô Token).',
      };
    }

    const keys = this.getRawApiKeys();
    const now = Date.now();

    // Tìm xem key có khớp với tài khoản nào trong hệ thống không
    for (const k of keys) {
      const a = Buffer.from(token);
      const b = Buffer.from(k.key);
      if (a.length === b.length && timingSafeEqual(a, b)) {
        if (!k.enabled) {
          return {
            ok: false,
            reason: 'disabled',
            message: `API Key "${k.name}" (${k.masked}) đã bị tạm dừng (disabled) hoặc thu hồi (revoked) bởi quản trị viên ZenPanel. Vui lòng kích hoạt lại tại tab "Cấp phát API Keys" trong ZenPanel.`,
            keyId: k.id,
            keyName: k.name,
          };
        }
        if (k.expiresAt && new Date(k.expiresAt).getTime() < now) {
          const expDate = new Date(k.expiresAt).toLocaleString('vi-VN');
          return {
            ok: false,
            reason: 'expired',
            message: `API Key "${k.name}" (${k.masked}) đã hết hạn sử dụng vào lúc ${expDate} (expired). Vui lòng gia hạn thời gian hoặc tạo khóa mới tại tab "Cấp phát API Keys" trong ZenPanel.`,
            keyId: k.id,
            keyName: k.name,
          };
        }

        if (k.rpmLimit) {
          const hits = (this.rpm.get(k.id) ?? []).filter((t) => now - t < 60_000);
          if (hits.length >= k.rpmLimit) {
            return { ok: false, reason: 'rate_limited', message: `API Key "${k.name}" vượt giới hạn ${k.rpmLimit} request/phút. Thử lại sau ít giây.`, keyId: k.id, keyName: k.name };
          }
          hits.push(now);
          this.rpm.set(k.id, hits);
        }
        if (k.dailyTokenLimit) {
          const used = this.logs()
            .filter((l) => l.keyId === k.id && now - new Date(l.at).getTime() < 86_400_000)
            .reduce((n, l) => n + (l.promptTokens ?? 0) + (l.completionTokens ?? 0), 0);
          if (used >= k.dailyTokenLimit) {
            return { ok: false, reason: 'quota', message: `API Key "${k.name}" đã dùng hết ${k.dailyTokenLimit.toLocaleString('vi-VN')} token trong 24 giờ.`, keyId: k.id, keyName: k.name };
          }
        }
        // Chỉ ghi lastUsedAt tối đa mỗi phút để không ghi đĩa mỗi request
        if (!k.lastUsedAt || now - new Date(k.lastUsedAt).getTime() > 60_000) {
          k.lastUsedAt = new Date().toISOString();
          writeJson(KEYS_FILE, keys);
        }
        return { ok: true, keyId: k.id, keyName: k.name };
      }
    }

    // Fallback cho key root cũ
    const s = settings();
    if (s.apiKey) {
      const a = Buffer.from(token);
      const b = Buffer.from(s.apiKey);
      if (a.length === b.length && timingSafeEqual(a, b)) {
        return { ok: true, keyId: 'root', keyName: 'Root Gateway Key' };
      }
    }

    const preview = token.length > 8 ? `${token.slice(0, 8)}...` : token;
    return {
      ok: false,
      reason: 'not_found',
      message: `API Key không tồn tại hoặc không chính xác trên hệ thống ZenPanel AI Gateway (Mã nhận diện: "${preview}"). Vui lòng kiểm tra lại mã khóa hoặc tạo khóa mới tại tab "Cấp phát API Keys" trong ZenPanel.`,
    };
  }

  logs(): GatewayLog[] {
    return readJson<GatewayLog[]>(LOG_FILE, []);
  }

  record(entry: GatewayLog): void {
    writeJson(LOG_FILE, [entry, ...this.logs()].slice(0, MAX_LOG));
  }

  clearLogs(): void {
    writeJson(LOG_FILE, []);
  }

  // ------------------------------------------------------------------ Quản lý Sub AI Agents
  getSubAgents(): SubAgent[] {
    return readJson<SubAgent[]>(AGENTS_FILE, []);
  }

  saveSubAgent(input: {
    id?: string;
    name: string;
    description?: string;
    targetModel?: string;
    systemPrompt: string;
    temperature?: number;
    maxTokens?: number;
    enabled?: boolean;
  }): SubAgent {
    const list = this.getSubAgents();
    const now = new Date().toISOString();

    const cleanName = input.name.trim();
    if (!cleanName) throw badRequest('Tên Sub-Agent không được để trống');

    const slug = (input.id || cleanName)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 32);

    const existingIndex = list.findIndex((a) => a.id === (input.id || slug));
    const agent: SubAgent = {
      id: input.id || slug,
      name: cleanName,
      description: input.description?.trim() || '',
      targetModel: input.targetModel?.trim() || 'auto',
      systemPrompt: input.systemPrompt?.trim() || 'Bạn là trợ lý AI chuyên nghiệp.',
      temperature: input.temperature !== undefined ? Number(input.temperature) : 0.7,
      maxTokens: input.maxTokens ? Number(input.maxTokens) : undefined,
      enabled: input.enabled !== undefined ? Boolean(input.enabled) : true,
      createdAt: existingIndex >= 0 ? list[existingIndex].createdAt : now,
      updatedAt: now,
    };

    if (existingIndex >= 0) {
      list[existingIndex] = agent;
    } else {
      list.push(agent);
    }

    writeJson(AGENTS_FILE, list);
    return agent;
  }

  deleteSubAgent(id: string): void {
    const list = this.getSubAgents().filter((a) => a.id !== id);
    writeJson(AGENTS_FILE, list);
  }

  findSubAgent(requested: unknown): SubAgent | null {
    if (typeof requested !== 'string' || !requested) return null;
    const req = requested.toLowerCase().trim();
    const agents = this.getSubAgents().filter((a) => a.enabled);
    return (
      agents.find(
        (a) =>
          a.id.toLowerCase() === req ||
          `agent/${a.id.toLowerCase()}` === req ||
          `agent:${a.id.toLowerCase()}` === req ||
          a.name.toLowerCase() === req,
      ) ?? null
    );
  }

  /** Danh sách model gộp từ mọi nhà cung cấp đã kết nối + Sub-Agents (định dạng OpenAI /v1/models) */
  async allModels(): Promise<{ id: string; name: string; provider: string; contextLength: number | null; pricing: { prompt: number; completion: number } | null; description?: string; isFree?: boolean }[]> {
    const connected = this.ai.list().filter((p) => p.configured);
    const lists = await Promise.all(
      connected.map(async (p) => (await this.ai.models(p.id).catch(() => [])).map((m) => ({ ...m, id: `${p.id}/${m.id}`, provider: p.id }))),
    );
    const models = lists.flat();

    // Thêm các Sub-Agents vào danh sách model để n8n, Open WebUI có thể chọn trực tiếp
    const subAgents = this.getSubAgents().filter((a) => a.enabled);
    const agentModels = subAgents.map((a) => ({
      id: `agent/${a.id}`,
      name: `🤖 ${a.name}`,
      provider: 'subagent',
      contextLength: null,
      pricing: null,
      description: a.description || `Sub-Agent: ${a.name} (chạy qua ${a.targetModel})`,
      isFree: false,
    }));

    return [...agentModels, ...models];
  }

  /** Lấy model mặc định đang cấu hình trong hệ thống */
  getDefaultModel(): string | null {
    const s = settings();
    if (s.defaultModel) return s.defaultModel;
    for (const p of this.ai.list()) {
      if (p.configured && p.defaultModel) return `${p.id}/${p.defaultModel}`;
    }
    return null;
  }

  /** Lấy model khả dụng đầu tiên từ danh sách nhà cung cấp đã cấu hình */
  getFirstConfiguredModel(): string | null {
    for (const p of this.ai.list()) {
      if (p.configured && p.defaultModel) return `${p.id}/${p.defaultModel}`;
    }
    const first = this.ai.list().find((p) => p.configured);
    if (first) {
      if (first.id === 'anthropic') return 'anthropic/claude-sonnet-5-5';
      if (first.id === 'openai') return 'openai/gpt-4o';
      if (first.id === 'deepseek') return 'deepseek/deepseek-chat';
      if (first.id === 'gemini') return 'gemini/gemini-2.5-flash';
      if (first.id === 'openrouter') return 'openrouter/auto';
      return `${first.id}/default`;
    }
    return null;
  }

  /** Nhà cung cấp đã có API key (kể cả account đang tạm lỗi: getActiveAccounts vẫn thử lại) */
  private hasKey(id: AiProviderId): boolean {
    return this.ai.getAccounts(id).length > 0;
  }

  /**
   * Universal Model Resolver (bán đúng hàng):
   * - auto / tier1-3 / default / combo: gateway tự chọn model theo cấu hình (được phép đổi model).
   * - Model cụ thể (claude-*, gpt-*, grok-*, deepseek-*, gemini-*, muse-*...): CHỈ đi tới nhà cung cấp phục vụ
   *   đúng model đó. Không có nhà cung cấp nào phục vụ được -> ném lỗi rõ ràng, tuyệt đối không tự đổi sang model khác.
   */
  async resolveModel(requested: unknown): Promise<{ full: string; resolvedModel: string; note?: string }> {
    const s = settings();
    const req = typeof requested === 'string' ? requested.trim() : '';

    // 1. Alias ảo: auto, tier1, tier2, tier3, default, zenpanel, hoặc không truyền model
    if (!req || req === 'auto' || req === 'default' || req === 'zenpanel' || req === 'tier1') {
      const target = s.tier1Model || this.getDefaultModel() || this.getFirstConfiguredModel();
      if (!target) throw badRequest('Chưa cấu hình model nào trên ZenPanel AI Gateway. Vui lòng vào trang AI Gateway và kết nối ít nhất 1 nhà cung cấp (OpenRouter, DeepSeek, OpenAI, Anthropic, Gemini...).');
      return { full: target, resolvedModel: target, note: req === 'tier1' ? 'Tier 1 (Primary)' : 'Smart 3-Tier Auto' };
    }
    if (req === 'tier2') {
      const target = s.tier2Model || s.fallbacks[0] || s.defaultModel || this.getFirstConfiguredModel();
      if (!target) throw badRequest('Chưa cấu hình model cho Tier 2. Vui lòng gán model Tier 2 trong trang AI Gateway.');
      return { full: target, resolvedModel: target, note: 'Tier 2 (Fast/Low-Cost)' };
    }
    if (req === 'tier3') {
      const target = s.tier3Model || s.fallbacks[1] || s.fallbacks[0] || this.getFirstConfiguredModel();
      if (!target) throw badRequest('Chưa cấu hình model cho Tier 3. Vui lòng gán model Tier 3 (:free) trong trang AI Gateway.');
      return { full: target, resolvedModel: target, note: 'Tier 3 (Free Safety Net)' };
    }

    // 2. Tên hãng ("claude", "gpt", "grok"...): dùng model cố định admin đặt trong ZenPanel → AI Gateway
    const lowerReq = req.toLowerCase();
    const brand = MODEL_FAMILIES.find((f) => f.id === lowerReq || f.aliases.includes(lowerReq));
    if (brand) {
      const fixed = s.familyModels[brand.id];
      if (fixed) {
        const target = await this.resolveModel(fixed);
        return { ...target, note: `${brand.label}: model cố định do admin đặt` };
      }
      // Chưa đặt: tên trùng provider có key + model mặc định (vd "deepseek") thì dùng model mặc định của provider đó
      const cred = PROVIDER_IDS.includes(lowerReq) ? this.ai.credentials(lowerReq) : null;
      if (cred?.defaultModel) return { full: `${lowerReq}/${cred.defaultModel}`, resolvedModel: `${lowerReq}/${cred.defaultModel}` };
      throw notServed(req, `admin chưa chọn model cố định cho ${brand.label}. Vào ZenPanel → AI Gateway → Định tuyến → "Model cố định theo hãng"`);
    }

    // 3. Sub-Agent
    const matchedSub = this.findSubAgent(req);
    if (matchedSub) {
      const subTarget = await this.resolveModel(matchedSub.targetModel);
      return { full: subTarget.full, resolvedModel: `agent/${matchedSub.id} -> ${subTarget.resolvedModel}`, note: `Sub-Agent: ${matchedSub.name}` };
    }

    // 3. Tên nhà cung cấp trần (vd "anthropic" -> "anthropic/<defaultModel>")
    if (PROVIDER_IDS.includes(req)) {
      const cred = this.ai.credentials(req);
      if (cred?.defaultModel) return { full: `${req}/${cred.defaultModel}`, resolvedModel: `${req}/${cred.defaultModel}` };
      throw notServed(req, `chưa kết nối API key cho nhà cung cấp ${req}`);
    }

    // 4. Có dạng <provider>/<model> hoặc <org>/<model> (chuẩn OpenRouter)
    const slash = req.indexOf('/');
    if (slash > 0) {
      const prefix = req.slice(0, slash);
      // "nvidia/x", "deepseek/x"...: trùng tên provider của ZenPanel. Provider đó chưa có key mà OpenRouter có -> qua OpenRouter (cùng model)
      if (PROVIDER_IDS.includes(prefix) && (this.hasKey(prefix as AiProviderId) || !this.hasKey('openrouter'))) return { full: req, resolvedModel: req };
      if (this.hasKey('openrouter')) {
        return { full: `openrouter/${req}`, resolvedModel: `openrouter/${req}`, note: `Routed to OpenRouter: ${req}` };
      }
      if (this.hasKey('9router')) {
        return { full: `9router/${req}`, resolvedModel: `9router/${req}`, note: `Routed to 9Router: ${req}` };
      }
      throw notServed(req, 'chưa kết nối OpenRouter / 9Router để phục vụ model dạng <hãng>/<model>');
    }

    // 5. Tên model trần từ AI Agent / khách (claude-*, gpt-*, grok-*, deepseek-*, gemini-*, muse-*...)
    const lower = req.toLowerCase();
    const family = MODEL_FAMILIES.find((f) => f.match.test(lower));

    // A. Nhà cung cấp gốc của hãng (vd claude-* -> anthropic) nếu đã kết nối
    if (family?.direct && this.hasKey(family.direct)) {
      return { full: `${family.direct}/${req}`, resolvedModel: `${family.direct}/${req}` };
    }

    // A2. NVIDIA NIM có đúng model này (vd glm-5.3-flash -> nvidia/z-ai/glm-5.3-flash): chỉ khớp chính xác tên, không đổi model khác
    if (this.hasKey('nvidia')) {
      const catalog = (await this.ai.models('nvidia').catch(() => [])).map((m) => m.id);
      const found = findOpenRouterModel(catalog, req, family?.org);
      if (found && found.toLowerCase().endsWith(`/${lower}`)) {
        return { full: `nvidia/${found}`, resolvedModel: `nvidia/${found}`, note: `Mapped "${req}" to NVIDIA NIM: ${found}` };
      }
    }

    // B. OpenRouter: tìm đúng model trong danh mục OpenRouter (anthropic/claude-sonnet-5.5, x-ai/grok-4.7, meta/muse-spark-1.3...)
    if (this.hasKey('openrouter')) {
      const catalog = (await this.ai.models('openrouter').catch(() => [])).map((m) => m.id);
      const found = findOpenRouterModel(catalog, req, family?.org);
      if (found) return { full: `openrouter/${found}`, resolvedModel: `openrouter/${found}`, note: `Mapped "${req}" to OpenRouter: ${found}` };
      if (catalog.length === 0 && family?.org) {
        // Không tải được danh mục: chuyển đúng tên (đã chuẩn hoá) cho OpenRouter, sai tên sẽ nhận lỗi 404 rõ ràng
        const guess = `${family.org}/${normalizeModelName(lower)}`;
        return { full: `openrouter/${guess}`, resolvedModel: `openrouter/${guess}` };
      }
      const prefix = family?.org ? `${family.org}/` : null;
      const similar = prefix ? catalog.filter((id) => id.startsWith(prefix) && !id.endsWith(':batch')).slice(0, 8) : [];
      throw new HttpError(
        404,
        `Model "${req}" không có trên OpenRouter (có thể đã bị khai tử hoặc sai tên).` +
          (similar.length && family ? ` Model ${family.label} đang có: ${similar.map((id) => id.slice(prefix!.length)).join(', ')}` : ''),
      );
    }

    // C. 9Router tự định tuyến tên model trần
    if (this.hasKey('9router')) {
      return { full: `9router/${req}`, resolvedModel: `9router/${req}` };
    }

    throw notServed(
      req,
      family
        ? `chưa kết nối nhà cung cấp cho ${family.label}. Vào ZenPanel → AI Gateway, thêm API key ${family.direct ? `${family.direct} hoặc ` : ''}OpenRouter`
        : 'không nhận diện được hãng của model. Hãy dùng dạng <nhà cung cấp>/<model>, vd openrouter/anthropic/claude-sonnet-5.5',
    );
  }

  /** Thông tin key (giống GET /api/v1/key của OpenRouter) */
  keyInfo() {
    const s = settings();
    const day = this.logs().filter((l) => Date.now() - new Date(l.at).getTime() < 86_400_000);
    return {
      data: {
        label: `${s.apiKey.slice(0, 8)}…${s.apiKey.slice(-4)}`,
        enabled: s.enabled,
        default_model: s.defaultModel,
        fallbacks: s.fallbacks,
        sub_agents_count: this.getSubAgents().length,
        usage_24h: {
          requests: day.length,
          success: day.filter((l) => l.status >= 200 && l.status < 300).length,
          prompt_tokens: day.reduce((n, l) => n + (l.promptTokens ?? 0), 0),
          completion_tokens: day.reduce((n, l) => n + (l.completionTokens ?? 0), 0),
        },
        limit: null,
      },
    };
  }

  /** Nhà cung cấp đã kết nối + model mặc định + số accounts trong pool */
  providers() {
    return {
      data: this.ai
        .list()
        .filter((p) => p.configured)
        .map((p) => ({
          id: p.id,
          name: p.label,
          default_model: p.defaultModel ? `${p.id}/${p.defaultModel}` : null,
          total_accounts: p.totalAccounts,
          active_accounts: p.activeAccounts,
          status: p.lastTest?.ok ? 'ok' : 'error',
        })),
    };
  }

  /** Thống kê theo model trong N giờ gần nhất */
  usage(hours: number) {
    const since = Date.now() - Math.min(720, Math.max(1, hours)) * 3_600_000;
    const rows = this.logs().filter((l) => new Date(l.at).getTime() >= since);
    const byModel = new Map<string, { model: string; requests: number; errors: number; prompt_tokens: number; completion_tokens: number; rtk_saved_tokens: number; cost_usd: number; avg_ms: number }>();
    for (const l of rows) {
      const m = byModel.get(l.model) ?? { model: l.model, requests: 0, errors: 0, prompt_tokens: 0, completion_tokens: 0, rtk_saved_tokens: 0, cost_usd: 0, avg_ms: 0 };
      m.avg_ms = (m.avg_ms * m.requests + l.ms) / (m.requests + 1);
      m.requests += 1;
      if (l.status < 200 || l.status >= 300) m.errors += 1;
      m.prompt_tokens += l.promptTokens ?? 0;
      m.completion_tokens += l.completionTokens ?? 0;
      m.rtk_saved_tokens += l.rtkSavedTokens ?? 0;
      m.cost_usd += l.costUsd ?? 0;
      byModel.set(l.model, m);
    }
    const data = [...byModel.values()].sort((a, b) => b.requests - a.requests);
    return {
      hours,
      total_requests: rows.length,
      total_prompt_tokens: data.reduce((n, r) => n + r.prompt_tokens, 0),
      total_completion_tokens: data.reduce((n, r) => n + r.completion_tokens, 0),
      total_rtk_saved_tokens: data.reduce((n, r) => n + r.rtk_saved_tokens, 0),
      total_cost_usd: +data.reduce((n, r) => n + r.cost_usd, 0).toFixed(6),
      data,
    };
  }

  async modelInfo(id: string) {
    const model = (await this.allModels()).find((m) => m.id === id);
    if (!model) {
      // Tên ảo của gateway: auto / tier1-3 / combo
      const combo = this.getSettings().combos.find((c) => c.name === id);
      if (/^(auto|tier[123])$/.test(id) || combo) {
        return { id, object: 'model', owned_by: 'zenpanel', name: id, context_length: null, pricing: null, description: combo ? `Combo ${combo.strategy}: ${combo.models.join(' → ')}` : 'Model ảo: ZenPanel tự định tuyến tới model phù hợp theo cấu hình tier' };
      }
    }
    if (!model) throw new HttpError(404, `Không tìm thấy model "${id}"`);
    return { id: model.id, object: 'model', owned_by: model.provider, name: model.name, context_length: model.contextLength, pricing: model.pricing, description: model.description };
  }

  /** /completions kiểu cũ (prompt -> text): chuyển sang chat completions */
  async completions(body: Record<string, unknown>): Promise<Response> {
    if (body.stream) throw badRequest('Endpoint /completions không hỗ trợ stream, hãy dùng /chat/completions');
    const prompt = Array.isArray(body.prompt) ? body.prompt.join('\n') : String(body.prompt ?? '');
    if (!prompt) throw badRequest('Thiếu "prompt"');
    const { prompt: _prompt, ...rest } = body;
    const res = await this.chat({ ...rest, messages: [{ role: 'user', content: prompt }] }, 'api');
    const json = (await res.json()) as { id?: string; model?: string; created?: number; usage?: unknown; choices?: { message?: { content?: string }; finish_reason?: string }[] };
    return new Response(
      JSON.stringify({
        id: json.id,
        object: 'text_completion',
        created: json.created,
        model: json.model,
        choices: (json.choices ?? []).map((c, index) => ({ index, text: c.message?.content ?? '', finish_reason: c.finish_reason })),
        usage: json.usage,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }

  /** /embeddings: chuyển thẳng tới nhà cung cấp (OpenAI, Gemini, NVIDIA hỗ trợ) */
  async embeddings(body: Record<string, unknown>): Promise<Response> {
    if (typeof body.model !== 'string' || !body.model) throw badRequest('Thiếu "model", vd openai/text-embedding-3-small');
    const { provider, model } = parseModel(body.model);
    const cred = this.ai.credentials(provider);
    if (!cred) throw badRequest(`Chưa kết nối API key cho ${provider}`);
    const started = Date.now();
    const res = await fetch(`${cred.baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cred.key}`,
        ...(provider === 'gemini' ? { 'x-goog-api-key': cred.key } : {}),
      },
      body: JSON.stringify({ ...body, model }),
      signal: AbortSignal.timeout(120_000),
    });
    this.record({
      at: new Date().toISOString(),
      model: body.model,
      provider,
      accountName: `${cred.account.name} (${cred.account.masked})`,
      status: res.status,
      ms: Date.now() - started,
      stream: false,
      source: 'api',
      promptTokens: null,
      completionTokens: null,
      error: res.ok ? null : `embeddings lỗi ${res.status}`,
      fallbackFrom: null,
    });
    return res;
  }

  /**
   * Gọi chat completions với hỗ trợ:
   * 1. Sub AI Agent tự động điều hướng và tiêm system prompt
   * 2. Tự động xoay vòng qua các Accounts / API keys của nhà cung cấp (Multi-account rotation)
   * 3. Tự động đổi key khi bị 429 Rate Limit
   * 4. Model Fallback dự phòng khi toàn bộ keys của provider lỗi
   */
  async chat(body: Record<string, unknown>, source: GatewayLog['source'], caller?: GatewayCaller): Promise<Response> {
    if (!body || typeof body !== 'object') {
      throw badRequest('Yêu cầu không hợp lệ: Request body phải là một JSON object.');
    }
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      throw badRequest(
        'Yêu cầu không hợp lệ: Thiếu trường "messages" trong JSON body hoặc "messages" rỗng. ' +
        'Ví dụ mẫu hợp lệ cho Postman / OpenAI API: ' +
        JSON.stringify({
          model: 'auto',
          messages: [{ role: 'user', content: 'Xin chào AI Gateway!' }],
          stream: false,
        }, null, 2),
      );
    }

    const s = settings();
    this.assertAllowed(caller, body.model);
    let subAgentName: string | null = null;
    let extraSystemPrompt: string | undefined;

    // Kiểm tra Sub AI Agent
    const matchedSub = this.findSubAgent(body.model) || this.findSubAgent(body.subAgent);
    if (matchedSub) {
      subAgentName = matchedSub.name;
      extraSystemPrompt = matchedSub.systemPrompt;
      if (matchedSub.temperature !== undefined && body.temperature === undefined) {
        body.temperature = matchedSub.temperature;
      }
      body.model = matchedSub.targetModel;
    }

    // 9Router Model Alias Resolution (tier1, tier2, tier3, auto, combos, bare models)
    let requested = body.model;
    let currentTier: 'tier1' | 'tier2' | 'tier3' | 'custom' | 'combo' = 'custom';
    if (requested === 'tier1') currentTier = 'tier1';
    else if (requested === 'tier2') currentTier = 'tier2';
    else if (requested === 'tier3') currentTier = 'tier3';
    else if (requested === 'auto' || !requested) currentTier = 'tier1';

    // Combo kiểu 9Router: "coding" -> [anthropic/x, openrouter/y, gemini/z]
    const combo = typeof requested === 'string' ? s.combos.find((c) => c.name === requested) : undefined;
    let comboChain: string[] = [];
    if (combo) {
      comboChain = [...combo.models];
      if (combo.strategy === 'round-robin') {
        const start = (this.comboCursor.get(combo.name) ?? 0) % comboChain.length;
        this.comboCursor.set(combo.name, start + 1);
        comboChain = [...comboChain.slice(start), ...comboChain.slice(0, start)];
      }
      requested = comboChain[0];
      currentTier = 'combo';
    }

    const resolved = await this.resolveModel(requested);
    const primary = resolved.full;

    // 9Router RTK Token Saver (Request Token Compressor)
    let rtkSavedTokens = 0;
    let finalMessages = caller?.shop
      ? withIdentity(body.messages) // giữ nguyên tin nhắn của khách: không danh tính, không prompt Sub-Agent
      : withIdentity(body.messages, extraSystemPrompt, Boolean(s.injectIdentity));
    if (s.rtkEnabled) {
      const rtk = compressWithRtk(finalMessages);
      finalMessages = rtk.messages;
      rtkSavedTokens = Math.round(rtk.savedChars / 3.8);
    }
    body = { ...body, messages: finalMessages };

    // 9Router 3-Tier Fallback Chain: Primary -> Tier 2 -> Tier 3 -> các fallback khác
    // Model cụ thể (currentTier = custom) KHÔNG được chuyển sang model khác: khách gọi model nào phải nhận đúng model đó
    const allowModelFallback = currentTier !== 'custom';
    const fallbackPool: string[] = comboChain.slice(1);
    if (allowModelFallback && !combo && s.tier2Model && s.tier2Model !== primary && !fallbackPool.includes(s.tier2Model)) fallbackPool.push(s.tier2Model);
    if (allowModelFallback && !combo && s.tier3Model && s.tier3Model !== primary && !fallbackPool.includes(s.tier3Model)) fallbackPool.push(s.tier3Model);
    for (const fb of combo || !allowModelFallback ? [] : s.fallbacks) {
      if (fb !== primary && !fallbackPool.includes(fb)) fallbackPool.push(fb);
    }
    const candidates = [primary, ...fallbackPool];
    const stream = Boolean(body.stream);
    let lastError: HttpError | null = null;

    for (const [candidateIndex, full] of candidates.entries()) {
      const { provider, model } = parseModel(full);
      const accounts = this.ai.getActiveAccounts(provider, s.rotationStrategy);

      if (accounts.length === 0) {
        lastError = badRequest(`Chưa kết nối API key cho nhà cung cấp ${provider}`);
        this.record({
          at: new Date().toISOString(),
          model: full,
          resolvedModel: resolved.resolvedModel,
          provider,
          subAgent: subAgentName,
          status: 400,
          ms: 0,
          stream,
          source,
          promptTokens: null,
          completionTokens: null,
          error: lastError.message,
          fallbackFrom: candidateIndex > 0 ? primary : null,
        });
        continue;
      }

      // Xoay vòng qua các account trong Pool của provider
      let rotatedNote: string | null = null;
      let providerSucceeded = false;

      for (let accIdx = 0; accIdx < accounts.length; accIdx++) {
        const { account, key, baseUrl } = accounts[accIdx];
        const started = Date.now();
        const base: GatewayLog = {
          at: new Date().toISOString(),
          model: full,
          resolvedModel: resolved.resolvedModel,
          provider,
          accountName: `${account.name} (${account.masked})`,
          subAgent: subAgentName,
          status: 0,
          ms: 0,
          stream,
          source,
          promptTokens: null,
          completionTokens: null,
          rtkSavedTokens,
          costUsd: null,
          error: null,
          fallbackFrom: candidateIndex > 0 ? primary : null,
          rotatedFrom: rotatedNote,
          tier: currentTier,
          keyId: caller?.keyId ?? null,
          combo: combo?.name ?? null,
        };

        const upstreamBody: Record<string, unknown> = { ...body, model };
        if (stream && upstreamBody.stream_options === undefined && ['openai', 'openrouter', 'deepseek', 'groq', '9router'].includes(provider)) {
          upstreamBody.stream_options = { include_usage: true };
        }
        if (provider === 'openrouter' && !upstreamBody.provider && s.openrouterSort && s.openrouterSort !== 'default') {
          upstreamBody.provider = { sort: s.openrouterSort, allow_fallbacks: s.openrouterAllowFallbacks !== false };
        }

        let res: Response;
        try {
          if (provider === 'anthropic') {
            const anthropicBody = openAiToAnthropicPayload(upstreamBody, model);
            res = await fetch(`${baseUrl}/messages`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-api-key': key,
                'anthropic-version': '2023-06-01',
              },
              body: JSON.stringify(anthropicBody),
              signal: AbortSignal.timeout(300_000),
            });
          } else {
            res = await fetch(`${baseUrl}/chat/completions`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${key}`,
                ...(provider === 'gemini' ? { 'x-goog-api-key': key } : {}),
                'HTTP-Referer': 'https://github.com/TXAVL/vps-dashboard',
                'X-Title': 'ZenPanel AI Gateway',
              },
              body: JSON.stringify(upstreamBody),
              signal: AbortSignal.timeout(300_000),
            });
          }
        } catch (err) {
          lastError = new HttpError(502, `Không kết nối được ${provider} (${account.name}): ${(err as Error).message}`);
          this.record({ ...base, status: 502, ms: Date.now() - started, error: lastError.message });
          if (accIdx < accounts.length - 1) {
            rotatedNote = `${account.name} mất kết nối, xoay sang account tiếp theo`;
            continue;
          }
          break;
        }

        const isRateLimit = res.status === 429;
        const retryable = isRateLimit || res.status >= 500;

        if (!res.ok) {
          const text = await res.text().catch(() => '');
          const cleanMsg = cleanErrorMessage(text, res.status, provider);
          const detailedError = `[HTTP ${res.status}] ${cleanMsg} (Phản hồi gốc: ${text.slice(0, 400)})`;

          lastError = new HttpError(res.status, `${provider} [${account.name}]: ${cleanMsg}`);

          if (isRateLimit) {
            this.ai.markAccountRateLimited(provider, account.id, 60_000, cleanMsg);
          } else {
            // 404 = sai/khai tử model, không phải lỗi tài khoản -> không khoá account (model khác vẫn gọi được)
            if (res.status !== 404) this.ai.markAccountError(provider, account.id, cleanMsg);
          }

          this.record({ ...base, status: res.status, ms: Date.now() - started, error: detailedError });

          // Lỗi do request (400/413/422): đổi model/account cũng vô ích -> trả lỗi ngay như OpenRouter
          if ([400, 413, 422].includes(res.status)) throw lastError;
          // Model không tồn tại / đã khai tử ở nhà cung cấp: báo rõ tên model, không âm thầm đổi model
          if (res.status === 404 && !allowModelFallback) {
            throw new HttpError(404, `Model "${model}" không khả dụng trên ${provider} (đã bị khai tử hoặc sai tên): ${cleanMsg}`);
          }
          if (retryable && accIdx < accounts.length - 1) {
            rotatedNote = `${account.name} (${account.masked}) bị ${isRateLimit ? '429 Rate Limit' : 'lỗi server'}, tự đổi sang account tiếp theo`;
            continue;
          }
          break;
        }

        // Thành công! Phục hồi trạng thái hoạt động nếu trước đó tài khoản từng gặp lỗi
        this.ai.markAccountSuccess(provider, account.id);
        providerSucceeded = true;
        const routing = { provider, model: full, fallbackFrom: candidateIndex > 0 ? primary : null, combo: combo?.name ?? null };
        if (stream) {
          if (provider === 'anthropic') {
            return withRouting(this.tapStreamUsage(anthropicStreamToOpenAi(res, model), base, started, provider, model), routing);
          }
          return withRouting(this.tapStreamUsage(res, base, started, provider, model), routing);
        }

        // Không stream: đọc usage thống kê token & chi phí
        if (provider === 'anthropic') {
          const anthropicJson = (await res.json()) as Record<string, unknown>;
          const openAiJson = anthropicToOpenAiResponse(anthropicJson, model);
          const promptTokens = (openAiJson.usage as { prompt_tokens?: number } | undefined)?.prompt_tokens ?? null;
          const completionTokens = (openAiJson.usage as { completion_tokens?: number } | undefined)?.completion_tokens ?? null;
          this.record({
            ...base,
            status: res.status,
            ms: Date.now() - started,
            promptTokens,
            completionTokens,
            costUsd: this.ai.estimateCostUsd(provider, model, promptTokens, completionTokens),
          });
          return withRouting(new Response(JSON.stringify(openAiJson), { status: 200, headers: { 'Content-Type': 'application/json' } }), routing);
        }

        const json = (await res.json()) as { usage?: { prompt_tokens?: number; completion_tokens?: number } };
        const promptTokens = json.usage?.prompt_tokens ?? null;
        const completionTokens = json.usage?.completion_tokens ?? null;
        this.record({
          ...base,
          status: res.status,
          ms: Date.now() - started,
          promptTokens,
          completionTokens,
          costUsd: this.ai.estimateCostUsd(provider, model, promptTokens, completionTokens),
        });
        return withRouting(new Response(JSON.stringify(json), { status: 200, headers: { 'Content-Type': 'application/json' } }), routing);
      }

      if (providerSucceeded) break;
    }

    throw lastError ?? new HttpError(502, 'Tất cả tài khoản và model dự phòng đều không phản hồi');
  }

  /** Theo dõi SSE stream để ghi chính xác token & chi phí mà không làm chậm phản hồi */
  private tapStreamUsage(res: Response, base: GatewayLog, started: number, provider: AiProviderId, model: string): Response {
    if (!res.body) {
      this.record({ ...base, status: res.status, ms: Date.now() - started });
      return res;
    }
    const decoder = new TextDecoder();
    let buffer = '';
    let promptTokens: number | null = null;
    let completionTokens: number | null = null;
    let recorded = false;
    const flushRecord = () => {
      if (recorded) return;
      recorded = true;
      this.record({
        ...base,
        status: res.status,
        ms: Date.now() - started,
        promptTokens,
        completionTokens,
        costUsd: this.ai.estimateCostUsd(provider, model, promptTokens, completionTokens),
      });
    };

    const transform = new TransformStream<Uint8Array, Uint8Array>({
      transform: (chunk, controller) => {
        controller.enqueue(chunk);
        buffer += decoder.decode(chunk, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const parsed = JSON.parse(raw) as { usage?: { prompt_tokens?: number; completion_tokens?: number } };
            if (parsed.usage) {
              if (typeof parsed.usage.prompt_tokens === 'number') promptTokens = parsed.usage.prompt_tokens;
              if (typeof parsed.usage.completion_tokens === 'number') completionTokens = parsed.usage.completion_tokens;
            }
          } catch {
            // bỏ qua dòng chưa hoàn chỉnh
          }
        }
      },
      flush: () => flushRecord(),
    });

    return new Response(res.body.pipeThrough(transform), {
      status: res.status,
      headers: res.headers,
    });
  }
}
