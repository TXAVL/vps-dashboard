// ZenPanel - AI Gateway (shared)
import { Globe, Route, Sparkles, Zap } from 'lucide-react';
import { cn } from '../../components/ui';
import type { Combo } from '../AiConnectTab';

export interface AiModel {
  id: string;
  name: string;
  provider: string;
  contextLength: number | null;
  pricing: { prompt: number; completion: number } | null;
  description?: string;
}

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
}

export interface CompanyWorker {
  id: string;
  name: string;
  role: string;
  avatar: string;
  targetModel: string;
  systemPrompt: string;
  enabled: boolean;
}

export interface MasterBotConfig {
  name: string;
  role: string;
  targetModel: string;
  systemPrompt: string;
}

export interface AiCompanyConfig {
  enabled: boolean;
  masterBot: MasterBotConfig;
  workers: CompanyWorker[];
}

export interface CompanyStreamEvent {
  type: 'phase' | 'plan' | 'worker_start' | 'worker_done' | 'worker_error' | 'boss_chunk' | 'done' | 'error';
  phase?: 'planning' | 'working' | 'synthesizing' | 'completed';
  message?: string;
  plan?: {
    taskSummary: string;
    subtasks: { workerId: string; workerName: string; instruction: string }[];
  };
  workerId?: string;
  workerName?: string;
  modelUsed?: string;
  instruction?: string;
  result?: string;
  delta?: string;
  fullReport?: string;
  error?: string;
}

export interface GatewaySettings {
  enabled: boolean;
  apiKey: string;
  defaultModel: string | null;
  fallbacks: string[];
  // 9Router architecture extensions
  tier1Model?: string | null;
  tier2Model?: string | null;
  tier3Model?: string | null;
  rtkEnabled?: boolean;
  rotationStrategy?: 'failover' | 'round-robin';
  combos?: Combo[];
  injectIdentity?: boolean;
  openrouterSort?: 'default' | 'price' | 'latency' | 'throughput';
  openrouterAllowFallbacks?: boolean;
  /** Model cố định cho từng hãng: khách gửi "claude", "gpt"... -> dùng model này */
  familyModels?: Record<string, string>;
}

/** Danh sách hãng AI (khớp MODEL_FAMILIES ở agent/src/services/aigateway.service.ts) */
export const MODEL_FAMILIES: { id: string; label: string; org: string; match: RegExp; aliases: string[] }[] = [
  { id: 'claude', label: 'Claude (Anthropic)', org: 'anthropic', match: /^claude/, aliases: ['anthropic'] },
  { id: 'gpt', label: 'ChatGPT (OpenAI)', org: 'openai', match: /^(gpt|o\d|chatgpt|codex)/, aliases: ['chatgpt', 'openai'] },
  { id: 'grok', label: 'Grok (xAI)', org: 'x-ai', match: /^grok/, aliases: ['xai', 'x-ai'] },
  { id: 'deepseek', label: 'DeepSeek', org: 'deepseek', match: /^deepseek/, aliases: [] },
  { id: 'gemini', label: 'Gemini (Google)', org: 'google', match: /^(gemini|gemma)/, aliases: ['google'] },
  { id: 'muse', label: 'Muse (Meta)', org: 'meta', match: /^muse/, aliases: ['meta'] },
  { id: 'llama', label: 'Llama (Meta)', org: 'meta-llama', match: /^llama/, aliases: [] },
  { id: 'mistral', label: 'Mistral', org: 'mistralai', match: /^(mistral|mixtral|codestral|devstral|magistral)/, aliases: [] },
  { id: 'qwen', label: 'Qwen', org: 'qwen', match: /^(qwen|qwq)/, aliases: [] },
  { id: 'kimi', label: 'Kimi (Moonshot)', org: 'moonshotai', match: /^kimi/, aliases: ['moonshot'] },
];

export function modelOfFamily(id: string, family: { org: string; match: RegExp }): boolean {
  const lower = id.toLowerCase();
  if (lower.endsWith(':batch')) return false;
  return lower.includes(`${family.org}/`) || family.match.test(lower.slice(lower.lastIndexOf('/') + 1));
}

export interface GatewayApiKeyView {
  id: string;
  name: string;
  masked: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  enabled: boolean;
  rpmLimit?: number | null;
  dailyTokenLimit?: number | null;
  allowedModels?: string[];
}

export interface GatewayLog {
  at: string;
  model: string;
  resolvedModel?: string;
  tier?: 'tier1' | 'tier2' | 'tier3' | 'combo' | 'custom' | null;
  combo?: string | null;
  provider: string;
  accountName?: string | null;
  subAgent?: string | null;
  status: number;
  ms: number;
  stream: boolean;
  source: 'api' | 'playground' | 'agent';
  promptTokens: number | null;
  completionTokens: number | null;
  rtkSavedTokens?: number | null;
  costUsd?: number | null;
  error: string | null;
  fallbackFrom: string | null;
  rotatedFrom?: string | null;
}


export const ctx = (n: number | null) => (n ? (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1000)}K`) : '—');
export const price = (n: number) => (n === 0 ? 'Miễn phí' : `$${n < 0.01 ? n.toFixed(4) : n.toFixed(2)}`);

// --- Biểu tượng Vector SVG chính thức cho các nhà cung cấp AI & Sub-Agents ---

export function OpenAiIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-label="OpenAI">
      <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.5045 4.5045 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.6669zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" />
    </svg>
  );
}

export function ClaudeSparkIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="#D97757" role="img" className={className} xmlns="http://www.w3.org/2000/svg" aria-label="Claude">
      <title>Claude</title>
      <path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z" />
    </svg>
  );
}

export function GeminiIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28.01 28" fill="none" className={className} xmlns="http://www.w3.org/2000/svg" aria-label="Google Gemini">
      <defs>
        <radialGradient id="gemini-brand-new" cx="20%" cy="20%" r="95%">
          <stop offset="5%" stopColor="#4da3ff" />
          <stop offset="30%" stopColor="#6976f7" />
          <stop offset="60%" stopColor="#9b5bf0" />
          <stop offset="90%" stopColor="#e04ea0" />
          <stop offset="100%" stopColor="#ff7043" />
        </radialGradient>
      </defs>
      <path
        d="M14 28c0-1.94-.37-3.76-1.12-5.46-.72-1.7-1.72-3.19-2.98-4.45s-2.74-2.25-4.44-2.97C3.76 14.37 1.94 14 0 14c1.94 0 3.76-.36 5.46-1.09 1.7-.75 3.19-1.75 4.44-3.01 1.26-1.26 2.25-2.74 2.98-4.44C13.63 3.76 14 1.94 14 0c0 1.94.36 3.76 1.09 5.46.75 1.7 1.75 3.19 3.01 4.44 1.26 1.26 2.74 2.26 4.45 3.01 1.7.72 3.52 1.09 5.46 1.09-1.94 0-3.76.37-5.46 1.12-1.7.72-3.19 1.71-4.45 2.97s-2.26 2.74-3.01 4.45A13.86 13.86 0 0 0 14 28z"
        fill="url(#gemini-brand-new)"
      />
    </svg>
  );
}

export function OpenRouterIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-label="OpenRouter">
      <path d="M18.82 7.74a1.64 1.64 0 0 0-1.63-1.64h-3.14V3.64A1.64 1.64 0 0 0 12.41 2h-.82a1.64 1.64 0 0 0-1.64 1.64v2.46H6.81a1.64 1.64 0 0 0-1.64 1.64v5.46a1.64 1.64 0 0 0 1.64 1.64h3.14v4.46a1.64 1.64 0 0 0 1.64 1.64h.82a1.64 1.64 0 0 0 1.64-1.64v-4.46h3.14a1.64 1.64 0 0 0 1.64-1.64V7.74Zm-5.38 6.06h-2.88V9.12h2.88v4.68Z" />
    </svg>
  );
}

export function NvidiaIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="35.188 31.512 351.46 258.785" className={className} xmlns="http://www.w3.org/2000/svg" aria-label="NVIDIA">
      <path
        d="M384.195 282.109c0 3.771-2.769 6.302-6.047 6.302v-.023c-3.371.023-6.089-2.508-6.089-6.278 0-3.769 2.718-6.293 6.089-6.293 3.279-.001 6.047 2.523 6.047 6.292zm2.453 0c0-5.176-4.02-8.18-8.5-8.18-4.511 0-8.531 3.004-8.531 8.18 0 5.172 4.021 8.188 8.531 8.188 4.48 0 8.5-3.016 8.5-8.188m-9.91.692h.91l2.109 3.703h2.315l-2.336-3.859c1.207-.086 2.2-.66 2.2-2.285 0-2.02-1.393-2.668-3.75-2.668h-3.411v8.812h1.961l.002-3.703m0-1.492v-2.121h1.364c.742 0 1.753.06 1.753.965 0 .984-.523 1.156-1.398 1.156h-1.719M329.406 237.027l10.598 28.992H318.48l10.926-28.992zm-11.35-11.289l-24.423 61.88h17.245l3.863-10.935h28.903l3.656 10.935h18.722l-24.605-61.888-23.361.008zm-49.033 61.903h17.497v-61.922l-17.5-.004.003 61.926zm-121.467-61.926l-14.598 49.078-13.984-49.074-18.879-.004 19.972 61.926h25.207l20.133-61.926h-17.851zm70.725 13.484h7.521c10.909 0 17.966 4.898 17.966 17.609 0 12.713-7.057 17.612-17.966 17.612h-7.521v-35.221zm-17.35-13.484v61.926h28.365c15.113 0 20.049-2.512 25.385-8.147 3.769-3.957 6.207-12.642 6.207-22.134 0-8.707-2.063-16.469-5.66-21.305-6.48-8.648-15.816-10.34-29.75-10.34h-24.547zm-165.743-.086v62.012h17.645v-47.086l13.672.004c4.527 0 7.754 1.129 9.934 3.457 2.765 2.945 3.894 7.699 3.894 16.396v27.229h17.098v-34.262c0-24.453-15.586-27.75-30.836-27.75H35.188zm137.583.086l.007 61.926h17.489v-61.926h-17.496z"
        fill="currentColor"
      />
      <path
        d="M82.211 102.414s22.504-33.203 67.437-36.638V53.73c-49.769 3.997-92.867 46.149-92.867 46.149s24.41 70.564 92.867 77.026v-12.804c-50.237-6.32-67.437-61.687-67.437-61.687zm67.437 36.223v11.727c-37.968-6.77-48.507-46.237-48.507-46.237s18.23-20.195 48.507-23.47v12.867c-.023 0-.039-.007-.058-.007-15.891-1.907-28.305 12.938-28.305 12.938s6.958 24.99 28.363 32.182m0-107.125V53.73c1.461-.112 2.922-.207 4.391-.257 56.582-1.907 93.449 46.406 93.449 46.406s-42.343 51.488-86.457 51.488c-4.043 0-7.828-.375-11.383-1.005v13.739a75.04 75.04 0 0 0 9.481.612c41.051 0 70.738-20.965 99.484-45.778 4.766 3.817 24.278 13.103 28.289 17.167-27.332 22.884-91.031 41.33-127.144 41.33-3.481 0-6.824-.211-10.11-.528v19.306H305.68V31.512H149.648zm0 49.144V65.777c1.446-.101 2.903-.179 4.391-.226 40.688-1.278 67.382 34.965 67.382 34.965s-28.832 40.042-59.746 40.042c-4.449 0-8.438-.715-12.028-1.922V93.523c15.84 1.914 19.028 8.911 28.551 24.786l21.181-17.859s-15.461-20.277-41.524-20.277c-2.834-.001-5.545.198-8.207.483"
        fill="#77b900"
      />
    </svg>
  );
}

export function SubAgentIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-label="Sub-Agent">
      <path d="M12 8V4H8" />
      <rect width="16" height="12" x="4" y="8" rx="2" fill="currentColor" fillOpacity="0.15" />
      <path d="M2 14h2" />
      <path d="M20 14h2" />
      <path d="M15 13v2" />
      <path d="M9 13v2" />
    </svg>
  );
}

export function DeepSeekIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-label="DeepSeek">
      <path d="M12 2a10 10 0 0 0-10 10c0 4.14 2.52 7.69 6.14 9.19.16-.72.37-1.57.65-2.52-2.56-.63-3.61-2.48-3.61-2.48-.38-.97-.93-1.23-.93-1.23-.84-.57.06-.56.06-.56.93.07 1.42.95 1.42.95.82 1.41 2.16 1 2.68.77.08-.6.33-1 .59-1.23-2.31-.26-4.74-1.16-4.74-5.15 0-1.14.41-2.07 1.08-2.8-.11-.26-.47-1.32.1-2.76 0 0 .88-.28 2.88 1.07a10.05 10.05 0 0 1 5.24 0c2-1.35 2.88-1.07 2.88-1.07.57 1.44.21 2.5.1 2.76.67.73 1.08 1.66 1.08 2.8 0 4-2.44 4.88-4.76 5.14.34.29.64.87.64 1.75 0 1.26-.01 2.28-.01 2.59 0 .25.17.55.65.45A10 10 0 0 0 22 12A10 10 0 0 0 12 2Z" />
    </svg>
  );
}

export function ProviderLogo({ id, size = 'md', className }: { id: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const norm = (id.includes('/') ? id.split('/')[0] : id).toLowerCase();
  const isSm = size === 'sm';
  const isLg = size === 'lg';

  const iconClass = isSm ? 'size-3.5' : isLg ? 'size-6' : 'size-5';
  const boxClass = isSm ? 'size-7 rounded-lg' : isLg ? 'size-12 rounded-2xl' : 'size-10 rounded-xl';

  let iconNode = null;
  let bgStyles = 'bg-slate-800/80 text-slate-300 border border-slate-700/60 shadow-inner';

  if (norm.includes('openai')) {
    iconNode = <OpenAiIcon className={cn(iconClass, 'text-emerald-400')} />;
    bgStyles = 'bg-gradient-to-br from-emerald-950/80 via-emerald-900/30 to-ink-950 border border-emerald-500/30 shadow-[0_0_12px_rgba(16,163,127,0.18)]';
  } else if (norm.includes('anthropic') || norm.includes('claude')) {
    iconNode = <ClaudeSparkIcon className={cn(iconClass, 'text-[#D97706]')} />;
    bgStyles = 'bg-gradient-to-br from-amber-950/80 via-orange-950/30 to-ink-950 border border-amber-500/30 shadow-[0_0_12px_rgba(217,119,6,0.18)]';
  } else if (norm.includes('gemini') || norm.includes('google')) {
    iconNode = <GeminiIcon className={iconClass} />;
    bgStyles = 'bg-gradient-to-br from-indigo-950/80 via-blue-950/30 to-ink-950 border border-indigo-500/30 shadow-[0_0_12px_rgba(79,70,229,0.22)]';
  } else if (norm.includes('openrouter')) {
    iconNode = <OpenRouterIcon className={cn(iconClass, 'text-purple-400')} />;
    bgStyles = 'bg-gradient-to-br from-purple-950/80 via-violet-950/30 to-ink-950 border border-purple-500/30 shadow-[0_0_12px_rgba(168,85,247,0.18)]';
  } else if (norm.includes('nvidia')) {
    iconNode = <NvidiaIcon className={cn(iconClass, 'text-[#76B900]')} />;
    bgStyles = 'bg-gradient-to-br from-lime-950/80 via-emerald-950/30 to-ink-950 border border-lime-500/30 shadow-[0_0_12px_rgba(118,185,0,0.2)]';
  } else if (norm.startsWith('agent') || norm.includes('subagent') || norm.includes('bot')) {
    iconNode = <SubAgentIcon className={cn(iconClass, 'text-cyan-400')} />;
    bgStyles = 'bg-gradient-to-br from-cyan-950/80 via-blue-950/30 to-ink-950 border border-cyan-500/30 shadow-[0_0_12px_rgba(34,211,238,0.2)]';
  } else if (norm.includes('deepseek')) {
    iconNode = <DeepSeekIcon className={cn(iconClass, 'text-blue-400')} />;
    bgStyles = 'bg-gradient-to-br from-blue-950/80 via-sky-950/30 to-ink-950 border border-blue-500/30 shadow-[0_0_12px_rgba(59,130,246,0.2)]';
  } else if (norm.includes('9router')) {
    iconNode = <Route className={cn(iconClass, 'text-violet-400')} />;
    bgStyles = 'bg-gradient-to-br from-violet-950/80 via-purple-950/30 to-ink-950 border border-violet-500/30 shadow-[0_0_12px_rgba(139,92,246,0.2)]';
  } else if (norm.includes('groq')) {
    iconNode = <Zap className={cn(iconClass, 'text-orange-400')} />;
    bgStyles = 'bg-gradient-to-br from-orange-950/80 via-amber-950/30 to-ink-950 border border-orange-500/30 shadow-[0_0_12px_rgba(249,115,22,0.2)]';
  } else if (norm.includes('custom')) {
    iconNode = <Globe className={cn(iconClass, 'text-teal-400')} />;
    bgStyles = 'bg-gradient-to-br from-teal-950/80 via-cyan-950/30 to-ink-950 border border-teal-500/30 shadow-[0_0_12px_rgba(20,184,166,0.2)]';
  } else {
    iconNode = <Sparkles className={cn(iconClass, 'text-slate-400')} />;
  }

  return (
    <div className={cn('flex shrink-0 items-center justify-center transition-all duration-200 hover:scale-105', boxClass, bgStyles, className)}>
      {iconNode}
    </div>
  );
}

// ------------------------------------------------------------------ Nhà cung cấp

export type TabId = 'overview' | 'connect' | 'ninerouter' | 'apikeys' | 'company' | 'subagents' | 'providers' | 'models' | 'playground' | 'routing' | 'activity';
