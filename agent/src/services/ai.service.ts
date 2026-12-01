// ZenPanel - Quản lý API key AI (ChatGPT, Claude, Gemini, OpenRouter, NVIDIA) dùng chung cho các app AI
import { readJson, writeJson } from '../core/store.js';
import { badRequest, HttpError } from '../core/validate.js';
import type { ComposeContext } from './appstore.catalog.js';

export type AiProviderId = keyof ComposeContext['ai'];

interface ProviderDef {
  id: AiProviderId;
  label: string;
  /** Endpoint tương thích OpenAI (dùng cho Open WebUI, n8n, Flowise...) */
  baseUrl: string;
  supportsCustomUrl?: boolean;
  keyUrl: string;
  keyHint: string;
  test(key: string, baseUrl: string): Promise<Response>;
}

const timeout = () => AbortSignal.timeout(15_000);
const bearerAuth = (key: string) => ({ Authorization: `Bearer ${key}` });

export const AI_PROVIDERS: ProviderDef[] = [
  {
    id: 'openai',
    label: 'OpenAI (ChatGPT)',
    baseUrl: 'https://api.openai.com/v1',
    supportsCustomUrl: true,
    keyUrl: 'https://platform.openai.com/api-keys',
    keyHint: 'sk-...',
    test: (key, baseUrl) => fetch(`${baseUrl}/models`, { headers: bearerAuth(key), signal: timeout() }),
  },
  {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    baseUrl: 'https://api.anthropic.com/v1',
    supportsCustomUrl: true,
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyHint: 'sk-ant-...',
    test: async (key, baseUrl) => {
      const res = await fetch(`${baseUrl}/messages`, {
        method: 'POST',
        headers: {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'claude-3-5-haiku-20241022',
          max_tokens: 1,
          messages: [{ role: 'user', content: 'hi' }],
        }),
        signal: timeout(),
      });
      if (res.ok) return res;
      // Nếu lỗi là model not found, fallback sang kiểm tra /v1/models
      const clone = res.clone();
      const text = await clone.text().catch(() => '');
      if (text.includes('not_found_error') || text.includes('model')) {
        return fetch(`${baseUrl}/models?limit=1`, {
          headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
          signal: timeout(),
        });
      }
      return res;
    },
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyHint: 'AQ... hoặc AIza...',
    test: (key) =>
      fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`, {
        headers: { 'x-goog-api-key': key, Authorization: `Bearer ${key}` },
        signal: timeout(),
      }),
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyUrl: 'https://openrouter.ai/settings/keys',
    keyHint: 'sk-or-...',
    test: (key, baseUrl) => fetch(`${baseUrl}/key`, { headers: bearerAuth(key), signal: timeout() }),
  },
  {
    id: 'nvidia',
    label: 'NVIDIA NIM',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    keyUrl: 'https://build.nvidia.com/settings/api-keys',
    keyHint: 'nvapi-...',
    test: (key, baseUrl) => fetch(`${baseUrl}/models`, { headers: bearerAuth(key), signal: timeout() }),
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    keyHint: 'sk-...',
    test: (key, baseUrl) => fetch(`${baseUrl}/models`, { headers: bearerAuth(key), signal: timeout() }),
  },
  {
    id: 'groq',
    label: 'Groq (Siêu tốc / Free Tier)',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyUrl: 'https://console.groq.com/keys',
    keyHint: 'gsk_...',
    test: (key, baseUrl) => fetch(`${baseUrl}/models`, { headers: bearerAuth(key), signal: timeout() }),
  },
  {
    id: '9router',
    label: '9Router (Self-Hosted)',
    baseUrl: 'http://127.0.0.1:20128/v1',
    supportsCustomUrl: true,
    keyUrl: 'https://github.com/decolua/9router',
    keyHint: 'sk-9router-... hoặc local',
    test: (key, baseUrl) => fetch(`${baseUrl}/models`, { headers: bearerAuth(key), signal: timeout() }),
  },
  {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    baseUrl: 'http://127.0.0.1:11434/v1',
    supportsCustomUrl: true,
    keyUrl: 'https://openrouter.ai/docs',
    keyHint: 'sk-... hoặc local',
    test: (key, baseUrl) => fetch(`${baseUrl}/models`, { headers: bearerAuth(key), signal: timeout() }),
  },
];

/**
 * Làm sạch và chuyển đổi phản hồi lỗi dạng thô (JSON, Array, Error object) từ các nhà cung cấp AI
 * thành thông báo tiếng Việt trực quan, thân thiện cho người dùng cuối.
 */
export function cleanErrorMessage(rawText: string, status = 500, provider?: string): string {
  if (!rawText) return `Lỗi HTTP ${status}`;
  let message = '';
  let providerName = '';
  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      const first = parsed[0] as { error?: { message?: string; status?: string; code?: number } | string; message?: string };
      if (typeof first?.error === 'string') message = first.error;
      else if (first?.error?.message) message = first.error.message;
      else if (first?.message) message = first.message;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as {
        error?: {
          message?: string;
          type?: string;
          code?: string | number;
          metadata?: { provider_name?: string; raw?: string };
        } | string;
        message?: string;
        detail?: string;
        metadata?: { provider_name?: string; raw?: string };
      };
      if (typeof obj.error === 'string') {
        message = obj.error;
      } else if (obj.error?.message) {
        message = obj.error.message;
        if (typeof obj.error === 'object' && obj.error.metadata?.provider_name) {
          providerName = obj.error.metadata.provider_name;
        }
      } else if (obj.message) {
        message = obj.message;
      } else if (obj.detail) {
        message = obj.detail;
      }
      if (!providerName && obj.metadata?.provider_name) {
        providerName = obj.metadata.provider_name;
      }
    }
  } catch {
    message = rawText.trim();
  }

  if (!message) message = rawText.trim();

  // 1. Model 404 / Không còn tồn tại / Đã bị nhà cung cấp khai tử
  if (
    message.includes('is no longer available') ||
    message.includes('NOT_FOUND') ||
    (status === 404 && (message.toLowerCase().includes('model') || rawText.includes('models/')))
  ) {
    const modelMatch = message.match(/models\/([a-zA-Z0-9.-]+)/) ?? message.match(/^(\S+) is no longer available/);
    const modelName = modelMatch ? modelMatch[1] : 'yêu cầu';
    return `Model "${modelName}" không còn khả dụng hoặc đã bị nhà cung cấp ngừng hỗ trợ. Vui lòng chọn model mới hơn (như gemini-3.5-flash-lite) trong cấu hình.`;
  }

  // 2. Hết credit / Số dư tài khoản không đủ (Anthropic Claude, OpenAI, OpenRouter)
  if (
    message.includes('credit balance is too low') ||
    message.includes('insufficient_quota') ||
    message.includes('insufficient credits') ||
    message.includes('purchase credits') ||
    status === 402
  ) {
    return 'Số dư tài khoản không đủ để gọi API (Credit balance is too low). Vui lòng nâng cấp gói hoặc nạp thêm credits tại trang quản trị nhà cung cấp.';
  }

  // 3. API Key sai, không hợp lệ hoặc đã bị thu hồi
  if (
    status === 401 ||
    status === 403 ||
    message.includes('API key not valid') ||
    message.includes('invalid x-api-key') ||
    message.includes('Incorrect API key') ||
    message.includes('authentication_error')
  ) {
    return 'API Key không hợp lệ, sai cú pháp hoặc đã bị nhà cung cấp thu hồi.';
  }

  // 4. Rate Limit (429)
  if (
    status === 429 ||
    message.includes('Resource has been exhausted') ||
    message.includes('rate limit')
  ) {
    return 'Tài khoản vượt quá hạn mức yêu cầu (429 Rate Limit / Quota Exceeded). Hệ thống sẽ tự động tạm dừng hoặc chuyển sang tài khoản khác.';
  }

  // 5. Lỗi OpenRouter / Đối tác hạ tầng Upstream (Provider returned error / 502 / No available providers)
  if (
    message.includes('Provider returned error') ||
    message.includes('No available providers') ||
    message.includes('temporarily unavailable') ||
    message.includes('upstream provider') ||
    message.includes('down for maintenance') ||
    message.includes('Endpoint is down') ||
    (status >= 502 && (message.toLowerCase().includes('provider') || rawText.includes('metadata')))
  ) {
    const upstream = providerName ? `từ đối tác "${providerName}" trên ` : '';
    return `Hạ tầng mô hình AI (${upstream}${provider || 'OpenRouter'}) đang quá tải hoặc gặp sự cố gián đoạn tạm thời (502 Provider Error). Vui lòng thử lại sau giây lát hoặc đổi sang model khác.`;
  }

  // 6. Lỗi Bad Gateway / Service Unavailable chung (502, 503, 504)
  if (status === 502 || status === 503 || status === 504) {
    return `Máy chủ ${provider || 'nhà cung cấp AI'} đang tạm thời gián đoạn kết nối hoặc bảo trì (HTTP ${status}). Vui lòng thử lại sau giây lát.`;
  }

  // 7. Chuẩn hóa nếu chuỗi vẫn còn format json thô
  if (message.startsWith('{') || message.startsWith('[')) {
    try {
      const j = JSON.parse(message);
      if (j && typeof j === 'object') {
        const inner = j.message || j.error?.message || j.error;
        if (typeof inner === 'string') message = inner;
      }
    } catch {
      // bỏ qua
    }
  }

  return message.slice(0, 350);
}

export interface AiAccountKey {
  id: string;
  name: string;
  key: string;
  masked: string;
  status: 'active' | 'rate_limited' | 'error';
  lastUsedAt?: string;
  rateLimitedUntil?: number;
  errorMsg?: string;
}

interface StoredKey {
  key: string;
  keys?: AiAccountKey[];
  baseUrl?: string;
  rotationStrategy?: 'round-robin' | 'fallback-only';
  savedAt: string;
  lastTest: { ok: boolean; at: string; message: string } | null;
  /** Model mặc định khi gọi nhà cung cấp này (chọn trong danh sách model đã tải) */
  defaultModel?: string | null;
}

export interface AiModel {
  id: string;
  name: string;
  contextLength: number | null;
  /** USD / 1 triệu token (chỉ OpenRouter công khai giá qua API) */
  pricing: { prompt: number; completion: number } | null;
  description: string;
  isFree?: boolean;
}

export interface OpenRouterStatus {
  configured: boolean;
  credits: { totalCredits: number; totalUsage: number; remaining: number } | null;
  keyInfo: {
    label: string;
    isFreeTier: boolean;
    limit: number | null;
    limitRemaining: number | null;
    usage: number;
    usageDaily: number;
    usageWeekly: number;
    usageMonthly: number;
  } | null;
  freeModelsCount: number;
  error?: string;
}

const modelCache = new Map<AiProviderId, { at: number; models: AiModel[] }>();
// Con trỏ Round-Robin theo từng provider
const roundRobinIndex = new Map<string, number>();

const bearer = (key: string) => ({ Authorization: `Bearer ${key}` });

function effectiveBaseUrl(def: { baseUrl: string }, stored?: StoredKey): string {
  const custom = stored?.baseUrl?.trim().replace(/\/+$/, '');
  return custom || def.baseUrl;
}

/** Tải danh sách model từ API của từng nhà cung cấp, chuẩn hoá về cùng 1 dạng */
async function fetchModels(id: AiProviderId, key: string, baseUrl: string): Promise<AiModel[]> {
  const get = async <T,>(url: string, headers: Record<string, string> = {}) => {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
    if (res.status === 401 || res.status === 403) throw badRequest('API key sai hoặc không có quyền liệt kê model');
    if (!res.ok) throw new HttpError(502, `Nhà cung cấp trả về lỗi ${res.status} khi tải danh sách model`);
    return (await res.json()) as T;
  };
  const plain = (ids: string[], freeAll = false) => ids.map((m) => ({ id: m, name: m, contextLength: null, pricing: null, description: '', isFree: freeAll || m.endsWith(':free') }));
  switch (id) {
    case 'openai': {
      const data = await get<{ data: { id: string }[] }>(`${baseUrl}/models`, bearer(key));
      // Bỏ các model không dùng cho chat (embedding, audio, ảnh, moderation...)
      return plain(data.data.map((m) => m.id).filter((m) => /^(gpt|o\d|chatgpt)/.test(m) && !/(audio|realtime|transcribe|tts|image|search)/.test(m)).sort());
    }
    case 'anthropic': {
      const data = await get<{ data: { id: string; display_name: string }[] }>(`${baseUrl}/models?limit=100`, { 'x-api-key': key, 'anthropic-version': '2023-06-01' });
      return data.data.map((m) => ({ id: m.id, name: m.display_name, contextLength: null, pricing: null, description: '', isFree: false }));
    }
    case 'gemini': {
      const data = await get<{ models: { name: string; displayName: string; description?: string; inputTokenLimit?: number; supportedGenerationMethods?: string[] }[] }>(
        `https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(key)}`,
        { 'x-goog-api-key': key, Authorization: `Bearer ${key}` },
      );
      return data.models
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => ({
          id: m.name.replace(/^models\//, ''),
          name: m.displayName,
          contextLength: m.inputTokenLimit ?? null,
          pricing: null,
          description: m.description ?? '',
          isFree: true,
        }));
    }
    case 'openrouter': {
      const data = await get<{ data: { id: string; name: string; description?: string; context_length?: number; pricing?: { prompt: string; completion: string } }[] }>(
        `${baseUrl}/models`,
        bearer(key),
      );
      return data.data.map((m) => {
        const pricing = m.pricing ? { prompt: Number(m.pricing.prompt) * 1e6, completion: Number(m.pricing.completion) * 1e6 } : null;
        const isFree = m.id.endsWith(':free') || (pricing !== null && pricing.prompt === 0 && pricing.completion === 0);
        return {
          id: m.id,
          name: m.name,
          contextLength: m.context_length ?? null,
          pricing,
          description: m.description ?? '',
          isFree,
        };
      });
    }
    case 'nvidia':
    case 'groq': {
      const data = await get<{ data: { id: string }[] }>(`${baseUrl}/models`, bearer(key));
      return plain(data.data.map((m) => m.id).sort(), true);
    }
    case 'deepseek':
    case '9router':
    case 'custom': {
      const data = await get<{ data: { id: string; owned_by?: string }[] }>(`${baseUrl}/models`, bearer(key));
      return plain(data.data.map((m) => m.id).sort());
    }
  }
}

const FILE = 'ai-keys.json';
const load = () => readJson<Partial<Record<AiProviderId, StoredKey>>>(FILE, {});

function provider(id: string): ProviderDef {
  const def = AI_PROVIDERS.find((p) => p.id === id);
  if (!def) throw new HttpError(404, 'Nhà cung cấp AI không hợp lệ');
  return def;
}

/** Che key khi trả về dashboard: chỉ hiện 4 ký tự đầu và cuối */
export const maskKey = (key: string) => (key.length <= 10 ? '••••' : `${key.slice(0, 6)}••••${key.slice(-4)}`);

export class AiService {
  list() {
    const stored = load();
    return AI_PROVIDERS.map(({ test: _test, ...def }) => {
      const item = stored[def.id];
      const accounts = this.getAccounts(def.id);
      return {
        ...def,
        defaultBaseUrl: def.baseUrl,
        baseUrl: effectiveBaseUrl(def, item),
        supportsCustomUrl: Boolean(def.supportsCustomUrl),
        configured: Boolean(item && (item.key || (item.keys && item.keys.length > 0))),
        masked: item ? maskKey(item.key) : null,
        savedAt: item?.savedAt ?? null,
        lastTest: item?.lastTest ?? null,
        defaultModel: item?.defaultModel ?? null,
        accounts,
        totalAccounts: accounts.length,
        activeAccounts: accounts.filter((a) => a.status === 'active').length,
      };
    });
  }

  isConfigured(id: string): boolean {
    const list = this.list();
    const target = list.find((p) => p.id === id);
    return Boolean(target?.configured && target.activeAccounts > 0);
  }

  /** Lấy danh sách accounts của 1 provider, tự động phục hồi nếu rate limit đã hết hạn */
  getAccounts(id: string): AiAccountKey[] {
    const def = provider(id);
    const stored = load();
    const item = stored[def.id];
    if (!item) return [];

    let list: AiAccountKey[] = item.keys && item.keys.length > 0 ? item.keys : [];
    // Nếu chưa có keys[] nhưng có key đơn lẻ: tự bọc thành Account #1
    if (list.length === 0 && item.key) {
      list = [
        {
          id: 'acc_default',
          name: 'Tài khoản #1 (Mặc định)',
          key: item.key,
          masked: maskKey(item.key),
          status: 'active',
          lastUsedAt: item.savedAt,
        },
      ];
    }

    const now = Date.now();
    let changed = false;
    list = list.map((acc) => {
      if (acc.status === 'rate_limited' && acc.rateLimitedUntil && now >= acc.rateLimitedUntil) {
        changed = true;
        return { ...acc, status: 'active', rateLimitedUntil: undefined, errorMsg: undefined };
      }
      return acc;
    });

    if (changed) {
      stored[def.id] = { ...item, keys: list };
      writeJson(FILE, stored);
    }

    return list;
  }

  async save(id: string, input: unknown, customBaseUrl?: string): Promise<void> {
    const def = provider(id);
    const stored = load();
    const existing = stored[def.id];
    const minLen = def.supportsCustomUrl ? 3 : 10;

    // Hỗ trợ nhập chuỗi nhiều dòng hoặc nhiều key
    let lines: string[] = [];
    if (typeof input === 'string') {
      lines = input
        .split(/[\r\n,]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= minLen);
    } else if (Array.isArray(input)) {
      lines = input.map((s) => String(s).trim()).filter((s) => s.length >= minLen);
    }

    if (lines.length === 0) throw badRequest('Vui lòng nhập ít nhất một API key hợp lệ');

    const accounts: AiAccountKey[] = lines.map((k, idx) => ({
      id: `acc_${Date.now()}_${idx + 1}`,
      name: `Tài khoản #${idx + 1}`,
      key: k,
      masked: maskKey(k),
      status: 'active',
      lastUsedAt: new Date().toISOString(),
    }));

    const baseUrl = customBaseUrl?.trim() ? this.normalizeBaseUrl(customBaseUrl) : existing?.baseUrl;

    stored[def.id] = {
      key: accounts[0].key,
      keys: accounts,
      ...(baseUrl ? { baseUrl } : {}),
      savedAt: new Date().toISOString(),
      lastTest: null,
      defaultModel: existing?.defaultModel ?? null,
    };

    modelCache.delete(def.id);
    writeJson(FILE, stored);
    await this.test(id).catch(() => undefined);
  }

  private normalizeBaseUrl(raw: string): string {
    const cleaned = raw.trim().replace(/\/+$/, '');
    if (!/^https?:\/\/.+/i.test(cleaned)) throw badRequest('Base URL phải bắt đầu bằng http:// hoặc https://');
    return cleaned;
  }

  setBaseUrl(id: string, baseUrl: string | null): void {
    const def = provider(id);
    if (!def.supportsCustomUrl) throw badRequest(`${def.label} không hỗ trợ đổi Base URL`);
    const stored = load();
    const item = stored[def.id];
    if (!item) throw badRequest('Chưa kết nối API key cho nhà cung cấp này');
    const clean = baseUrl?.trim() ? this.normalizeBaseUrl(baseUrl) : undefined;
    stored[def.id] = { ...item, baseUrl: clean };
    modelCache.delete(def.id);
    writeJson(FILE, stored);
  }

  /** Thêm 1 account mới vào pool */
  async addAccount(id: string, key: string, name?: string): Promise<AiAccountKey[]> {
    const def = provider(id);
    const cleanKey = key.trim();
    const minLen = def.supportsCustomUrl ? 3 : 10;
    if (cleanKey.length < minLen) throw badRequest('API key không hợp lệ');

    const stored = load();
    const item = stored[def.id] ?? {
      key: cleanKey,
      savedAt: new Date().toISOString(),
      lastTest: null,
      defaultModel: null,
    };

    const currentAccounts = this.getAccounts(def.id);
    const newAcc: AiAccountKey = {
      id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: name?.trim() || `Tài khoản #${currentAccounts.length + 1}`,
      key: cleanKey,
      masked: maskKey(cleanKey),
      status: 'active',
      lastUsedAt: new Date().toISOString(),
    };

    const nextAccounts = [...currentAccounts, newAcc];
    stored[def.id] = {
      ...item,
      key: nextAccounts[0].key,
      keys: nextAccounts,
      savedAt: new Date().toISOString(),
    };

    modelCache.delete(def.id);
    writeJson(FILE, stored);
    return nextAccounts;
  }

  /** Xoá 1 account khỏi pool */
  removeAccount(id: string, accountId: string): AiAccountKey[] {
    const def = provider(id);
    const stored = load();
    const item = stored[def.id];
    if (!item) return [];

    const accounts = this.getAccounts(def.id).filter((a) => a.id !== accountId);
    if (accounts.length === 0) {
      delete stored[def.id];
    } else {
      stored[def.id] = {
        ...item,
        key: accounts[0].key,
        keys: accounts,
      };
    }
    writeJson(FILE, stored);
    return accounts;
  }

  /** Đặt lại trạng thái active cho account */
  resetAccountStatus(id: string, accountId: string): void {
    const def = provider(id);
    const stored = load();
    const item = stored[def.id];
    if (!item) return;

    const accounts = this.getAccounts(def.id).map((a) => (a.id === accountId ? { ...a, status: 'active' as const, rateLimitedUntil: undefined, errorMsg: undefined } : a));
    stored[def.id] = { ...item, keys: accounts };
    writeJson(FILE, stored);
  }

  /** Đánh dấu account bị rate limit tạm thời (mặc định 60s) để xoay sang account khác */
  markAccountRateLimited(id: string, accountId: string, durationMs = 60_000, errorMsg?: string): void {
    const def = provider(id);
    const stored = load();
    const item = stored[def.id];
    if (!item) return;

    const accounts = this.getAccounts(def.id).map((a) =>
      a.id === accountId
        ? {
            ...a,
            status: 'rate_limited' as const,
            rateLimitedUntil: Date.now() + durationMs,
            errorMsg: errorMsg || 'Bị quá giới hạn yêu cầu (429 Rate Limit), đang tạm dừng và xoay sang account khác',
          }
        : a,
    );
    stored[def.id] = { ...item, keys: accounts };
    writeJson(FILE, stored);
  }

  /** Đánh dấu account bị lỗi (sai key, hết credit, model không tồn tại...) và đồng bộ trạng thái lỗi nhà cung cấp */
  markAccountError(id: string, accountId: string, errorMsg: string): void {
    const def = provider(id);
    const stored = load();
    const item = stored[def.id];
    if (!item) return;

    const accounts = this.getAccounts(def.id).map((a) =>
      a.id === accountId
        ? {
            ...a,
            status: 'error' as const,
            errorMsg,
          }
        : a,
    );

    stored[def.id] = {
      ...item,
      keys: accounts,
      lastTest: {
        ok: false,
        at: new Date().toISOString(),
        message: errorMsg,
      },
    };
    writeJson(FILE, stored);
  }

  /** Đánh dấu account thành công và phục hồi trạng thái hoạt động nếu trước đó bị lỗi */
  markAccountSuccess(id: string, accountId: string): void {
    const def = provider(id);
    const stored = load();
    const item = stored[def.id];
    if (!item) return;

    let needSave = false;
    const accounts = this.getAccounts(def.id).map((a) => {
      if (a.id === accountId && (a.status !== 'active' || a.errorMsg)) {
        needSave = true;
        return {
          ...a,
          status: 'active' as const,
          errorMsg: undefined,
          rateLimitedUntil: undefined,
          lastUsedAt: new Date().toISOString(),
        };
      }
      return a;
    });

    if (item.lastTest?.ok === false) {
      needSave = true;
      item.lastTest = {
        ok: true,
        at: new Date().toISOString(),
        message: 'Hoạt động tốt',
      };
    }

    if (needSave) {
      stored[def.id] = {
        ...item,
        keys: accounts,
      };
      writeJson(FILE, stored);
    }
  }

  remove(id: string): void {
    const def = provider(id);
    const stored = load();
    delete stored[def.id];
    writeJson(FILE, stored);
  }

  async test(id: string): Promise<{ ok: boolean; message: string }> {
    const def = provider(id);
    const stored = load();
    const item = stored[def.id];
    if (!item) throw badRequest('Chưa lưu API key cho nhà cung cấp này');
    const keyToTest = item.key;
    const baseUrl = effectiveBaseUrl(def, item);
    const primaryAccId = item.keys?.[0]?.id ?? 'acc_default';
    let result: { ok: boolean; message: string };
    try {
      const res = await def.test(keyToTest, baseUrl);
      if (res.ok) {
        result = { ok: true, message: 'API key hợp lệ & Kết nối tốt' };
        this.markAccountSuccess(def.id, primaryAccId);
      } else {
        const text = await res.text().catch(() => '');
        const clean = cleanErrorMessage(text, res.status, def.id);
        result = { ok: false, message: clean };
        this.markAccountError(def.id, primaryAccId, clean);
      }
    } catch (err) {
      const clean = `Không kết nối được: ${(err as Error).message}`;
      result = { ok: false, message: clean };
      this.markAccountError(def.id, primaryAccId, clean);
    }
    stored[def.id] = { ...item, lastTest: { ...result, at: new Date().toISOString() } };
    writeJson(FILE, stored);
    return result;
  }

  /** Danh sách model của nhà cung cấp (cache 30 phút) */
  async models(id: string, refresh = false): Promise<AiModel[]> {
    const def = provider(id);
    const accounts = this.getAccounts(def.id);
    if (accounts.length === 0) throw badRequest('Chưa kết nối API key cho nhà cung cấp này');
    const cached = modelCache.get(def.id);
    if (cached && !refresh && Date.now() - cached.at < 30 * 60_000) return cached.models;
    const stored = load();
    const baseUrl = effectiveBaseUrl(def, stored[def.id]);
    // Ưu tiên dùng account active đầu tiên để fetch
    const activeAcc = accounts.find((a) => a.status === 'active') ?? accounts[0];
    const models = await fetchModels(def.id, activeAcc.key, baseUrl);
    modelCache.set(def.id, { at: Date.now(), models });
    return models;
  }

  setDefaultModel(id: string, model: string | null): void {
    const def = provider(id);
    const stored = load();
    const item = stored[def.id];
    if (!item) throw badRequest('Chưa kết nối API key cho nhà cung cấp này');
    stored[def.id] = { ...item, defaultModel: model?.trim() || null };
    writeJson(FILE, stored);
  }

  /**
   * Lấy credentials kèm cơ chế xoay vòng Round-Robin qua các Account đang active.
   * Nếu có nhiều account, mỗi lần gọi sẽ luân phiên lấy account tiếp theo.
   */
  credentials(id: string): { account: AiAccountKey; key: string; baseUrl: string; defaultModel: string | null; poolSize: number } | null {
    const def = AI_PROVIDERS.find((p) => p.id === id);
    if (!def) return null;
    const accounts = this.getAccounts(def.id);
    if (accounts.length === 0) return null;

    // Lọc các accounts active hoặc thử lại rate limit
    let activeList = accounts.filter((a) => a.status === 'active');
    if (activeList.length === 0) {
      // Nếu tất cả đều bị rate limit, lấy account có thời gian hết hạn gần nhất để thử lại
      activeList = [...accounts].sort((a, b) => (a.rateLimitedUntil ?? 0) - (b.rateLimitedUntil ?? 0));
    }

    // Round Robin qua activeList
    const currentIdx = roundRobinIndex.get(def.id) ?? 0;
    const selected = activeList[currentIdx % activeList.length];
    roundRobinIndex.set(def.id, (currentIdx + 1) % activeList.length);

    const stored = load();
    const item = stored[def.id];

    return {
      account: selected,
      key: selected.key,
      baseUrl: effectiveBaseUrl(def, item),
      defaultModel: item?.defaultModel ?? null,
      poolSize: accounts.length,
    };
  }

  /** Lấy danh sách accounts theo thứ tự ưu tiên (failover giữ nguyên thứ tự, round-robin xoay vòng qua account active) */
  getActiveAccounts(id: string, strategy: 'failover' | 'round-robin' = 'failover'): { account: AiAccountKey; key: string; baseUrl: string }[] {
    const def = AI_PROVIDERS.find((p) => p.id === id);
    if (!def) return [];
    const accounts = this.getAccounts(def.id);
    if (!accounts.length) return [];
    const stored = load();
    const baseUrl = effectiveBaseUrl(def, stored[def.id]);

    const active = accounts.filter((a) => a.status === 'active');
    const limited = accounts
      .filter((a) => a.status === 'rate_limited')
      .sort((a, b) => (a.rateLimitedUntil ?? 0) - (b.rateLimitedUntil ?? 0));
    const errored = accounts.filter((a) => a.status === 'error');

    let orderedActive = active;
    if (strategy === 'round-robin' && active.length > 1) {
      const idx = (roundRobinIndex.get(def.id) ?? 0) % active.length;
      roundRobinIndex.set(def.id, (idx + 1) % active.length);
      orderedActive = [...active.slice(idx), ...active.slice(0, idx)];
    }

    // Ưu tiên account active; chỉ thử limited/errored nếu không còn active hoặc tất cả active fail
    const combined = orderedActive.length > 0 ? [...orderedActive, ...limited] : [...limited, ...errored];
    return combined.map((account) => ({
      account,
      key: account.key,
      baseUrl,
    }));
  }

  /** Ước tính chi phí USD dựa trên bảng giá model đã cache (OpenRouter) */
  estimateCostUsd(providerId: AiProviderId, modelId: string, promptTokens: number | null, completionTokens: number | null): number | null {
    if (promptTokens === null && completionTokens === null) return null;
    const cached = modelCache.get(providerId)?.models;
    const found = cached?.find((m) => m.id === modelId);
    if (!found?.pricing) return null;
    const inCost = ((promptTokens ?? 0) / 1_000_000) * found.pricing.prompt;
    const outCost = ((completionTokens ?? 0) / 1_000_000) * found.pricing.completion;
    return +(inCost + outCost).toFixed(6);
  }

  /** Thông tin tín dụng & hạn mức OpenRouter (credits + key info + số model miễn phí) */
  async openRouterStatus(): Promise<OpenRouterStatus> {
    const accounts = this.getAccounts('openrouter');
    if (accounts.length === 0) {
      return { configured: false, credits: null, keyInfo: null, freeModelsCount: 0 };
    }
    const active = accounts.find((a) => a.status === 'active') ?? accounts[0];
    const baseUrl = effectiveBaseUrl(provider('openrouter'), load().openrouter);
    try {
      const [keyRes, creditsRes, models] = await Promise.all([
        fetch(`${baseUrl}/key`, { headers: bearer(active.key), signal: timeout() }).catch(() => null),
        fetch(`${baseUrl}/credits`, { headers: bearer(active.key), signal: timeout() }).catch(() => null),
        this.models('openrouter').catch(() => [] as AiModel[]),
      ]);

      let keyInfo: OpenRouterStatus['keyInfo'] = null;
      if (keyRes?.ok) {
        const kd = ((await keyRes.json()) as { data?: Record<string, unknown> }).data ?? {};
        keyInfo = {
          label: String(kd.label ?? active.name),
          isFreeTier: Boolean(kd.is_free_tier),
          limit: typeof kd.limit === 'number' ? kd.limit : null,
          limitRemaining: typeof kd.limit_remaining === 'number' ? kd.limit_remaining : null,
          usage: Number(kd.usage ?? 0),
          usageDaily: Number(kd.usage_daily ?? 0),
          usageWeekly: Number(kd.usage_weekly ?? 0),
          usageMonthly: Number(kd.usage_monthly ?? 0),
        };
      }

      let credits: OpenRouterStatus['credits'] = null;
      if (creditsRes?.ok) {
        const cd = ((await creditsRes.json()) as { data?: { total_credits?: number; total_usage?: number } }).data;
        if (cd) {
          const totalCredits = Number(cd.total_credits ?? 0);
          const totalUsage = Number(cd.total_usage ?? 0);
          credits = { totalCredits, totalUsage, remaining: Math.max(0, +(totalCredits - totalUsage).toFixed(4)) };
        }
      }

      return {
        configured: true,
        credits,
        keyInfo,
        freeModelsCount: models.filter((m) => m.isFree || m.id.endsWith(':free')).length,
      };
    } catch (err) {
      return { configured: true, credits: null, keyInfo: null, freeModelsCount: 0, error: (err as Error).message };
    }
  }

  /** Key + endpoint để bơm vào docker-compose của các app AI */
  context(): ComposeContext {
    const stored = load();
    const ai: ComposeContext['ai'] = {};
    for (const def of AI_PROVIDERS) {
      const item = stored[def.id];
      if (item) ai[def.id] = { key: item.key, baseUrl: effectiveBaseUrl(def, item) };
    }
    return { ai };
  }
}
