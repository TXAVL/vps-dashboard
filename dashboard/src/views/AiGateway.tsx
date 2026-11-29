// ZenPanel - AI Gateway: nhà cung cấp, kho model, playground, định tuyến & fallback, sub-agents, multi-account rotation
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  Activity,
  FileCode,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bot,
  Boxes,
  BrainCircuit,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code,
  Copy,
  Download,
  Globe,
  KeyRound,
  Layers,
  LayoutGrid,
  ListOrdered,
  MessageSquare,
  Network,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Route,
  Save,
  Search,
  Send,
  Sparkles,
  Star,
  Table2,
  Terminal,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useFeedback } from '../components/feedback';
import { Badge, Button, Card, CopyButton, EmptyState, ErrorBox, Field, IconButton, Modal, Notice, PageHeader, Select, Spinner, Tabs, Toggle, cn, td, th, tr } from '../components/ui';
import { del, get, getToken, post, put } from '../lib/api';
import { formatRelative, txaformat } from '../lib/format';
import { useApi } from '../lib/hooks';
import { useNow, usePanel, usePublicHost } from '../lib/panel';
import type { AiAccountKey, AiProvider } from '../lib/types';
import { ConnectTab, type Combo } from './AiConnectTab';
import { RichText } from '../components/rich/RichText';

interface AiModel {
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

interface GatewaySettings {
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

interface GatewayLog {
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


const ctx = (n: number | null) => (n ? (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1000)}K`) : '—');
const price = (n: number) => (n === 0 ? 'Miễn phí' : `$${n < 0.01 ? n.toFixed(4) : n.toFixed(2)}`);

// --- Biểu tượng Vector SVG chính thức cho các nhà cung cấp AI & Sub-Agents ---

function OpenAiIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-label="OpenAI">
      <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.5045 4.5045 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.6669zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" />
    </svg>
  );
}

function ClaudeSparkIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="#D97757" role="img" className={className} xmlns="http://www.w3.org/2000/svg" aria-label="Claude">
      <title>Claude</title>
      <path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z" />
    </svg>
  );
}

function GeminiIcon({ className = 'size-5' }: { className?: string }) {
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

function OpenRouterIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-label="OpenRouter">
      <path d="M18.82 7.74a1.64 1.64 0 0 0-1.63-1.64h-3.14V3.64A1.64 1.64 0 0 0 12.41 2h-.82a1.64 1.64 0 0 0-1.64 1.64v2.46H6.81a1.64 1.64 0 0 0-1.64 1.64v5.46a1.64 1.64 0 0 0 1.64 1.64h3.14v4.46a1.64 1.64 0 0 0 1.64 1.64h.82a1.64 1.64 0 0 0 1.64-1.64v-4.46h3.14a1.64 1.64 0 0 0 1.64-1.64V7.74Zm-5.38 6.06h-2.88V9.12h2.88v4.68Z" />
    </svg>
  );
}

function NvidiaIcon({ className = 'size-5' }: { className?: string }) {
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

function SubAgentIcon({ className = 'size-5' }: { className?: string }) {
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

function DeepSeekIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-label="DeepSeek">
      <path d="M12 2a10 10 0 0 0-10 10c0 4.14 2.52 7.69 6.14 9.19.16-.72.37-1.57.65-2.52-2.56-.63-3.61-2.48-3.61-2.48-.38-.97-.93-1.23-.93-1.23-.84-.57.06-.56.06-.56.93.07 1.42.95 1.42.95.82 1.41 2.16 1 2.68.77.08-.6.33-1 .59-1.23-2.31-.26-4.74-1.16-4.74-5.15 0-1.14.41-2.07 1.08-2.8-.11-.26-.47-1.32.1-2.76 0 0 .88-.28 2.88 1.07a10.05 10.05 0 0 1 5.24 0c2-1.35 2.88-1.07 2.88-1.07.57 1.44.21 2.5.1 2.76.67.73 1.08 1.66 1.08 2.8 0 4-2.44 4.88-4.76 5.14.34.29.64.87.64 1.75 0 1.26-.01 2.28-.01 2.59 0 .25.17.55.65.45A10 10 0 0 0 22 12A10 10 0 0 0 12 2Z" />
    </svg>
  );
}

function ProviderLogo({ id, size = 'md', className }: { id: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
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

function ProviderCard({ p, onChanged }: { p: AiProvider; onChanged: (list: AiProvider[]) => void }) {
  const [draft, setDraft] = useState('');
  const [baseUrlDraft, setBaseUrlDraft] = useState(p.baseUrl);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showAccounts, setShowAccounts] = useState(false);
  const [addingAcc, setAddingAcc] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newName, setNewName] = useState('');
  const models = useApi<AiModel[]>(p.configured ? `/api/ai/providers/${p.id}/models` : null);
  const [query, setQuery] = useState('');
  const { confirm, run, toast } = useFeedback();

  useEffect(() => {
    setBaseUrlDraft(p.baseUrl);
  }, [p.baseUrl]);

  const accounts = p.accounts ?? [];
  const hasMultipleAccounts = accounts.length > 1;

  const testConnection = async () => {
    setTesting(true);
    try {
      const res = await post<{ ok: boolean; message: string }>(`/api/ai/providers/${p.id}/test`);
      toast(res.ok ? `${p.label}: Kết nối thành công!` : `${p.label}: ${res.message}`, res.ok ? 'success' : 'error');
      const updated = await get<AiProvider[]>('/api/ai/providers');
      if (updated) onChanged(updated);
    } catch (err) {
      toast(`${p.label}: ${(err as Error).message}`, 'error');
    } finally {
      setTesting(false);
    }
  };

  const hasError = p.configured && (p.lastTest?.ok === false || accounts.some((a) => a.status === 'error'));
  const isOk = p.configured && !hasError && p.lastTest?.ok;

  const save = async () => {
    setBusy(true);
    const list = await run(() => put<AiProvider[]>(`/api/ai/providers/${p.id}`, { key: draft.trim(), ...(p.supportsCustomUrl && baseUrlDraft.trim() ? { baseUrl: baseUrlDraft.trim() } : {}) }));
    setBusy(false);
    if (!list) return;
    setDraft('');
    onChanged(list);
    const saved = list.find((x) => x.id === p.id);
    toast(saved?.lastTest?.ok ? `${p.label}: đã kết nối, đang tải danh sách model...` : `${p.label}: ${saved?.lastTest?.message ?? 'đã lưu'}`, saved?.lastTest?.ok ? 'success' : 'error');
  };

  const saveBaseUrl = async () => {
    setBusy(true);
    const list = await run(() => put<AiProvider[]>(`/api/ai/providers/${p.id}/base-url`, { baseUrl: baseUrlDraft.trim() || null }), `Đã cập nhật Endpoint cho ${p.label}`);
    setBusy(false);
    if (list) onChanged(list);
  };

  const addAccount = async () => {
    if (!newKey.trim()) return;
    setBusy(true);
    const list = await run(() => post<AiProvider[]>(`/api/ai/providers/${p.id}/accounts`, { key: newKey.trim(), name: newName.trim() || undefined }), 'Đã thêm tài khoản mới vào pool');
    setBusy(false);
    if (list) {
      setNewKey('');
      setNewName('');
      setAddingAcc(false);
      onChanged(list);
    }
  };

  const removeAccount = async (acc: AiAccountKey) => {
    if (!(await confirm({ title: `Xóa ${acc.name}`, message: `Xóa tài khoản (${acc.masked}) khỏi pool xoay vòng của ${p.label}?`, danger: true, confirmLabel: 'Xóa tài khoản' }))) return;
    const list = await run(() => del<AiProvider[]>(`/api/ai/providers/${p.id}/accounts/${acc.id}`), 'Đã xóa tài khoản');
    if (list) onChanged(list);
  };

  const resetAccount = async (acc: AiAccountKey) => {
    const list = await run(() => put<AiProvider[]>(`/api/ai/providers/${p.id}/accounts/${acc.id}/reset`), 'Đã kích hoạt lại tài khoản');
    if (list) onChanged(list);
  };

  const setDefault = async (model: string) => {
    const list = await run(() => put<AiProvider[]>(`/api/ai/providers/${p.id}/default-model`, { model }), model ? `Model mặc định của ${p.label}: ${model}` : 'Đã bỏ model mặc định');
    if (list) onChanged(list);
  };

  const remove = async () => {
    if (!(await confirm({ title: `Ngắt kết nối ${p.label}`, message: 'Xoá tất cả API key của nhà cung cấp này khỏi ZenPanel. Các app AI đang dùng key này cần "Cấu hình lại".', danger: true, confirmLabel: 'Ngắt kết nối' }))) return;
    const list = await run(() => del<AiProvider[]>(`/api/ai/providers/${p.id}`), 'Đã ngắt kết nối nhà cung cấp');
    if (list) onChanged(list);
  };

  const filtered = (models.data ?? []).filter((m) => !query || m.id.toLowerCase().includes(query.toLowerCase()) || m.name.toLowerCase().includes(query.toLowerCase()));

  return (
    <div
      className={cn(
        'glass flex flex-col gap-4 p-5 transition-all duration-200',
        isOk && 'border-zen-green/40 bg-emerald-950/10',
        hasError && 'border-red-500/50 bg-red-950/20 shadow-xl shadow-red-950/25',
      )}
    >
      <div className="flex items-start gap-3">
        <ProviderLogo id={p.id} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-white">{p.label}</h3>
            <div className="flex items-center gap-1.5">
              {hasMultipleAccounts && (
                <Badge tone="blue" className="flex items-center gap-1">
                  <RotateCw className="size-3 animate-spin text-purple-300" style={{ animationDuration: '4s' }} />
                  Xoay vòng {p.activeAccounts ?? accounts.length}/{accounts.length} acc
                </Badge>
              )}
              {p.configured ? (
                <Badge tone={hasError ? 'red' : p.lastTest?.ok ? 'green' : 'amber'}>
                  {hasError ? 'Lỗi kết nối / Hết hạn' : p.lastTest?.ok ? 'Đã kết nối' : 'Chưa kiểm tra'}
                </Badge>
              ) : (
                <Badge>Chưa kết nối</Badge>
              )}
            </div>
          </div>
          <div className="mono truncate text-xs text-slate-500">{p.baseUrl}</div>
        </div>
      </div>

      {p.supportsCustomUrl && (
        <div className="flex items-center gap-2">
          <input
            className="input mono h-8 flex-1 text-xs"
            value={baseUrlDraft}
            onChange={(e) => setBaseUrlDraft(e.target.value)}
            placeholder={p.defaultBaseUrl ?? 'http://127.0.0.1:20128/v1'}
          />
          {p.configured && baseUrlDraft.trim() !== p.baseUrl && (
            <Button size="xs" variant="soft" loading={busy} onClick={() => void saveBaseUrl()}>
              Lưu URL
            </Button>
          )}
        </div>
      )}

      {/* Cảnh báo lỗi chi tiết */}
      {hasError && (
        <div className="rounded-2xl border border-red-500/40 bg-red-950/40 p-3 text-xs text-red-200 flex items-start gap-2.5 shadow-inner">
          <AlertTriangle className="size-4 shrink-0 text-red-400 mt-0.5" />
          <div className="space-y-1 min-w-0 flex-1">
            <div className="font-bold text-red-300">Nhà cung cấp đang gặp sự cố:</div>
            <div className="text-[11px] leading-relaxed break-words text-red-200/90">
              {p.lastTest?.message || accounts.find((a) => a.errorMsg)?.errorMsg || 'Không thể kết nối đến API hoặc hết hạn'}
            </div>
            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void testConnection()}
                disabled={testing}
                className="text-[11px] font-semibold text-red-300 hover:text-white underline cursor-pointer flex items-center gap-1"
              >
                <RefreshCw className={cn('size-3', testing && 'animate-spin')} />
                {testing ? 'Đang kiểm tra...' : 'Kiểm tra lại kết nối ngay'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hiển thị Pool tài khoản / API keys */}
      {p.configured && (
        <div className="space-y-2 rounded-2xl border border-slate-700/60 bg-ink-950/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="size-4 text-purple-400" />
              <span className="text-xs font-semibold text-slate-200">
                Tài khoản & Key Pool ({accounts.length})
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Button
                size="xs"
                variant="ghost"
                icon={Plus}
                onClick={() => setAddingAcc((v) => !v)}
              >
                Thêm key
              </Button>
              {accounts.length > 0 && (
                <IconButton
                  icon={showAccounts ? ChevronUp : ChevronDown}
                  title={showAccounts ? 'Thu gọn' : 'Xem danh sách tài khoản'}
                  onClick={() => setShowAccounts((v) => !v)}
                />
              )}
            </div>
          </div>

          {/* Form thêm tài khoản mới */}
          {addingAcc && (
            <div className="space-y-2 rounded-xl border border-purple-500/30 bg-purple-950/20 p-2.5 animate-fadeIn">
              <div className="text-[11px] font-semibold text-purple-300">Thêm tài khoản vào vòng xoay:</div>
              <input
                className="input h-8 py-0 text-xs"
                placeholder="Tên tài khoản (vd: Account Gemini VIP 2)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <input
                className="input mono h-8 py-0 text-xs"
                type="password"
                placeholder="Dán API Key..."
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
              />
              <div className="flex justify-end gap-1.5">
                <Button size="xs" variant="ghost" onClick={() => setAddingAcc(false)}>
                  Hủy
                </Button>
                <Button size="xs" variant="primary" icon={Save} loading={busy} disabled={!newKey.trim()} onClick={() => void addAccount()}>
                  Lưu vào pool
                </Button>
              </div>
            </div>
          )}

          {/* Danh sách accounts chi tiết */}
          {showAccounts ? (
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {accounts.map((acc, idx) => (
                <div key={acc.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-700/40 bg-ink-900/60 px-2.5 py-1.5 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-200">{acc.name || `Account #${idx + 1}`}</span>
                      {acc.status === 'active' && <Badge tone="green">Hoạt động</Badge>}
                      {acc.status === 'rate_limited' && (
                        <Badge tone="amber" className="flex items-center gap-1">
                          <Clock className="size-3" />
                          429 Tạm dừng
                        </Badge>
                      )}
                      {acc.status === 'error' && (
                        <Badge tone="red" className="flex items-center gap-1">
                          <AlertTriangle className="size-3" />
                          Lỗi
                        </Badge>
                      )}
                    </div>
                    <div className="mono text-[11px] text-slate-400">{acc.masked}</div>
                    {acc.errorMsg && (
                      <div className="mt-1 rounded-lg border border-red-500/30 bg-red-950/40 px-2 py-1 text-[11px] font-medium text-red-200 break-words">
                        ⚠️ {acc.errorMsg}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {(acc.status === 'rate_limited' || acc.status === 'error') && (
                      <IconButton icon={RotateCw} title="Kích hoạt lại / Reset trạng thái" onClick={() => void resetAccount(acc)} />
                    )}
                    <IconButton
                      icon={Trash2}
                      title="Xóa tài khoản này khỏi pool"
                      className="hover:text-zen-red"
                      onClick={() => void removeAccount(acc)}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-1 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <span className="mono truncate text-slate-300">{p.masked}</span>
                {hasMultipleAccounts && (
                  <span className="text-[11px] text-purple-300">
                    (+{accounts.length - 1} acc khác đang tự xoay vòng)
                  </span>
                )}
              </div>
              {hasError && (
                <div className="text-[11px] font-semibold text-red-300 flex items-center gap-1">
                  <AlertTriangle className="size-3 shrink-0 text-red-400" />
                  <span>Phát hiện tài khoản gặp lỗi. Bấm "Xem danh sách" để kiểm tra.</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Nhập key thay thế hoặc dán nhiều key cùng lúc */}
      <div className="space-y-1.5">
        <div className="flex gap-2">
          <input
            className="input mono"
            type="password"
            autoComplete="off"
            placeholder={p.configured ? 'Dán key mới hoặc nhiều key (mỗi dòng 1 key)...' : p.keyHint}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button variant="primary" icon={Save} loading={busy} disabled={!draft.trim()} onClick={() => void save()}>
            {p.configured ? 'Cập nhật' : 'Kết nối'}
          </Button>
        </div>
        <p className="text-[11px] text-slate-500">
          Mẹo: Có thể dán nhiều key (mỗi dòng 1 key) để tự động nạp thành nhiều tài khoản xoay vòng Round-Robin.
        </p>
      </div>

      {p.configured && (
        <div className="space-y-2 rounded-xl border border-slate-700/50 bg-ink-950/40 p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold uppercase tracking-wide text-slate-400">Model mặc định</span>
            <span className="flex items-center gap-1 text-slate-500">
              {models.data ? `${models.data.length} model` : ''}
              <IconButton icon={RefreshCw} title="Tải lại danh sách model" onClick={() => void get<AiModel[]>(`/api/ai/providers/${p.id}/models?refresh=1`).then(models.setData, () => undefined)} />
            </span>
          </div>
          {models.error ? (
            <ErrorBox message={models.error} onRetry={models.reload} />
          ) : !models.data ? (
            <Spinner label="Đang tải danh sách model..." />
          ) : (
            <>
              {models.data.length > 15 && <input className="input h-8 py-0 text-xs" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Lọc model..." />}
              <Select value={p.defaultModel ?? ''} onChange={(e) => void setDefault(e.target.value)}>
                <option value="">— Chọn model mặc định —</option>
                {p.defaultModel && !filtered.some((m) => m.id === p.defaultModel) && <option value={p.defaultModel}>{p.defaultModel}</option>}
                {filtered.slice(0, 400).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name !== m.id ? `${m.name} (${m.id})` : m.id}
                  </option>
                ))}
              </Select>
              {p.defaultModel && (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  Gọi tắt:
                  <code className="mono text-emerald-300">{p.id}</code>
                  hoặc
                  <code className="mono truncate text-emerald-300">
                    {p.id}/{p.defaultModel}
                  </code>
                </div>
              )}
            </>
          )}
        </div>
      )}
      <div className="mt-auto flex items-center justify-between text-xs pt-1">
        <a href={p.keyUrl} target="_blank" rel="noreferrer" className="font-semibold text-blue-300 hover:underline">
          Lấy API key {p.label} →
        </a>
        <div className="flex items-center gap-2">
          {p.configured && (
            <Button
              size="xs"
              variant="ghost"
              icon={RefreshCw}
              loading={testing}
              onClick={() => void testConnection()}
              className="text-slate-400 hover:text-white"
            >
              Kiểm tra
            </Button>
          )}
          {p.configured && (
            <button type="button" className="text-red-400/80 hover:text-red-300 hover:underline" onClick={() => void remove()}>
              Ngắt kết nối
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface OpenRouterStatus {
  configured: boolean;
  credits: { totalCredits: number; totalUsage: number; remaining: number } | null;
  keyInfo: { label: string; isFreeTier: boolean; limit: number | null; limitRemaining: number | null; usage: number; usageDaily: number; usageMonthly: number } | null;
  freeModelsCount: number;
}

function ProvidersTab({
  providers,
  setProviders,
  gateway,
  onGoOverview,
}: {
  providers: AiProvider[];
  setProviders: (l: AiProvider[]) => void;
  gateway: GatewaySettings;
  onGoOverview: () => void;
}) {
  const orConfigured = providers.some((p) => p.id === 'openrouter' && p.configured);
  const orStatus = useApi<OpenRouterStatus>(orConfigured ? '/api/ai/openrouter/status' : null);

  return (
    <div className="space-y-4">
      {/* Banner trợ giúp tìm Gateway Key của ZenPanel */}
      <div className="rounded-2xl border border-indigo-500/40 bg-gradient-to-r from-indigo-950/60 via-slate-900 to-slate-900 p-4 flex flex-wrap items-center justify-between gap-3 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600/30 text-xl ring-1 ring-indigo-400/30">
            🔑
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="font-bold text-white text-sm">Bạn đang tìm Gateway Key của ZenPanel?</h4>
              <Badge tone="blue">API Key cho n8n & App ngoài</Badge>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Để kết nối n8n, Flowise, Cursor, Claude Code... với ZenPanel, hãy sao chép <b>Gateway Key</b> bên phải hoặc xem chi tiết cấu hình tại tab Tổng quan.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <CopyButton value={gateway.apiKey} label="Sao chép Gateway Key" className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-3 py-1.5 rounded-lg shadow-md" />
          <Button size="xs" variant="secondary" onClick={onGoOverview}>
            Xem Endpoint & Cấu hình →
          </Button>
        </div>
      </div>

      {/* Trạng thái OpenRouter Credits & Free Models */}
      {orConfigured && orStatus.data && (
        <div className="rounded-2xl border border-purple-500/30 bg-purple-950/15 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <ProviderLogo id="openrouter" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-white">OpenRouter Quota & Credits</span>
                {orStatus.data.keyInfo?.isFreeTier && <Badge tone="amber">Free Tier</Badge>}
                <Badge tone="green">{orStatus.data.freeModelsCount} model :free</Badge>
              </div>
              <div className="mono mt-0.5 text-xs text-slate-400">
                {orStatus.data.credits
                  ? `Số dư còn: $${orStatus.data.credits.remaining.toFixed(4)} (đã dùng $${orStatus.data.credits.totalUsage.toFixed(4)} / $${orStatus.data.credits.totalCredits.toFixed(2)})`
                  : orStatus.data.keyInfo
                    ? `Đã dùng hôm nay: $${orStatus.data.keyInfo.usageDaily.toFixed(4)} · tháng: $${orStatus.data.keyInfo.usageMonthly.toFixed(4)}${orStatus.data.keyInfo.limitRemaining !== null ? ` · còn $${orStatus.data.keyInfo.limitRemaining.toFixed(4)}` : ''}`
                    : 'Đang kết nối OpenRouter API'}
              </div>
            </div>
          </div>
          <Button size="xs" variant="ghost" icon={RefreshCw} onClick={() => void orStatus.reload()}>
            Làm mới
          </Button>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {providers.map((p) => (
          <ProviderCard key={p.id} p={p} onChanged={setProviders} />
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Kho model

function ModelsTab({ onTry, gateway, saveGateway }: { onTry: (model: string) => void; gateway: GatewaySettings; saveGateway: (patch: Partial<GatewaySettings>, msg: string) => Promise<void> }) {
  const models = useApi<AiModel[]>('/api/ai/models');
  const [query, setQuery] = useState('');
  const [provider, setProvider] = useState('all');
  const [sort, setSort] = useState<'name' | 'context' | 'price'>('name');
  const [freeOnly, setFreeOnly] = useState(false);
  const [longCtxOnly, setLongCtxOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  const providers = useMemo(() => [...new Set((models.data ?? []).map((m) => m.provider))], [models.data]);
  const isModelFree = (m: AiModel) => Boolean((m.pricing && m.pricing.prompt === 0 && m.pricing.completion === 0) || m.id.endsWith(':free'));
  const list = useMemo(() => {
    const q = query.toLowerCase();
    return (models.data ?? [])
      .filter((m) => (provider === 'all' || m.provider === provider) && (!q || m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q) || (m.description ?? '').toLowerCase().includes(q)))
      .filter((m) => !freeOnly || isModelFree(m))
      .filter((m) => !longCtxOnly || (m.contextLength ?? 0) >= 128_000)
      .sort((a, b) =>
        sort === 'context' ? (b.contextLength ?? 0) - (a.contextLength ?? 0) : sort === 'price' ? (a.pricing?.prompt ?? 1e9) - (b.pricing?.prompt ?? 1e9) : a.id.localeCompare(b.id),
      );
  }, [models.data, query, provider, sort, freeOnly, longCtxOnly]);

  if (models.error) return <ErrorBox message={models.error} onRetry={models.reload} />;
  if (!models.data) return <Spinner label="Đang tải model từ các nhà cung cấp..." />;
  if (!models.data.length) return <EmptyState icon={Boxes} title="Chưa có model" description="Kết nối ít nhất 1 nhà cung cấp ở tab Nhà cung cấp." />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
          <input className="input h-10 py-0 pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Tìm trong ${models.data.length} model (OpenRouter, Gemini, GPT, Claude...)`} />
        </div>
        <Select className="h-10 w-40 py-0" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="name">Sắp xếp: tên</option>
          <option value="context">Context dài nhất</option>
          <option value="price">Giá rẻ nhất</option>
        </Select>
        <label className="flex items-center gap-2 rounded-xl border border-slate-800 bg-ink-950/60 px-3 py-2 text-xs font-semibold text-slate-300 cursor-pointer">
          <Toggle checked={freeOnly} onChange={setFreeOnly} /> :free
        </label>
        <label className="flex items-center gap-2 rounded-xl border border-slate-800 bg-ink-950/60 px-3 py-2 text-xs font-semibold text-slate-300 cursor-pointer">
          <Toggle checked={longCtxOnly} onChange={setLongCtxOnly} /> ≥128K
        </label>
        <div className="flex rounded-xl border border-slate-800 bg-ink-950/80 p-1">
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={cn('flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition', viewMode === 'cards' ? 'bg-purple-600 text-white shadow' : 'text-slate-400 hover:text-white')}
          >
            <LayoutGrid className="size-3.5" /> Thẻ
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={cn('flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition', viewMode === 'table' ? 'bg-purple-600 text-white shadow' : 'text-slate-400 hover:text-white')}
          >
            <Table2 className="size-3.5" /> Bảng
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {['all', ...providers].map((p) => (
          <button
            key={p}
            onClick={() => setProvider(p)}
            className={cn('flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition', provider === p ? 'border-zen-blue/60 bg-zen-blue/15 text-white' : 'border-slate-700/50 text-slate-400 hover:text-white')}
          >
            {p !== 'all' && <ProviderLogo id={p} size="sm" />}
            {p === 'all' ? `Tất cả (${models.data!.length})` : `${p} (${models.data!.filter((m) => m.provider === p).length})`}
          </button>
        ))}
      </div>

      {viewMode === 'cards' ? (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {list.slice(0, 120).map((m) => {
              const free = isModelFree(m);
              return (
                <div key={m.id} className="glass flex flex-col justify-between gap-3 border-slate-800/80 bg-ink-950/50 p-4 transition hover:border-purple-500/40">
                  <div className="space-y-2">
                    <div className="flex items-start gap-3">
                      <ProviderLogo id={m.provider} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-bold text-slate-100">{m.name}</span>
                          {free && <Badge tone="green">Free</Badge>}
                          {gateway.tier1Model === m.id && <Badge tone="blue">Tier 1</Badge>}
                          {gateway.tier2Model === m.id && <Badge tone="amber">Tier 2</Badge>}
                          {gateway.tier3Model === m.id && <Badge tone="green">Tier 3</Badge>}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <code className="mono truncate text-xs text-slate-400">{m.id}</code>
                          <CopyButton value={m.id} />
                        </div>
                      </div>
                    </div>
                    {m.description && <p className="line-clamp-2 text-xs leading-relaxed text-slate-400">{m.description}</p>}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2 text-slate-400 mono">
                      <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-slate-200">{ctx(m.contextLength)} ctx</span>
                      {m.pricing ? (
                        <span>In {price(m.pricing.prompt)} · Out {price(m.pricing.completion)} /1M</span>
                      ) : (
                        <span>Theo gói provider</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void saveGateway({ tier1Model: m.id, defaultModel: m.id }, `Tier 1 & Mặc định: ${m.id}`)}
                        className={cn('rounded-lg border px-2 py-0.5 font-semibold transition', gateway.tier1Model === m.id ? 'border-indigo-400 bg-indigo-500/20 text-indigo-200' : 'border-slate-700 text-slate-300 hover:border-indigo-500 hover:text-white')}
                      >
                        Tier 1
                      </button>
                      <button
                        type="button"
                        onClick={() => void saveGateway({ tier2Model: m.id }, `Tier 2: ${m.id}`)}
                        className={cn('rounded-lg border px-2 py-0.5 font-semibold transition', gateway.tier2Model === m.id ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-slate-700 text-slate-300 hover:border-amber-500 hover:text-white')}
                      >
                        Tier 2
                      </button>
                      <button
                        type="button"
                        onClick={() => void saveGateway({ tier3Model: m.id }, `Tier 3 (Free): ${m.id}`)}
                        className={cn('rounded-lg border px-2 py-0.5 font-semibold transition', gateway.tier3Model === m.id ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200' : 'border-slate-700 text-slate-300 hover:border-emerald-500 hover:text-white')}
                      >
                        Tier 3
                      </button>
                      <Button size="xs" variant="soft" onClick={() => onTry(m.id)}>
                        Thử
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {list.length > 120 && <p className="text-center text-xs text-slate-500">Hiển thị 120/{list.length} model, hãy tìm kiếm hoặc chọn nhà cung cấp để lọc.</p>}
        </>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-700/50">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr>
                <th className={th}>Model</th>
                <th className={cn(th, 'text-right')}>Context</th>
                <th className={cn(th, 'text-right')}>Input / 1M</th>
                <th className={cn(th, 'text-right')}>Output / 1M</th>
                <th className={cn(th, 'text-right')}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, 300).map((m) => (
                <tr key={m.id} className={tr}>
                  <td className={cn(td, 'max-w-[420px]')}>
                    <div className="flex items-center gap-2">
                      <ProviderLogo id={m.provider} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 truncate font-semibold text-slate-100">
                          {m.name}
                          {isModelFree(m) && <Badge tone="green">Free</Badge>}
                          {gateway.defaultModel === m.id && <Badge tone="blue">Mặc định</Badge>}
                          {gateway.tier3Model === m.id && <Badge tone="green">Tier 3</Badge>}
                          {gateway.fallbacks.includes(m.id) && <Badge tone="amber">Dự phòng</Badge>}
                        </div>
                        <div className="mono truncate text-xs text-slate-500">{m.id}</div>
                      </div>
                    </div>
                  </td>
                  <td className={cn(td, 'mono text-right text-slate-300')}>{ctx(m.contextLength)}</td>
                  <td className={cn(td, 'mono text-right text-slate-300')}>{m.pricing ? price(m.pricing.prompt) : '—'}</td>
                  <td className={cn(td, 'mono text-right text-slate-300')}>{m.pricing ? price(m.pricing.completion) : '—'}</td>
                  <td className={cn(td, 'whitespace-nowrap text-right')}>
                    <CopyButton value={m.id} />
                    <IconButton icon={Star} title="Đặt làm model mặc định của gateway" className={gateway.defaultModel === m.id ? 'text-zen-amber' : ''} onClick={() => void saveGateway({ defaultModel: m.id }, `Model mặc định: ${m.id}`)} />
                    <IconButton icon={Zap} title="Đặt làm Tier 3 (Free Safety Net)" className={gateway.tier3Model === m.id ? 'text-emerald-400' : ''} onClick={() => void saveGateway({ tier3Model: m.id }, `Tier 3 (Free): ${m.id}`)} />
                    <IconButton
                      icon={ListOrdered}
                      title="Thêm vào danh sách dự phòng"
                      disabled={gateway.fallbacks.includes(m.id) || gateway.fallbacks.length >= 5}
                      onClick={() => void saveGateway({ fallbacks: [...gateway.fallbacks, m.id] }, `Đã thêm ${m.id} vào dự phòng`)}
                    />
                    <IconButton icon={MessageSquare} title="Thử trong Playground" onClick={() => onTry(m.id)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.length > 300 && <p className="p-3 text-center text-xs text-slate-500">Hiển thị 300/{list.length} model, hãy tìm kiếm để lọc.</p>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Playground

interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  error?: string;
}

function PlaygroundTab({ initialModel, models }: { initialModel: string; models: AiModel[] }) {
  const subagents = useApi<SubAgent[]>('/api/ai/subagents');
  const [model, setModel] = useState(initialModel);
  const [system, setSystem] = useState('Bạn tên TXAZENPANEL BOT, được tạo bởi TXA STUDIO. Bạn là trợ lý hữu ích, trả lời bằng tiếng Việt.');
  const [temperature, setTemperature] = useState(0.7);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<{ ms: number; chars: number } | null>(null);
  const [rawView, setRawView] = useState<Set<number>>(new Set());
  const abort = useRef<AbortController | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setModel(initialModel);
    if (initialModel.startsWith('agent/')) {
      const slug = initialModel.replace(/^agent\//, '');
      const matched = subagents.data?.find((a) => a.id === slug);
      if (matched) {
        setSystem(matched.systemPrompt);
        if (matched.temperature !== undefined) setTemperature(matched.temperature);
      }
    }
  }, [initialModel, subagents.data]);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [messages]);

  const onSelectModel = (val: string) => {
    setModel(val);
    if (val.startsWith('agent/')) {
      const slug = val.replace(/^agent\//, '');
      const matched = subagents.data?.find((a) => a.id === slug);
      if (matched) {
        setSystem(matched.systemPrompt);
        if (matched.temperature !== undefined) setTemperature(matched.temperature);
      }
    }
  };

  const doSend = async (text: string) => {
    if (!text || streaming) return;
    // Lọc bỏ các tin nhắn lỗi cũ ở phía sau
    const cleaned = messages.filter((m) => !m.error && m.content.trim());
    const history: ChatMessage[] = [...cleaned, { role: 'user', content: text }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setInput('');
    setError(null);
    setStreaming(true);
    const started = performance.now();
    abort.current = new AbortController();
    try {
      const fixedIdentity = 'Bạn tên TXAZENPANEL BOT, được tạo bởi TXA STUDIO.';
      const effectiveSystem = system
        ? system.includes('TXAZENPANEL BOT')
          ? system
          : `${fixedIdentity}\n\n${system}`
        : fixedIdentity;

      const apiHistory = history.map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        signal: abort.current.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ model: model || 'auto', stream: true, temperature, messages: [{ role: 'system', content: effectiveSystem }, ...apiHistory] }),
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `Lỗi HTTP ${res.status}`);
      }
      // Đọc stream SSE chuẩn OpenAI: "data: {...choices[0].delta.content}"
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let answer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const data = line.replace(/^data:\s*/, '').trim();
          if (!data || data === '[DONE]' || !line.startsWith('data:')) continue;
          try {
            const delta = (JSON.parse(data) as { choices?: { delta?: { content?: string } }[] }).choices?.[0]?.delta?.content;
            if (delta) {
              answer += delta;
              setMessages([...history, { role: 'assistant', content: answer }]);
            }
          } catch {
            // dòng keep-alive
          }
        }
      }
      setStats({ ms: performance.now() - started, chars: answer.length });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const errorMsg = (err as Error).message;
        setMessages([...history, { role: 'assistant', content: '', error: errorMsg }]);
      } else {
        setMessages(history);
      }
    } finally {
      setStreaming(false);
    }
  };

  const send = (event: FormEvent) => {
    event.preventDefault();
    const text = input.trim();
    if (text) void doSend(text);
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="glass flex h-[65vh] min-h-[420px] flex-col">
        <div ref={box} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {messages.length === 0 ? (
            <EmptyState icon={MessageSquare} title="Chat thử với model" description="Mọi request đi qua đúng logic định tuyến và fallback của gateway." />
          ) : (
            messages.map((m, i) => (
              <div key={i} className={cn('flex gap-3', m.role === 'user' && 'flex-row-reverse')}>
                <div className={cn('flex size-8 shrink-0 items-center justify-center rounded-xl', m.role === 'user' ? 'bg-zen-blue/20 text-blue-300 font-semibold text-xs' : '')}>
                  {m.role === 'user' ? 'Bạn' : <ProviderLogo id={model} size="sm" />}
                </div>
                <div
                  className={cn(
                    'rounded-2xl px-4 py-2.5 text-sm',
                    m.role === 'user' ? 'max-w-[85%] whitespace-pre-wrap break-words' : 'min-w-0 max-w-[92%] flex-1',
                    m.role === 'user'
                      ? 'bg-zen-blue/15 text-slate-100 shadow-sm'
                      : m.error
                        ? 'border border-rose-500/40 bg-rose-950/40 text-rose-200 shadow-sm'
                        : 'bg-ink-950/70 text-slate-200 shadow-sm',
                  )}
                >
                  {m.error ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold text-rose-300 text-xs tracking-wide">
                        <AlertTriangle className="size-4 shrink-0 text-rose-400" />
                        <span>Sự cố phản hồi từ AI</span>
                      </div>
                      <div className="text-xs text-rose-200/90 leading-relaxed font-sans">{m.error}</div>
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            const prevUser = [...messages.slice(0, i)].reverse().find((msg) => msg.role === 'user');
                            if (prevUser?.content) {
                              void doSend(prevUser.content);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-900/30 px-2.5 py-1 text-xs font-medium text-rose-200 hover:bg-rose-900/50 hover:text-white transition-colors"
                        >
                          <RotateCw className="size-3" />
                          Thử gửi lại
                        </button>
                      </div>
                    </div>
                  ) : m.role === 'user' ? (
                    m.content
                  ) : m.content ? (
                    <>
                      {rawView.has(i) ? <pre className="mono whitespace-pre-wrap break-words text-[12.5px] text-slate-300">{m.content}</pre> : <RichText content={m.content} streaming={streaming && i === messages.length - 1} />}
                      {!(streaming && i === messages.length - 1) && (
                        <div className="mt-2 flex items-center gap-1 border-t border-slate-700/40 pt-1.5 text-[11px]">
                          <button type="button" onClick={() => void navigator.clipboard.writeText(m.content)} className="flex items-center gap-1 rounded-md px-1.5 py-1 text-slate-500 hover:bg-slate-800 hover:text-white">
                            <Copy className="size-3" /> Sao chép
                          </button>
                          <button
                            type="button"
                            onClick={() => setRawView((prev) => { const next = new Set(prev); if (next.has(i)) next.delete(i); else next.add(i); return next; })}
                            className={cn('flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-slate-800 hover:text-white', rawView.has(i) ? 'text-blue-300' : 'text-slate-500')}
                          >
                            <FileCode className="size-3" /> {rawView.has(i) ? 'Xem đã render' : 'Xem Markdown gốc'}
                          </button>
                        </div>
                      )}
                    </>
                  ) : streaming && i === messages.length - 1 ? (
                    <span className="animate-pulse text-slate-500">Đang trả lời...</span>
                  ) : null}
                </div>
              </div>
            ))
          )}
          {error && <ErrorBox message={error} />}
        </div>
        <form onSubmit={send} className="flex gap-2 border-t border-slate-700/40 p-3">
          <textarea
            className="input h-12 min-h-0 resize-none"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Nhập tin nhắn... (Enter để gửi, Shift+Enter xuống dòng)"
          />
          {streaming ? (
            <Button type="button" variant="danger" icon={X} onClick={() => abort.current?.abort()}>
              Dừng
            </Button>
          ) : (
            <Button type="submit" variant="primary" icon={Send} disabled={!input.trim()}>
              Gửi
            </Button>
          )}
        </form>
      </div>
      <div className="space-y-4">
        <Card title="Thiết lập" icon={Sparkles}>
          <div className="space-y-4">
            <Field label="Model">
              <Select value={model} onChange={(e) => onSelectModel(e.target.value)}>
                <option value="">auto (model mặc định)</option>
                {subagents.data && subagents.data.length > 0 && (
                  <optgroup label="🤖 Sub AI Agents (Chuyên gia)">
                    {subagents.data.map((a) => (
                      <option key={a.id} value={`agent/${a.id}`}>
                        🤖 {a.name} (agent/{a.id})
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Models đã kết nối">
                  {models
                    .filter((m) => !m.id.startsWith('agent/'))
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id}
                      </option>
                    ))}
                </optgroup>
              </Select>
            </Field>
            <Field label="System prompt">
              <textarea className="input h-24 text-xs" value={system} onChange={(e) => setSystem(e.target.value)} />
            </Field>
            <Field label={`Temperature: ${temperature.toFixed(1)}`}>
              <input type="range" min={0} max={2} step={0.1} value={temperature} onChange={(e) => setTemperature(Number(e.target.value))} className="w-full accent-zen-blue" />
            </Field>
            <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setMessages([])} disabled={streaming}>
              Xoá hội thoại
            </Button>
            {stats && (
              <p className="mono text-xs text-slate-500">
                {(stats.ms / 1000).toFixed(1)}s · {stats.chars} ký tự
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Định tuyến chuẩn 9Router (Smart 3-Tier Fallback & RTK)

function RoutingTab({ gateway, saveGateway, models }: { gateway: GatewaySettings; saveGateway: (patch: Partial<GatewaySettings>, msg: string) => Promise<void>; models: AiModel[] }) {
  const [pick, setPick] = useState('');
  const move = (index: number, dir: -1 | 1) => {
    const next = [...gateway.fallbacks];
    const [item] = next.splice(index, 1);
    next.splice(index + dir, 0, item);
    void saveGateway({ fallbacks: next }, 'Đã đổi thứ tự dự phòng');
  };

  const rtkActive = gateway.rtkEnabled !== false;
  const rotation = gateway.rotationStrategy ?? 'failover';

  return (
    <div className="space-y-6">
      {/* 9Router Architecture Header Banner */}
      <div className="rounded-3xl border border-indigo-500/30 bg-gradient-to-r from-indigo-950/60 via-slate-900 to-purple-950/40 p-5 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-xl bg-indigo-600/40 text-sm">🔀</span>
              <h3 className="text-base font-black text-white">Kiến trúc Định tuyến 3 Tầng Thông minh (Smart 3-Tier Architecture)</h3>
              <Badge tone="blue" className="text-[11px] font-bold">ZenPanel AI Gateway</Badge>
            </div>
            <p className="text-xs text-slate-300">
              Tự động phân luồng từ model cao cấp (Tier 1) ➔ model giá rẻ (Tier 2) ➔ model miễn phí (Tier 3) khi gặp lỗi 429 (Rate Limit) hoặc hết quota.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="green" className="text-xs py-1 px-2.5">
              Zero-Downtime Coding
            </Badge>
          </div>
        </div>
      </div>

      {/* 3 TẦNG ĐỊNH TUYẾN 9ROUTER */}
      <div className="grid gap-4 md:grid-cols-3">
        {/* TIER 1: Primary */}
        <div className="glass flex flex-col justify-between p-4 border-indigo-500/40 bg-indigo-950/15">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-lg bg-indigo-500 text-xs font-black text-white shadow">1</span>
                <span className="font-extrabold text-white text-sm">Tier 1: Primary / Subscription</span>
              </div>
              <Badge tone="blue" className="text-[10px]">Ưu tiên #1</Badge>
            </div>
            <p className="text-xs text-slate-300">
              Model mạnh nhất cho reasoning, coding chuyên sâu và tác vụ phức tạp (Claude 3.7 Sonnet, GPT-4o, Gemini 2.5 Pro...).
            </p>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400">Chọn Model Tier 1:</label>
              <Select
                value={gateway.tier1Model ?? gateway.defaultModel ?? ''}
                onChange={(e) => void saveGateway({ tier1Model: e.target.value || null }, e.target.value ? `Tier 1 Model: ${e.target.value}` : 'Đã bỏ gán Tier 1')}
              >
                <option value="">— Mặc định ({gateway.defaultModel || 'Tự động chọn'}) —</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="mt-4 pt-2 border-t border-slate-800 text-[11px] text-indigo-300">
            Alias khả dụng: <code className="mono text-white">tier1</code> hoặc <code className="mono text-white">auto</code>
          </div>
        </div>

        {/* TIER 2: Low-Cost Workhorse */}
        <div className="glass flex flex-col justify-between p-4 border-amber-500/40 bg-amber-950/10">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-lg bg-amber-500 text-xs font-black text-white shadow">2</span>
                <span className="font-extrabold text-white text-sm">Tier 2: Low-Cost / Workhorse</span>
              </div>
              <Badge tone="amber" className="text-[10px]">Dự phòng #2</Badge>
            </div>
            <p className="text-xs text-slate-300">
              Model tốc độ cao, siêu rẻ khi Tier 1 quá tải hoặc cần tiết kiệm tiền (Gemini 3.5 Flash Lite, DeepSeek V3, Groq Llama 3.3...).
            </p>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400">Chọn Model Tier 2:</label>
              <Select
                value={gateway.tier2Model ?? ''}
                onChange={(e) => void saveGateway({ tier2Model: e.target.value || null }, e.target.value ? `Tier 2 Model: ${e.target.value}` : 'Đã bỏ gán Tier 2')}
              >
                <option value="">— Chưa chỉ định (Nhảy thẳng sang Fallbacks) —</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="mt-4 pt-2 border-t border-slate-800 text-[11px] text-amber-300">
            Alias khả dụng: <code className="mono text-white">tier2</code>
          </div>
        </div>

        {/* TIER 3: Free-Tier Safety Net */}
        <div className="glass flex flex-col justify-between p-4 border-emerald-500/40 bg-emerald-950/10">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-lg bg-emerald-500 text-xs font-black text-white shadow">3</span>
                <span className="font-extrabold text-white text-sm">Tier 3: Free Safety Net</span>
              </div>
              <Badge tone="green" className="text-[10px]">Cứu cánh #3</Badge>
            </div>
            <p className="text-xs text-slate-300">
              Tầng miễn phí cứu cánh cuối cùng để quá trình lập trình/chat không bao giờ bị dừng (Google AI Studio Free Tier, OpenCode, Kiro Free...).
            </p>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400">Chọn Model Tier 3:</label>
              <Select
                value={gateway.tier3Model ?? ''}
                onChange={(e) => void saveGateway({ tier3Model: e.target.value || null }, e.target.value ? `Tier 3 Model: ${e.target.value}` : 'Đã bỏ gán Tier 3')}
              >
                <option value="">— Chưa chỉ định —</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="mt-4 pt-2 border-t border-slate-800 text-[11px] text-emerald-300">
            Alias khả dụng: <code className="mono text-white">tier3</code>
          </div>
        </div>
      </div>

      {/* TÍNH NĂNG ĐỘC QUYỀN 9ROUTER: RTK TOKEN SAVER & CHIẾN LƯỢC XOAY VÒNG */}
      <div className="grid gap-4 xl:grid-cols-2">
        {/* RTK Token Saver */}
        <Card
          title="⚡ RTK Token Saver (Request Token Compressor)"
          icon={Sparkles}
          actions={
            <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
              <Toggle
                checked={rtkActive}
                onChange={(v) => void saveGateway({ rtkEnabled: v }, v ? 'Đã bật RTK Token Saver' : 'Đã tắt RTK Token Saver')}
              />
              <span className={rtkActive ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                {rtkActive ? 'Đang kích hoạt' : 'Đã tắt'}
              </span>
            </label>
          }
        >
          <div className="space-y-3">
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>RTK Token Saver</strong> tự động làm sạch và nén dữ liệu context trước khi gửi đến LLM: loại bỏ các mã màu ANSI terminal, khoảng trắng thừa mứa, dòng trống lặp lại và rút gọn các dải phân cách log kéo dài.
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-slate-800 bg-black/40 p-2.5">
                <div className="text-slate-500 text-[11px]">Tiết kiệm trung bình</div>
                <div className="mono font-bold text-emerald-400 text-sm mt-0.5">20% – 65% Token</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-black/40 p-2.5">
                <div className="text-slate-500 text-[11px]">Bảo toàn ngữ cảnh</div>
                <div className="mono font-bold text-sky-400 text-sm mt-0.5">100% Logic Semantic</div>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Rất hiệu quả khi dùng Claude Code, Cursor, Cline hoặc chạy các lệnh build/test phát sinh hàng nghìn dòng output terminal dài ngoằng.
            </p>
          </div>
        </Card>

        {/* Multi-Account Rotation Strategy */}
        <Card title="🔄 Multi-Account Rotation Strategy" icon={RotateCw}>
          <div className="space-y-3">
            <p className="text-xs text-slate-300 leading-relaxed">
              Quy tắc xoay vòng khi 1 nhà cung cấp cấu hình nhiều tài khoản API keys:
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void saveGateway({ rotationStrategy: 'failover' }, 'Chiến lược xoay: Failover')}
                className={cn(
                  'rounded-xl border p-3 text-left transition',
                  rotation === 'failover'
                    ? 'border-indigo-500/80 bg-indigo-950/40 text-white shadow-lg shadow-indigo-950/30'
                    : 'border-slate-800 bg-slate-900/40 text-slate-400 hover:border-slate-700'
                )}
              >
                <div className="font-bold text-xs flex items-center justify-between">
                  <span>Failover (Khuyên dùng)</span>
                  {rotation === 'failover' && <Check className="size-3.5 text-indigo-400" />}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 leading-snug">
                  Dùng liên tục tài khoản chính. Chỉ tự động nhảy sang tài khoản tiếp theo khi dính 429 hoặc lỗi hạn ngạch.
                </div>
              </button>

              <button
                type="button"
                onClick={() => void saveGateway({ rotationStrategy: 'round-robin' }, 'Chiến lược xoay: Round-Robin')}
                className={cn(
                  'rounded-xl border p-3 text-left transition',
                  rotation === 'round-robin'
                    ? 'border-indigo-500/80 bg-indigo-950/40 text-white shadow-lg shadow-indigo-950/30'
                    : 'border-slate-800 bg-slate-900/40 text-slate-400 hover:border-slate-700'
                )}
              >
                <div className="font-bold text-xs flex items-center justify-between">
                  <span>Round-Robin (Xoay đều)</span>
                  {rotation === 'round-robin' && <Check className="size-3.5 text-indigo-400" />}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 leading-snug">
                  Mỗi request sẽ đổi lần lượt qua các tài khoản khác nhau để chia đều tải và tránh chạm rate limit theo phút.
                </div>
              </button>
            </div>
          </div>
        </Card>
      </div>

      {/* OPENROUTER ROUTING & GATEWAY BEHAVIOR */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="🌐 Định tuyến thông minh OpenRouter" icon={Globe}>
          <div className="space-y-3 text-xs">
            <p className="text-slate-300 leading-relaxed">
              Khi gọi các model qua <code className="mono">openrouter/...</code>, chọn chiến lược ưu tiên nhà cung cấp upstream của OpenRouter:
            </p>
            <div className="grid gap-2 sm:grid-cols-4">
              {[
                { id: 'default', label: 'Mặc định' },
                { id: 'price', label: 'Rẻ nhất' },
                { id: 'latency', label: 'Độ trễ thấp' },
                { id: 'throughput', label: 'Nhanh nhất' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void saveGateway({ openrouterSort: opt.id as GatewaySettings['openrouterSort'] }, `OpenRouter sort: ${opt.label}`)}
                  className={cn(
                    'rounded-xl border px-3 py-2 font-semibold transition',
                    (gateway.openrouterSort ?? 'default') === opt.id
                      ? 'border-purple-500 bg-purple-950/40 text-white'
                      : 'border-slate-800 bg-slate-900/40 text-slate-400 hover:text-white',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-ink-950/50 px-3 py-2.5">
              <span className="text-slate-300">Cho phép OpenRouter tự fallback giữa các upstream provider</span>
              <Toggle
                checked={gateway.openrouterAllowFallbacks !== false}
                onChange={(v) => void saveGateway({ openrouterAllowFallbacks: v }, v ? 'Đã bật OpenRouter fallback' : 'Đã tắt OpenRouter fallback')}
              />
            </label>
          </div>
        </Card>

        <Card title="🤖 Danh tính System Prompt (TXAZENPANEL)" icon={Bot}>
          <div className="space-y-3 text-xs">
            <p className="text-slate-300 leading-relaxed">
              Khi tắt (khuyên dùng cho Cursor / Claude Code / Cline), gateway chuyển tiếp nguyên vẹn system prompt của IDE để không ảnh hưởng tool calling. Bật nếu muốn bot luôn nhận mình là TXAZENPANEL BOT.
            </p>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-ink-950/50 px-3 py-2.5">
              <span className="font-semibold text-slate-200">Tiêm danh tính TXAZENPANEL BOT vào mọi request</span>
              <Toggle
                checked={Boolean(gateway.injectIdentity)}
                onChange={(v) => void saveGateway({ injectIdentity: v }, v ? 'Đã bật tiêm danh tính bot' : 'Đã tắt tiêm danh tính (chuẩn IDE)')}
              />
            </label>
          </div>
        </Card>
      </div>

      {/* DANH SÁCH FALLBACK BỔ SUNG */}
      <Card title="Danh sách Fallbacks bổ sung (Thử sau khi các Tier trên gặp sự cố)" icon={Route}>
        <p className="mb-3 text-sm text-slate-400">Nếu cả 3 tầng hoặc model yêu cầu đều bị lỗi 429/5xx, gateway sẽ tiếp tục thử lần lượt qua các model dự phòng dưới đây.</p>
        <div className="space-y-2">
          {gateway.fallbacks.length === 0 && <p className="text-sm text-slate-500">Chưa có model dự phòng bổ sung.</p>}
          {gateway.fallbacks.map((m, i) => (
            <div key={m} className="flex items-center gap-2 rounded-xl border border-slate-700/50 bg-ink-950/50 px-3 py-2">
              <span className="mono flex size-6 items-center justify-center rounded-full bg-zen-amber/15 text-xs font-bold text-amber-300">{i + 1}</span>
              <span className="mono min-w-0 flex-1 truncate text-sm text-slate-200">{m}</span>
              <IconButton icon={ArrowUp} title="Lên" disabled={i === 0} onClick={() => move(i, -1)} />
              <IconButton icon={ArrowDown} title="Xuống" disabled={i === gateway.fallbacks.length - 1} onClick={() => move(i, 1)} />
              <IconButton icon={X} title="Bỏ" className="hover:text-zen-red" onClick={() => void saveGateway({ fallbacks: gateway.fallbacks.filter((x) => x !== m) }, `Đã bỏ ${m}`)} />
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <Select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">— Chọn model để thêm —</option>
            {models
              .filter((m) => !gateway.fallbacks.includes(m.id))
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
          </Select>
          <Button
            icon={Plus}
            disabled={!pick || gateway.fallbacks.length >= 8}
            onClick={() => {
              void saveGateway({ fallbacks: [...gateway.fallbacks, pick] }, `Đã thêm ${pick}`);
              setPick('');
            }}
          >
            Thêm vào Fallbacks
          </Button>
        </div>
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ Hoạt động

// ------------------------------------------------------------------ Sub AI Agents

function SubAgentsTab({ models, onTry }: { models: AiModel[]; onTry: (model: string) => void }) {
  const subagents = useApi<SubAgent[]>('/api/ai/subagents');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SubAgent | null>(null);
  const [form, setForm] = useState({
    id: '',
    name: '',
    description: '',
    targetModel: 'auto',
    systemPrompt: 'Bạn là chuyên gia lập trình Fullstack, hỗ trợ giải quyết vấn đề kỹ thuật...',
    temperature: 0.7,
  });
  const [saving, setSaving] = useState(false);
  const { confirm, run } = useFeedback();

  const openCreate = () => {
    setEditing(null);
    setForm({
      id: '',
      name: '',
      description: '',
      targetModel: 'auto',
      systemPrompt: 'Bạn tên TXAZENPANEL BOT, được tạo bởi TXA STUDIO. Bạn là chuyên gia AI, trả lời rõ ràng và chính xác bằng tiếng Việt.',
      temperature: 0.7,
    });
    setModalOpen(true);
  };

  const openEdit = (a: SubAgent) => {
    setEditing(a);
    setForm({
      id: a.id,
      name: a.name,
      description: a.description,
      targetModel: a.targetModel,
      systemPrompt: a.systemPrompt,
      temperature: a.temperature ?? 0.7,
    });
    setModalOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    const res = await run(() => post<SubAgent>('/api/ai/subagents', form), editing ? 'Đã cập nhật Sub-Agent' : 'Đã tạo Sub-Agent mới');
    setSaving(false);
    if (res) {
      setModalOpen(false);
      void subagents.reload();
    }
  };

  const remove = async (a: SubAgent) => {
    if (!(await confirm({ title: `Xóa ${a.name}`, message: `Xóa Sub-Agent "${a.name}" (agent/${a.id}) khỏi danh sách?`, danger: true, confirmLabel: 'Xóa' }))) return;
    await run(() => del(`/api/ai/subagents/${a.id}`), 'Đã xóa Sub-Agent');
    void subagents.reload();
  };

  if (!subagents.data) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white">Danh sách Sub AI Agents ({subagents.data.length})</h3>
          <p className="text-xs text-slate-400">
            Tự động chia các tác vụ chuyên biệt (Lập trình, Dịch thuật, Phân tích dữ liệu...) với System Prompt và model riêng.
          </p>
        </div>
        <Button variant="primary" icon={Plus} onClick={openCreate}>
          Tạo Sub-Agent mới
        </Button>
      </div>

      <Notice icon={Bot}>
        Trong <b>n8n</b>, <b>Flowise</b>, <b>NextChat</b> hoặc code API: nhập tên model là <code className="mono text-emerald-300">agent/&lt;mã-agent&gt;</code> hoặc <code className="mono text-emerald-300">&lt;mã-agent&gt;</code>. Gateway sẽ tự động nạp System Prompt chuyên môn và điều phối API keys xoay vòng!
      </Notice>

      {subagents.data.length === 0 ? (
        <EmptyState
          icon={Bot}
          title="Chưa có Sub AI Agent nào"
          description="Tạo Sub-Agent đầu tiên để chuyên môn hóa tác vụ cho workflow hoặc team của bạn."
          action={
            <Button variant="primary" icon={Plus} onClick={openCreate}>
              Tạo Sub-Agent ngay
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {subagents.data.map((a) => (
            <div key={a.id} className="glass flex flex-col justify-between p-5 border-slate-700/60 hover:border-purple-500/40 transition">
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <ProviderLogo id="agent" size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-bold text-white truncate">{a.name}</h4>
                      <Badge tone={a.enabled ? 'green' : 'slate'}>{a.enabled ? 'Hoạt động' : 'Tắt'}</Badge>
                    </div>
                    <div className="mono text-xs text-emerald-300 truncate">agent/{a.id}</div>
                  </div>
                </div>

                {a.description && <p className="text-xs text-slate-400 line-clamp-2">{a.description}</p>}

                <div className="rounded-xl border border-slate-800 bg-ink-950/60 p-2.5 text-xs space-y-1">
                  <div className="flex justify-between items-center text-slate-400">
                    <span>Model đích:</span>
                    <span className="mono font-semibold text-slate-200 flex items-center gap-1.5">
                      <ProviderLogo id={a.targetModel} size="sm" />
                      {a.targetModel}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Nhiệt độ (temp):</span>
                    <span className="mono text-slate-200">{a.temperature ?? 0.7}</span>
                  </div>
                  <div className="mt-1 line-clamp-2 text-[11px] text-slate-500 italic">
                    "{a.systemPrompt}"
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between pt-3 border-t border-slate-800/80">
                <div className="flex items-center gap-1">
                  <CopyButton value={`agent/${a.id}`} label="Copy ID" />
                  <Button size="xs" variant="ghost" onClick={() => openEdit(a)}>
                    Sửa
                  </Button>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="xs" variant="soft" icon={MessageSquare} onClick={() => onTry(`agent/${a.id}`)}>
                    Chat thử
                  </Button>
                  <IconButton icon={Trash2} title="Xóa Sub-Agent" className="hover:text-zen-red" onClick={() => void remove(a)} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Tạo/Sửa Sub-Agent */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-lg space-y-4 rounded-3xl border border-slate-700 bg-ink-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot className="size-5 text-purple-400" />
                <h3 className="text-lg font-bold text-white">{editing ? 'Chỉnh sửa Sub-Agent' : 'Tạo Sub-Agent mới'}</h3>
              </div>
              <IconButton icon={X} title="Đóng" onClick={() => setModalOpen(false)} />
            </div>

            <form onSubmit={submit} className="space-y-3 text-sm">
              <Field label="Tên Sub-Agent">
                <input
                  className="input"
                  required
                  placeholder="vd: Chuyên gia Lập trình Fullstack"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Mã gọi tắt (Slug)">
                  <input
                    className="input mono"
                    placeholder="vd: coder, translator"
                    value={form.id}
                    disabled={Boolean(editing)}
                    onChange={(e) => setForm({ ...form, id: e.target.value })}
                  />
                </Field>
                <Field label="Model đích">
                  <Select value={form.targetModel} onChange={(e) => setForm({ ...form, targetModel: e.target.value })}>
                    <option value="auto">auto (Model mặc định của Gateway)</option>
                    {models.filter((m) => !m.id.startsWith('agent/')).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <Field label="Mô tả ngắn">
                <input
                  className="input"
                  placeholder="vd: Viết code sạch, tối ưu hiệu năng và debug lỗi"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </Field>

              <Field label="System Prompt (Định hình chuyên môn)">
                <textarea
                  className="input h-28 text-xs font-mono"
                  required
                  value={form.systemPrompt}
                  onChange={(e) => setForm({ ...form, systemPrompt: e.target.value })}
                  placeholder="Nhập hướng dẫn chi tiết về phong cách, chuyên môn và yêu cầu trả lời của Agent..."
                />
              </Field>

              <Field label={`Nhiệt độ (Temperature): ${form.temperature.toFixed(1)}`}>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  value={form.temperature}
                  onChange={(e) => setForm({ ...form, temperature: Number(e.target.value) })}
                  className="w-full accent-zen-blue"
                />
              </Field>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
                  Hủy
                </Button>
                <Button type="submit" variant="primary" icon={Save} loading={saving}>
                  {editing ? 'Cập nhật' : 'Tạo Agent'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ AI Company Orchestrator (Sếp & Công nhân)

function CompanyTab({ models, providers }: { models: AiModel[]; providers: AiProvider[] }) {
  const company = useApi<AiCompanyConfig>('/api/ai/company');
  const [prompt, setPrompt] = useState('');
  const [running, setRunning] = useState(false);
  const [currentPhase, setCurrentPhase] = useState<'idle' | 'planning' | 'working' | 'synthesizing' | 'completed'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [plan, setPlan] = useState<{ taskSummary: string; subtasks: { workerId: string; workerName: string; instruction: string }[] } | null>(null);
  const [workerProgress, setWorkerProgress] = useState<Record<string, { status: 'running' | 'done' | 'error'; model?: string; result?: string }>>({});
  const [bossReport, setBossReport] = useState('');
  const [selectedWorkerDetail, setSelectedWorkerDetail] = useState<{ name: string; avatar: string; result: string } | null>(null);

  // Modal Sửa Sếp Tổng & Sửa Worker
  const [editMasterOpen, setEditMasterOpen] = useState(false);
  const [masterForm, setMasterForm] = useState<MasterBotConfig>({ name: '', role: '', targetModel: 'auto', systemPrompt: '' });
  const [workerModalOpen, setWorkerModalOpen] = useState(false);
  const [editingWorker, setEditingWorker] = useState<CompanyWorker | null>(null);
  const [workerForm, setWorkerForm] = useState<CompanyWorker>({ id: '', name: '', role: '', avatar: '👷', targetModel: 'auto', systemPrompt: '', enabled: true });

  const { confirm, run, toast } = useFeedback();

  const configuredProviders = useMemo(() => providers.filter((p) => p.configured), [providers]);
  const isMultiModel = configuredProviders.length > 1;

  const startOrchestration = async () => {
    const text = prompt.trim();
    if (!text || running) return;

    setRunning(true);
    setCurrentPhase('planning');
    setStatusMessage('👔 Sếp Tổng đang tiếp nhận đề bài và lập kế hoạch phân việc...');
    setPlan(null);
    setWorkerProgress({});
    setBossReport('');

    try {
      const res = await fetch('/api/ai/company/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ prompt: text }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Lỗi kết nối Sếp Tổng: ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const dataStr = trimmed.replace(/^data:\s*/, '');
          if (dataStr === '[DONE]') continue;

          try {
            const ev = JSON.parse(dataStr) as CompanyStreamEvent;
            if (ev.type === 'phase' && ev.phase) {
              setCurrentPhase(ev.phase);
              if (ev.message) setStatusMessage(ev.message);
            } else if (ev.type === 'plan' && ev.plan) {
              setPlan(ev.plan);
              if (ev.message) setStatusMessage(ev.message);
            } else if (ev.type === 'worker_start' && ev.workerId) {
              setWorkerProgress((prev) => ({
                ...prev,
                [ev.workerId!]: { status: 'running', model: ev.modelUsed },
              }));
              if (ev.message) setStatusMessage(ev.message);
            } else if (ev.type === 'worker_done' && ev.workerId) {
              setWorkerProgress((prev) => ({
                ...prev,
                [ev.workerId!]: { status: 'done', result: ev.result },
              }));
              if (ev.message) setStatusMessage(ev.message);
            } else if (ev.type === 'worker_error' && ev.workerId) {
              setWorkerProgress((prev) => ({
                ...prev,
                [ev.workerId!]: { status: 'error', result: ev.result || ev.error, model: prev[ev.workerId!]?.model },
              }));
              if (ev.message) setStatusMessage(ev.message);
            } else if (ev.type === 'boss_chunk' && ev.delta) {
              setCurrentPhase('synthesizing');
              setBossReport((prev) => prev + ev.delta);
            } else if (ev.type === 'done') {
              setCurrentPhase('completed');
              if (ev.fullReport) setBossReport(ev.fullReport);
              if (ev.message) setStatusMessage(ev.message);
            } else if (ev.type === 'error') {
              toast(ev.error || 'Lỗi điều phối', 'error');
            }
          } catch {
            // ignore non-json
          }
        }
      }
    } catch (err) {
      toast((err as Error).message, 'error');
      setCurrentPhase('idle');
    } finally {
      setRunning(false);
    }
  };

  const openEditMaster = () => {
    if (!company.data) return;
    setMasterForm(company.data.masterBot);
    setEditMasterOpen(true);
  };

  const saveMaster = async (e: FormEvent) => {
    e.preventDefault();
    if (!masterForm.name.trim()) return;
    await run(() => put('/api/ai/company', { masterBot: masterForm }), 'Đã cập nhật thông tin Sếp Tổng');
    setEditMasterOpen(false);
    void company.reload();
  };

  const openCreateWorker = () => {
    setEditingWorker(null);
    setWorkerForm({
      id: '',
      name: '',
      role: '',
      avatar: '👷',
      targetModel: 'auto',
      systemPrompt: 'Bạn là chuyên viên thực thi nhiệm vụ chuyên nghiệp.',
      enabled: true,
    });
    setWorkerModalOpen(true);
  };

  const openEditWorker = (w: CompanyWorker) => {
    setEditingWorker(w);
    setWorkerForm(w);
    setWorkerModalOpen(true);
  };

  const saveWorkerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!workerForm.name.trim()) return;
    await run(() => post('/api/ai/company/workers', workerForm), editingWorker ? 'Đã cập nhật phòng ban' : 'Đã thêm phòng ban mới');
    setWorkerModalOpen(false);
    void company.reload();
  };

  const toggleWorker = async (w: CompanyWorker) => {
    await run(() => post('/api/ai/company/workers', { ...w, enabled: !w.enabled }), w.enabled ? `Đã tạm dừng ${w.name}` : `Đã kích hoạt ${w.name}`);
    void company.reload();
  };

  const deleteWorker = async (w: CompanyWorker) => {
    if (!(await confirm({ title: `Xóa phòng ban ${w.name}`, message: `Bạn có chắc muốn xóa phòng ban ${w.name} khỏi công ty?`, danger: true, confirmLabel: 'Xóa' }))) return;
    await run(() => del(`/api/ai/company/workers/${w.id}`), 'Đã xóa phòng ban');
    void company.reload();
  };

  const resetDefault = async () => {
    if (!(await confirm({ title: 'Khôi phục phòng ban mẫu', message: 'Hệ thống sẽ đặt lại Sếp Tổng và 4 phòng ban mẫu chuẩn (Dev, Content, QA, Research).', confirmLabel: 'Khôi phục' }))) return;
    await run(() => post('/api/ai/company/reset'), 'Đã khôi phục công ty mẫu');
    void company.reload();
  };

  if (!company.data) return <Spinner label="Đang tải dữ liệu Công ty AI..." />;

  const { masterBot, workers } = company.data;
  const activeWorkers = workers.filter((w) => w.enabled);

  return (
    <div className="space-y-6">
      {/* HEADER TỔNG QUAN HỆ THỐNG CÔNG TY AI */}
      <div className="glass flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl border border-slate-700/60 bg-gradient-to-r from-slate-900/90 via-indigo-950/40 to-slate-900/90 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-amber-500 to-indigo-600 text-2xl shadow-lg ring-2 ring-amber-400/30">
            🏢
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white">Hệ thống Công ty AI Agent (AI Company)</h2>
              <Badge tone="blue" className="flex items-center gap-1 font-semibold">
                <Network className="size-3 text-purple-300" /> Master & Workers Dispatcher
              </Badge>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Sếp Tổng ({masterBot.name}) bóc tách đề bài, phân chia việc cho {activeWorkers.length}/{workers.length} phòng ban chuyên môn, sau đó kiểm duyệt và tổng hợp báo cáo.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs" variant="secondary" icon={RotateCw} onClick={resetDefault}>
            Đặt lại mẫu chuẩn
          </Button>
          <Button size="xs" variant="primary" icon={Plus} onClick={openCreateWorker} className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500">
            Thêm phòng ban
          </Button>
        </div>
      </div>

      {/* THÔNG BÁO CHẾ ĐỘ PHÂN BỔ MODEL */}
      <Notice icon={Briefcase}>
        {isMultiModel ? (
          <span>
            <b>Đa Model đã kết nối ({configuredProviders.length} nhà cung cấp):</b> Sếp Tổng sẽ phân chia nhiệm vụ cho các model AI chuyên biệt (ví dụ: Claude/GPT giải quyết Code, Gemini phân tích Data & Content).
          </span>
        ) : (
          <span>
            <b>Chế độ 1 AI Đa vai trò (Single-Agent Multi-Persona):</b> Hiện chỉ có 1 nhà cung cấp/API key kết nối, 1 con AI duy nhất sẽ tự động hoán đổi vai trò để lần lượt thực hiện mọi nhiệm vụ của từng phòng ban rồi tổng hợp!
          </span>
        )}
      </Notice>

      {/* BÀN ĐIỀU HÀNH & TRÒ CHUYỆN VỚI SẾP TỔNG (LIVE ORCHESTRATION DESK) */}
      <div className="glass rounded-2xl border border-indigo-500/30 p-5 space-y-4 shadow-2xl bg-ink-950/70">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/50 pb-3">
          <div className="flex items-center gap-2">
            <span className="text-xl">👔</span>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                Bàn Điều Phối Sếp Tổng: {masterBot.name}
                <span className="text-[11px] font-normal text-slate-400">({masterBot.role})</span>
              </h3>
              <p className="text-xs text-slate-400">Giao việc cho Sếp. Sếp sẽ họp công ty, chia việc và trả về giải pháp hoàn chỉnh.</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <span className="size-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Sẵn sàng tiếp nhận dự án</span>
          </div>
        </div>

        {/* Ô NHẬP ĐỀ BÀI */}
        <div className="space-y-2">
          <textarea
            className="input min-h-[90px] w-full text-sm resize-none focus:ring-2 focus:ring-indigo-500/50"
            disabled={running}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Mô tả dự án, tính năng hoặc bài toán bạn cần giải quyết... (Ví dụ: Xây dựng hệ thống tự động backup database MySQL lên Google Drive kèm bot Telegram thông báo khi lỗi)"
          />

          {/* Gợi ý mẫu 1-click */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Gợi ý nhanh:</span>
            {[
              'Xây dựng hệ thống auto backup database lên S3 kèm bot Telegram cảnh báo',
              'Audit bảo mật toàn diện cho VPS Ubuntu và cấu hình Firewall chuẩn',
              'Kế hoạch ra mắt sản phẩm SaaS mới: Landing page, Marketing, và DevOps',
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setPrompt(sample)}
                className="rounded-lg border border-slate-800 bg-slate-800/40 px-2 py-1 hover:border-slate-600 hover:text-white transition text-left truncate max-w-[280px]"
                title={sample}
              >
                {sample}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="text-xs text-slate-400 italic">
              {running && statusMessage ? statusMessage : 'Bấm nút bên phải để Sếp phân công các phòng ban thực thi'}
            </div>

            <Button
              variant="primary"
              icon={Send}
              loading={running}
              disabled={!prompt.trim() || running}
              onClick={startOrchestration}
              className="bg-gradient-to-r from-amber-500 via-indigo-600 to-purple-600 hover:from-amber-400 hover:to-purple-500 font-semibold px-5 shadow-lg shadow-indigo-900/30"
            >
              👔 Sếp Điều Phối & Báo Cáo
            </Button>
          </div>
        </div>

        {/* TIẾN TRÌNH THỰC THI THỜI GIAN THỰC (LIVE STEPPER) */}
        {currentPhase !== 'idle' && (
          <div className="space-y-4 pt-3 border-t border-slate-800">
            {/* GIAI ĐOẠN 1: KẾ HOẠCH CỦA SẾP */}
            <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-base">👔</span>
                  <span className="font-semibold text-xs text-amber-300 uppercase tracking-wider">
                    Giai đoạn 1: Sếp Tổng Lập Kế Hoạch & Phân Công
                  </span>
                </div>
                {plan ? (
                  <Badge tone="green" className="text-[10px]">Đã duyệt kế hoạch</Badge>
                ) : (
                  <Badge tone="blue" className="text-[10px] animate-pulse">Đang phân tích...</Badge>
                )}
              </div>

              {plan ? (
                <div className="space-y-2">
                  <div className="text-xs text-slate-200 font-medium">
                    🎯 <b>Mục tiêu chiến lược:</b> {plan.taskSummary}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 pt-1">
                    {plan.subtasks.map((st, idx) => {
                      const w = workers.find((item) => item.id === st.workerId);
                      return (
                        <div key={idx} className="rounded-lg border border-slate-800 bg-black/40 p-2.5 text-xs space-y-1">
                          <div className="flex items-center gap-1.5 font-bold text-white">
                            <span>{w?.avatar || '👷'}</span>
                            <span className="truncate">{st.workerName}</span>
                          </div>
                          <p className="text-[11px] text-slate-400 line-clamp-2">{st.instruction}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
                  <RefreshCw className="size-3.5 animate-spin text-amber-400" />
                  <span>Sếp đang họp ban giám đốc và chuẩn bị danh sách nhiệm vụ...</span>
                </div>
              )}
            </div>

            {/* GIAI ĐOẠN 2: CÁC PHÒNG BAN THỰC THI */}
            {plan && (
              <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-base">👷</span>
                    <span className="font-semibold text-xs text-blue-300 uppercase tracking-wider">
                      Giai đoạn 2: Các Phòng Ban AI Đồng Loạt Xử Lý
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone="blue" className="text-[10px]">
                      {Object.values(workerProgress).filter((p) => p.status === 'done' && !p.result?.startsWith('(Phòng ban')).length}/{plan.subtasks.length} Hoàn thành
                    </Badge>
                    {Object.values(workerProgress).some((p) => p.status === 'error' || p.result?.startsWith('(Phòng ban')) && (
                      <Badge tone="red" className="text-[10px] flex items-center gap-1 font-bold">
                        <AlertTriangle className="size-3" />
                        {Object.values(workerProgress).filter((p) => p.status === 'error' || p.result?.startsWith('(Phòng ban')).length} Sự cố
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {plan.subtasks.map((st, idx) => {
                    const w = workers.find((item) => item.id === st.workerId);
                    const prog = workerProgress[st.workerId];
                    const isError = prog?.status === 'error' || Boolean(prog?.result?.startsWith('(Phòng ban'));
                    const isDone = prog?.status === 'done' && !isError;
                    const isRunning = prog?.status === 'running';

                    return (
                      <div
                        key={idx}
                        className={cn(
                          'rounded-xl border p-3 text-xs space-y-2 transition shadow-sm',
                          isDone
                            ? 'border-emerald-500/40 bg-emerald-950/20'
                            : isError
                              ? 'border-red-500/50 bg-red-950/30 ring-1 ring-red-500/40 shadow-md shadow-red-950/30'
                              : isRunning
                                ? 'border-blue-500/50 bg-blue-950/30 ring-1 ring-blue-500/30'
                                : 'border-slate-800 bg-black/30 opacity-60',
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 font-bold text-white">
                            <span className="text-base">{w?.avatar || '👷'}</span>
                            <span className="truncate">{st.workerName}</span>
                          </div>
                          {isDone ? (
                            <CheckCircle2 className="size-4 text-emerald-400" />
                          ) : isError ? (
                            <AlertTriangle className="size-4 text-red-400" />
                          ) : isRunning ? (
                            <RefreshCw className="size-3.5 animate-spin text-blue-400" />
                          ) : (
                            <Clock className="size-3.5 text-slate-500" />
                          )}
                        </div>

                        <div className="text-[11px] text-slate-400 line-clamp-2">{st.instruction}</div>

                        {prog?.model && (
                          <div className="mono text-[10px] text-indigo-300 truncate">Model: {prog.model}</div>
                        )}

                        {isError && prog?.result && (
                          <div className="rounded-lg border border-red-500/30 bg-red-950/50 p-2 text-[11px] text-red-200">
                            <div className="font-semibold text-red-300 flex items-center gap-1">
                              <AlertTriangle className="size-3 shrink-0" />
                              Sự cố phòng ban:
                            </div>
                            <div className="line-clamp-2 mt-0.5 text-red-200/90 leading-tight">
                              {prog.result.replace(/^\(|\)$/g, '')}
                            </div>
                          </div>
                        )}

                        {(isDone || isError) && prog?.result && (
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedWorkerDetail({
                                name: st.workerName,
                                avatar: w?.avatar || '👷',
                                result: prog.result!,
                              })
                            }
                            className={cn(
                              'w-full text-center rounded-lg py-1 text-[11px] font-semibold transition cursor-pointer',
                              isError
                                ? 'bg-red-900/40 hover:bg-red-900/70 text-red-300 border border-red-500/30'
                                : 'bg-emerald-900/40 hover:bg-emerald-900/70 text-emerald-300',
                            )}
                          >
                            {isError ? 'Xem chi tiết sự cố →' : 'Xem bài làm phòng ban →'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* GIAI ĐOẠN 3: BÁO CÁO TỔNG HỢP TOÀN DIỆN CỦA SẾP */}
            {(currentPhase === 'synthesizing' || currentPhase === 'completed' || bossReport) && (
              <div className="rounded-xl border border-indigo-500/40 bg-slate-900/95 p-4 space-y-3 shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🏆</span>
                    <div>
                      <h4 className="text-sm font-bold text-white">Báo Cáo Tổng Hợp từ Sếp Tổng ({masterBot.name})</h4>
                      <p className="text-[11px] text-slate-400">Đã chắt lọc, nghiệm thu và tích hợp giải pháp từ mọi phòng ban</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {bossReport && (
                      <CopyButton value={bossReport} label="Sao chép báo cáo" />
                    )}
                    {currentPhase === 'completed' ? (
                      <Badge tone="green">Hoàn tất 100%</Badge>
                    ) : (
                      <Badge tone="blue" className="flex items-center gap-1">
                        <RefreshCw className="size-3 animate-spin" /> Sếp đang soạn...
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="prose prose-invert max-w-none text-xs leading-relaxed max-h-[460px] overflow-y-auto whitespace-pre-wrap p-3 rounded-xl bg-black/40 border border-slate-800/80 font-sans text-slate-200">
                  {bossReport || <span className="text-slate-500 italic animate-pulse">Sếp đang viết báo cáo gửi bạn...</span>}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SƠ ĐỒ CƠ CẤU CÔNG TY & QUẢN LÝ PHÒNG BAN (ORG CHART) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="size-5 text-indigo-400" />
            <h3 className="text-base font-bold text-white">Sơ đồ Cơ cấu & Danh sách Phòng Ban Công ty</h3>
          </div>
          <Button size="xs" variant="primary" icon={Plus} onClick={openCreateWorker}>
            Thêm phòng ban mới
          </Button>
        </div>

        {/* THẺ SẾP TỔNG (MASTER BOT) */}
        <div className="relative rounded-2xl border-2 border-amber-500/40 bg-gradient-to-r from-amber-950/30 via-slate-900 to-indigo-950/30 p-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-3xl">👔</span>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="font-extrabold text-white text-base">{masterBot.name}</h4>
                  <Badge tone="amber" className="text-[10px] font-bold uppercase tracking-wider">
                    Sếp Tổng (CEO & Orchestrator)
                  </Badge>
                </div>
                <div className="text-xs text-amber-300/80 font-medium">{masterBot.role}</div>
                <div className="text-[11px] text-slate-400 line-clamp-1 mt-0.5 max-w-xl">{masterBot.systemPrompt}</div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="mono text-xs text-slate-400 bg-black/40 px-2 py-1 rounded-lg border border-slate-800">
                Model: {masterBot.targetModel || 'auto'}
              </span>
              <Button size="xs" variant="secondary" icon={Pencil} onClick={openEditMaster}>
                Sửa Sếp
              </Button>
            </div>
          </div>
        </div>

        {/* DANH SÁCH PHÒNG BAN CÔNG NHÂN (WORKERS) */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {workers.map((w) => (
            <div
              key={w.id}
              className={cn(
                'glass rounded-2xl p-4 flex flex-col justify-between gap-3 border transition-all',
                w.enabled ? 'border-slate-700/80 hover:border-indigo-500/50' : 'border-slate-800/40 opacity-50 bg-black/40',
              )}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{w.avatar || '👷'}</span>
                    <div>
                      <h4 className="font-bold text-white text-xs">{w.name}</h4>
                      <span className="mono text-[10px] text-slate-500">#{w.id}</span>
                    </div>
                  </div>
                  <Toggle checked={w.enabled} onChange={() => void toggleWorker(w)} />
                </div>

                <div className="text-xs text-slate-300 font-medium">{w.role}</div>
                <div className="text-[11px] text-slate-400 line-clamp-3 bg-black/30 p-2 rounded-lg border border-slate-800">
                  {w.systemPrompt}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
                <span className="mono text-[10px] text-indigo-300 font-semibold truncate max-w-[120px]">
                  {w.targetModel || 'auto'}
                </span>

                <div className="flex items-center gap-1">
                  <IconButton icon={Pencil} title="Chỉnh sửa" onClick={() => openEditWorker(w)} />
                  <IconButton icon={Trash2} title="Xóa" onClick={() => void deleteWorker(w)} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* MODAL SỬA SẾP TỔNG */}
      <Modal open={editMasterOpen} title="Thiết lập Sếp Tổng (Master Bot)" onClose={() => setEditMasterOpen(false)}>
        <form onSubmit={saveMaster} className="space-y-3 text-sm">
          <Field label="Tên Sếp Tổng">
            <input
              className="input"
              required
              value={masterForm.name}
              onChange={(e) => setMasterForm({ ...masterForm, name: e.target.value })}
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Chức danh & Vai trò">
              <input
                className="input"
                required
                value={masterForm.role}
                onChange={(e) => setMasterForm({ ...masterForm, role: e.target.value })}
              />
            </Field>
            <Field label="Model AI phụ trách">
              <Select value={masterForm.targetModel} onChange={(e) => setMasterForm({ ...masterForm, targetModel: e.target.value })}>
                <option value="auto">auto (Model mặc định của Gateway)</option>
                {models.filter((m) => !m.id.startsWith('agent/')).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="System Prompt Chỉ Đạo (Quy định tư duy lãnh đạo, bóc tách và tổng hợp)">
            <textarea
              className="input h-32 text-xs font-mono"
              required
              value={masterForm.systemPrompt}
              onChange={(e) => setMasterForm({ ...masterForm, systemPrompt: e.target.value })}
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditMasterOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              Lưu Sếp Tổng
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL THÊM / SỬA PHÒNG BAN */}
      <Modal open={workerModalOpen} title={editingWorker ? `Sửa phòng ban: ${editingWorker.name}` : 'Thêm phòng ban mới'} onClose={() => setWorkerModalOpen(false)}>
        <form onSubmit={saveWorkerSubmit} className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field label="Tên phòng ban">
                <input
                  className="input"
                  required
                  placeholder="vd: Kỹ sư Phần mềm"
                  value={workerForm.name}
                  onChange={(e) => setWorkerForm({ ...workerForm, name: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Biểu tượng (Emoji)">
              <input
                className="input text-center text-lg"
                value={workerForm.avatar}
                onChange={(e) => setWorkerForm({ ...workerForm, avatar: e.target.value })}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Mã gọi (Slug)">
              <input
                className="input mono"
                placeholder="vd: dev, content"
                value={workerForm.id}
                disabled={Boolean(editingWorker)}
                onChange={(e) => setWorkerForm({ ...workerForm, id: e.target.value })}
              />
            </Field>
            <Field label="Model AI phân bổ">
              <Select value={workerForm.targetModel} onChange={(e) => setWorkerForm({ ...workerForm, targetModel: e.target.value })}>
                <option value="auto">auto (Tự động linh hoạt theo kết nối)</option>
                {models.filter((m) => !m.id.startsWith('agent/')).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Mô tả vai trò chuyên môn">
            <input
              className="input"
              required
              placeholder="vd: Phụ trách code, kiến trúc hệ thống, Linux shell..."
              value={workerForm.role}
              onChange={(e) => setWorkerForm({ ...workerForm, role: e.target.value })}
            />
          </Field>

          <Field label="System Prompt Chuyên Môn">
            <textarea
              className="input h-32 text-xs font-mono"
              required
              value={workerForm.systemPrompt}
              onChange={(e) => setWorkerForm({ ...workerForm, systemPrompt: e.target.value })}
              placeholder="Hướng dẫn cách tư duy, phong cách trả lời và nhiệm vụ cốt lõi..."
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setWorkerModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {editingWorker ? 'Cập nhật' : 'Thêm phòng ban'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL CHI TIẾT BÀI LÀM CỦA PHÒNG BAN */}
      <Modal
        open={Boolean(selectedWorkerDetail)}
        title={selectedWorkerDetail ? `Chi tiết bài làm: ${selectedWorkerDetail.avatar} ${selectedWorkerDetail.name}` : ''}
        onClose={() => setSelectedWorkerDetail(null)}
      >
        {selectedWorkerDetail && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Báo cáo thô nộp lên Sếp Tổng</span>
              <CopyButton value={selectedWorkerDetail.result} label="Chép nội dung" />
            </div>
            <div className="prose prose-invert max-w-none text-xs leading-relaxed max-h-[400px] overflow-y-auto whitespace-pre-wrap p-3 rounded-xl bg-black/50 border border-slate-800 font-sans text-slate-200">
              {selectedWorkerDetail.result}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ------------------------------------------------------------------ Hoạt động & Logs

function ActivityTab() {
  const logs = useApi<GatewayLog[]>('/api/ai/gateway/logs', 5000);
  const [viewMode, setViewMode] = useState<'table' | 'console'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ok' | 'error' | 'agent'>('all');
  const [copied, setCopied] = useState(false);
  const { confirm, run, toast } = useFeedback();

  const clear = async () => {
    if (!(await confirm({ title: 'Xóa toàn bộ lịch sử log', message: 'Bạn có chắc chắn muốn xóa toàn bộ lịch sử gọi AI Gateway?', danger: true, confirmLabel: 'Xóa sạch' }))) return;
    await run(() => del('/api/ai/gateway/logs'), 'Đã xóa toàn bộ log');
    void logs.reload();
  };

  const copyAll = async () => {
    if (!logs.data?.length) return;
    await navigator.clipboard.writeText(JSON.stringify(logs.data, null, 2));
    setCopied(true);
    toast('Đã sao chép toàn bộ logs vào clipboard', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadJson = () => {
    if (!logs.data?.length) return;
    const blob = new Blob([JSON.stringify(logs.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zenpanel-ai-logs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredLogs = useMemo(() => {
    if (!logs.data) return [];
    const q = search.toLowerCase().trim();
    return logs.data.filter((l) => {
      if (statusFilter === 'ok' && (l.status < 200 || l.status >= 300)) return false;
      if (statusFilter === 'error' && l.status >= 200 && l.status < 300) return false;
      if (statusFilter === 'agent' && !l.subAgent) return false;
      if (!q) return true;
      return (
        l.model.toLowerCase().includes(q) ||
        (l.subAgent && l.subAgent.toLowerCase().includes(q)) ||
        (l.accountName && l.accountName.toLowerCase().includes(q)) ||
        (l.error && l.error.toLowerCase().includes(q))
      );
    });
  }, [logs.data, search, statusFilter]);

  if (!logs.data) return <Spinner />;

  return (
    <div className="space-y-4">
      {/* Thanh điều khiển Logs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl bg-slate-800/80 p-1">
            <button
              onClick={() => setViewMode('table')}
              className={cn('rounded-lg px-3 py-1.5 text-xs font-semibold transition', viewMode === 'table' ? 'bg-zen-blue text-white shadow' : 'text-slate-400 hover:text-white')}
            >
              Bảng kết nối ({logs.data.length})
            </button>
            <button
              onClick={() => setViewMode('console')}
              className={cn('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition', viewMode === 'console' ? 'bg-zen-blue text-white shadow' : 'text-slate-400 hover:text-white')}
            >
              <Terminal className="size-3.5" />
              Live Console Logs
            </button>
          </div>

          {viewMode === 'table' && (
            <div className="flex items-center gap-1 text-xs">
              <button
                onClick={() => setStatusFilter('all')}
                className={cn('rounded-lg px-2 py-1', statusFilter === 'all' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white')}
              >
                Tất cả
              </button>
              <button
                onClick={() => setStatusFilter('ok')}
                className={cn('rounded-lg px-2 py-1', statusFilter === 'ok' ? 'bg-emerald-950/60 text-emerald-300' : 'text-slate-400 hover:text-white')}
              >
                200 OK
              </button>
              <button
                onClick={() => setStatusFilter('error')}
                className={cn('rounded-lg px-2 py-1', statusFilter === 'error' ? 'bg-red-950/60 text-red-300' : 'text-slate-400 hover:text-white')}
              >
                Lỗi / 429
              </button>
              <button
                onClick={() => setStatusFilter('agent')}
                className={cn('rounded-lg px-2 py-1', statusFilter === 'agent' ? 'bg-purple-950/60 text-purple-300' : 'text-slate-400 hover:text-white')}
              >
                Sub-Agents
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button size="xs" variant="ghost" icon={copied ? Check : Copy} onClick={() => void copyAll()}>
            {copied ? 'Đã chép' : 'Sao chép logs'}
          </Button>
          <Button size="xs" variant="ghost" icon={Download} onClick={downloadJson}>
            Tải JSON
          </Button>
          <Button size="xs" variant="ghost" icon={Trash2} className="hover:text-zen-red" onClick={() => void clear()}>
            Xóa lịch sử
          </Button>
          <IconButton icon={RefreshCw} title="Làm mới" onClick={() => void logs.reload()} />
        </div>
      </div>

      {viewMode === 'console' ? (
        /* Màn hình Live Terminal Console */
        <div className="rounded-2xl border border-slate-800 bg-[#090c15] p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2 text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-emerald-400 animate-ping" />
              <span className="mono font-semibold text-slate-200">AI Gateway Runtime Live Stream (Port /zen/v1)</span>
            </div>
            <span className="mono text-[11px] text-slate-500">Tự động nạp mỗi 5s</span>
          </div>
          <div className="mono h-[480px] overflow-y-auto space-y-1.5 text-xs text-slate-300 select-text">
            {logs.data.length === 0 ? (
              <p className="text-slate-600 italic">Chưa có sự kiện nào được ghi nhận...</p>
            ) : (
              logs.data.map((l, idx) => (
                <div key={`${l.at}-${idx}`} className="flex flex-wrap items-baseline gap-2 py-0.5 border-b border-slate-900/60 font-mono">
                  <span className="text-slate-500 text-[11px]">[{new Date(l.at).toLocaleTimeString('vi-VN')}]</span>
                  <span className={cn('px-1.5 py-0.2 rounded font-bold text-[10px]', l.status >= 200 && l.status < 300 ? 'bg-emerald-950 text-emerald-400' : 'bg-red-950 text-red-400')}>
                    HTTP {l.status}
                  </span>
                  {l.tier && (
                    <span className="px-1.5 py-0.2 rounded font-bold text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-500/30">
                      {l.tier === 'tier1' ? 'Tier 1' : l.tier === 'tier2' ? 'Tier 2' : l.tier === 'tier3' ? 'Tier 3' : l.tier === 'combo' ? `Combo${l.combo ? `: ${l.combo}` : ''}` : 'Custom'}
                    </span>
                  )}
                  <span className="text-purple-300 font-semibold">{l.model}</span>
                  {l.subAgent && <span className="text-indigo-400">🤖 [{l.subAgent}]</span>}
                  {l.accountName && <span className="text-amber-300 text-[11px]">🔑 {l.accountName}</span>}
                  <span className="text-slate-500 text-[11px]">{(l.ms / 1000).toFixed(2)}s</span>
                  {l.rtkSavedTokens ? (
                    <span className="text-emerald-400 text-[11px]">⚡ RTK -{l.rtkSavedTokens}t</span>
                  ) : null}
                  {l.rotatedFrom && <span className="text-amber-400 text-[11px]">↳ ({l.rotatedFrom})</span>}
                  {l.error && <span className="text-red-400 text-[11px]">ERR: {l.error}</span>}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        /* Bảng danh sách chi tiết các requests */
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
            <input
              className="input h-9 pl-9 text-xs"
              placeholder="Tìm theo model, sub-agent, account hoặc mã lỗi..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {filteredLogs.length === 0 ? (
            <EmptyState icon={Activity} title="Không tìm thấy request nào" description="Thử thay đổi bộ lọc tìm kiếm hoặc thực hiện request mới." />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-700/50">
              <table className="w-full min-w-[880px] text-sm">
                <thead>
                  <tr>
                    <th className={th}>Thời gian</th>
                    <th className={th}>Model / Sub-Agent</th>
                    <th className={th}>Tài khoản xoay vòng</th>
                    <th className={th}>Nguồn</th>
                    <th className={th}>Kết quả</th>
                    <th className={cn(th, 'text-right')}>Thời gian</th>
                    <th className={cn(th, 'text-right')}>Token vào/ra</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map((l, i) => (
                    <tr key={`${l.at}-${i}`} className={tr}>
                      <td className={cn(td, 'text-xs text-slate-400 whitespace-nowrap')}>{formatRelative(l.at)}</td>
                      <td className={cn(td, 'max-w-[320px]')}>
                        <div className="flex items-center gap-2">
                          <ProviderLogo id={l.subAgent ? 'agent' : (l.provider || l.model)} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="mono truncate font-semibold text-slate-100">{l.model}</span>
                              {l.tier && (
                                <span className="rounded bg-indigo-950 px-1.5 py-0.2 text-[10px] font-bold text-indigo-300 border border-indigo-500/30">
                                  {l.tier === 'tier1' ? 'Tier 1' : l.tier === 'tier2' ? 'Tier 2' : l.tier === 'tier3' ? 'Tier 3' : l.tier === 'combo' ? `Combo${l.combo ? `: ${l.combo}` : ''}` : 'Custom'}
                                </span>
                              )}
                              {l.subAgent && <Badge tone="blue" className="text-[10px]">🤖 {l.subAgent}</Badge>}
                            </div>
                            {l.fallbackFrom && <div className="text-xs text-amber-300">dự phòng cho {l.fallbackFrom}</div>}
                            {l.error && <div className="truncate text-xs text-red-300" title={l.error}>{l.error}</div>}
                          </div>
                        </div>
                      </td>
                      <td className={cn(td, 'text-xs')}>
                        {l.accountName ? (
                          <div className="space-y-0.5">
                            <span className="mono font-semibold text-purple-300">{l.accountName}</span>
                            {l.rotatedFrom && (
                              <div className="text-[10px] text-amber-400 flex items-center gap-1">
                                <RotateCw className="size-2.5" />
                                <span>{l.rotatedFrom}</span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className={td}>
                        <Badge>{l.source === 'api' ? 'API' : l.source === 'agent' ? 'Sub-Agent' : 'Playground'}</Badge> {l.stream && <Badge tone="blue">stream</Badge>}
                      </td>
                      <td className={td}>
                        <Badge tone={l.status >= 200 && l.status < 300 ? 'green' : 'red'}>{l.status}</Badge>
                      </td>
                      <td className={cn(td, 'mono text-right text-slate-300')}>{(l.ms / 1000).toFixed(2)}s</td>
                      <td className={cn(td, 'mono text-right text-slate-400')}>
                        {l.promptTokens !== null ? `${l.promptTokens} / ${l.completionTokens ?? 0}` : '—'}
                        {typeof l.costUsd === 'number' && l.costUsd > 0 && (
                          <div className="text-[10px] text-amber-300 font-sans">
                            ${l.costUsd.toFixed(5)}
                          </div>
                        )}
                        {Boolean(l.rtkSavedTokens) && (
                          <div className="text-[10px] text-emerald-400 font-sans">
                            ⚡ -{l.rtkSavedTokens} RTK
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Quản lý Cấp phát API Keys (Developer Keys)

function getExpiryInfo(expiresAt: string | null, now = Date.now()): { label: string; fullCountdown: string; tone: 'green' | 'amber' | 'red' | 'blue'; isExpired: boolean } {
  if (!expiresAt) {
    return {
      label: 'Vĩnh viễn',
      fullCountdown: 'Khóa API vĩnh viễn (không bao giờ hết hạn)',
      tone: 'blue',
      isExpired: false,
    };
  }
  const target = new Date(expiresAt).getTime();
  const diffSec = Math.floor((target - now) / 1000);
  const isExpired = diffSec <= 0;
  const absSec = Math.abs(diffSec);
  const d = Math.floor(absSec / 86400);
  const h = Math.floor((absSec % 86400) / 3600);
  const m = Math.floor((absSec % 3600) / 60);
  const s = absSec % 60;

  const fullCountdown = isExpired
    ? `API Key đã hết hạn cách đây: ${d} ngày ${txaformat.pad2(h)} giờ ${txaformat.pad2(m)} phút ${txaformat.pad2(s)} giây (Thời điểm: ${txaformat.datetime(expiresAt)})`
    : `Thời gian sử dụng còn lại: ${d} ngày ${txaformat.pad2(h)} giờ ${txaformat.pad2(m)} phút ${txaformat.pad2(s)} giây (Hết hạn lúc: ${txaformat.datetime(expiresAt)})`;

  if (isExpired) {
    return { label: `Hết hạn (${txaformat.datetime(expiresAt, false)})`, fullCountdown, tone: 'red', isExpired: true };
  }
  if (d <= 3) {
    return { label: `Còn ${d} ngày ${txaformat.pad2(h)}h (${txaformat.datetime(expiresAt, false)})`, fullCountdown, tone: 'amber', isExpired: false };
  }
  return { label: `Còn ${d} ngày (${txaformat.datetime(expiresAt, false)})`, fullCountdown, tone: 'green', isExpired: false };
}

function ApiKeysTab({
  keys,
  reloadKeys,
  createModalOpen,
  setCreateModalOpen,
  defaultKey = '',
}: {
  keys: GatewayApiKeyView[];
  reloadKeys: () => void;
  createModalOpen: boolean;
  setCreateModalOpen: (open: boolean) => void;
  defaultKey?: string;
}) {
  const { toast, confirm } = useFeedback();
  const { tunnel } = usePanel();
  const now = useNow(1000); // Cập nhật realtime từng giây
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);

  // Form state tạo key
  const [name, setName] = useState('');
  const [expiryOption, setExpiryOption] = useState<'never' | '1' | '3' | '7' | '14' | '30' | '60' | '90' | '180' | '365' | 'days' | 'custom'>('never');
  const [customDays, setCustomDays] = useState('14');
  const [customDate, setCustomDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const base = `${tunnel?.status === 'online' && tunnel.url ? tunnel.url : window.location.origin}/zen/v1`;
  const dockerBase = 'http://host.docker.internal:8000/zen/v1';

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      let expiresInDays: number | null = null;
      let customExpiresAt: string | null = null;

      if (expiryOption === 'custom') {
        if (!customDate || new Date(customDate).getTime() <= Date.now()) {
          toast('Vui lòng chọn ngày giờ hết hạn ở tương lai', 'error');
          setSubmitting(false);
          return;
        }
        customExpiresAt = new Date(customDate).toISOString();
      } else if (expiryOption === 'days') {
        const d = Number(customDays);
        if (!Number.isFinite(d) || d < 1 || d > 3650) {
          toast('Số ngày phải từ 1 đến 3650', 'error');
          setSubmitting(false);
          return;
        }
        expiresInDays = d;
      } else if (expiryOption !== 'never') {
        expiresInDays = parseInt(expiryOption, 10);
      }

      const res = await post<{ key: string; info: GatewayApiKeyView }>('/api/ai/gateway/keys', {
        name: name.trim() || undefined,
        expiresInDays,
        customExpiresAt,
      });

      // Mở modal hiển thị secret key (chỉ hiện 1 lần)
      setCreatedSecret(res.key);
      setCreateModalOpen(false);
      setName('');
      setExpiryOption('never');
      setCustomDate('');
      reloadKeys();
      toast('Đã tạo API Key thành công!', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopySecret = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
    } catch {
      const area = document.createElement('textarea');
      area.value = secret;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setCopiedKey(true);
    toast('Đã sao chép API Key vào clipboard!', 'success');
    setTimeout(() => setCopiedKey(false), 3000);
  };

  const handleToggle = async (key: GatewayApiKeyView) => {
    try {
      await put(`/api/ai/gateway/keys/${key.id}`, { enabled: !key.enabled });
      reloadKeys();
      toast(key.enabled ? `Đã tạm dừng API Key "${key.name}"` : `Đã kích hoạt API Key "${key.name}"`, 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleDelete = (key: GatewayApiKeyView) => {
    if (key.id === 'key_default') {
      toast('Khóa mặc định (Default Gateway Key) không thể xoá!', 'error');
      return;
    }
    void confirm({
      title: 'Xóa & Thu hồi API Key',
      message: `Bạn có chắc chắn muốn thu hồi API Key "${key.name}"?\nMọi ứng dụng (n8n, Dify, Bot AI...) đang dùng key này sẽ bị ngắt kết nối ngay lập tức!`,
      danger: true,
      confirmLabel: 'Thu hồi key',
    }).then(async (yes) => {
      if (!yes) return;
      await del(`/api/ai/gateway/keys/${key.id}`);
      reloadKeys();
      toast(`Đã thu hồi API Key "${key.name}"`, 'success');
    });
  };

  const sampleContent = 'Xin chào ZenPanel AI Gateway! Hãy kiểm tra hệ thống và cho tôi 1 lời khuyên tối ưu máy chủ VPS ngắn gọn.';
  const effectiveKey = defaultKey || '<API_KEY_CỦA_BẠN>';
  const curlCommand = `curl ${base}/chat/completions \\
  -H "Authorization: Bearer ${effectiveKey}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "auto",
    "messages": [{"role": "user", "content": "${sampleContent}"}]
  }'`;

  const handleCopyCurl = async () => {
    try {
      await navigator.clipboard.writeText(curlCommand);
    } catch {
      const area = document.createElement('textarea');
      area.value = curlCommand;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setCopiedCurl(true);
    toast('Đã sao chép cURL (đã tự điền Default API Key và câu lệnh mẫu)!', 'success');
    setTimeout(() => setCopiedCurl(false), 2500);
  };

  const activeKeysCount = keys.filter((k) => k.enabled && !getExpiryInfo(k.expiresAt, now).isExpired).length;

  return (
    <div className="space-y-4">
      {/* Banner & Nút Tạo Key */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-500/30 bg-gradient-to-r from-indigo-950/50 via-slate-900 to-purple-950/40 p-4 shadow-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-extrabold text-white">Quản lý Cấp phát API Keys</h3>
            <Badge tone="blue" className="text-xs">Format: tzp_live_*</Badge>
          </div>
          <p className="text-xs text-slate-300">
            Tạo và phân bổ API Key riêng biệt cho từng website, workflow n8n, AI Agent hoặc ứng dụng ngoài. Đặt hạn dùng và thu hồi bất kỳ lúc nào.
          </p>
        </div>
        <Button
          onClick={() => setCreateModalOpen(true)}
          icon={Plus}
          className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold shadow-lg shadow-indigo-900/50"
        >
          Tạo API Key mới
        </Button>
      </div>

      {/* Thẻ thống kê */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Tổng số API Keys', String(keys.length), 'khóa đã được cấp'],
          ['Đang hoạt động', String(activeKeysCount), 'sẵn sàng xác thực'],
          ['Khóa vĩnh viễn', String(keys.filter((k) => !k.expiresAt).length), 'không hết hạn'],
          ['Khóa có thời hạn', String(keys.filter((k) => k.expiresAt).length), 'tự động hết hạn khi tới ngày'],
        ].map(([label, val, sub]) => (
          <div key={label} className="glass p-3.5">
            <div className="text-xs text-slate-400">{label}</div>
            <div className="mono text-lg font-black text-white mt-0.5">{val}</div>
            <div className="text-[11px] text-slate-500">{sub}</div>
          </div>
        ))}
      </div>

      {/* Bảng danh sách Keys */}
      <Card
        title={`Danh sách API Keys (${keys.length})`}
        icon={KeyRound}
        actions={
          <div className="flex items-center gap-2">
            <Button size="xs" variant="ghost" icon={RefreshCw} onClick={reloadKeys}>
              Làm mới
            </Button>
            <Button size="xs" icon={Plus} onClick={() => setCreateModalOpen(true)} className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold">
              Tạo key mới
            </Button>
          </div>
        }
      >
        {keys.length === 0 ? (
          <EmptyState
            icon={KeyRound}
            title="Chưa có API Key nào"
            description="Tạo API Key đầu tiên để kết nối n8n, Dify, Flowise, hoặc AI Agent từ website ngoài vào ZenPanel."
            action={<Button icon={Plus} onClick={() => setCreateModalOpen(true)}>Tạo API Key mới</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className={tr}>
                  <th className={th}>Tên Khóa</th>
                  <th className={th}>Mã Khóa (Secret)</th>
                  <th className={th}>Hạn sử dụng</th>
                  <th className={th}>Lần dùng cuối</th>
                  <th className={th}>Ngày tạo</th>
                  <th className={th}>Trạng thái</th>
                  <th className={cn(th, 'text-right')}>Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {keys.map((k) => {
                  const expiry = getExpiryInfo(k.expiresAt, now);
                  return (
                    <tr key={k.id} className="hover:bg-slate-900/40 transition">
                      <td className={cn(td, 'font-semibold text-white')}>
                        <div className="flex items-center gap-2">
                          <span>{k.name}</span>
                          {k.id === 'key_default' && (
                            <Badge tone="blue" className="text-[10px]">Mặc định</Badge>
                          )}
                        </div>
                      </td>
                      <td className={td}>
                        <div className="mono flex items-center gap-1.5 text-slate-300 bg-black/40 px-2 py-1 rounded border border-slate-800 max-w-fit">
                          <span>{k.masked}</span>
                        </div>
                      </td>
                      <td className={td}>
                        <div data-tip={expiry.fullCountdown} className="inline-block cursor-default">
                          <Badge tone={expiry.tone} className="text-[11px] font-medium transition hover:scale-105">
                            {expiry.label}
                          </Badge>
                        </div>
                      </td>
                      <td className={cn(td, 'text-slate-400')}>
                        {k.lastUsedAt ? formatRelative(k.lastUsedAt) : 'Chưa sử dụng'}
                      </td>
                      <td className={cn(td, 'text-slate-400')}>
                        {new Date(k.createdAt).toLocaleDateString('vi-VN')}
                      </td>
                      <td className={td}>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <Toggle checked={k.enabled} onChange={() => void handleToggle(k)} />
                          <span className={k.enabled ? 'text-emerald-400 font-medium' : 'text-slate-500'}>
                            {k.enabled ? (expiry.isExpired ? 'Hết hạn' : 'Đang bật') : 'Đã tắt'}
                          </span>
                        </label>
                      </td>
                      <td className={cn(td, 'text-right')}>
                        {k.id === 'key_default' ? (
                          <div
                            className="inline-block"
                            data-tip="Khóa mặc định (Default Gateway Key) không thể xoá để đảm bảo hệ thống và các dịch vụ cốt lõi không bị mất kết nối"
                          >
                            <button
                              type="button"
                              disabled
                              className="inline-flex size-8 items-center justify-center rounded-lg text-slate-600 opacity-25 cursor-not-allowed transition"
                              aria-label="Khóa mặc định không thể xóa"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        ) : (
                          <IconButton
                            icon={Trash2}
                            className="text-red-400 hover:text-red-300"
                            onClick={() => handleDelete(k)}
                            title="Thu hồi / Xóa API Key này"
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Card Hướng dẫn tích hợp Endpoint AI Gateway */}
      <Card title="Hướng dẫn sử dụng Endpoint AI Gateway với API Key" icon={Route}>
        <div className="space-y-3 text-xs text-slate-300">
          <Notice tone="blue">
            Bất kỳ AI Agent nào (n8n, Flowise, Dify, AutoGPT, Chatbot website...) chỉ cần cấu hình 2 thông tin: <strong>Base URL</strong> và <strong>API Key</strong> là có thể sử dụng toàn bộ sức mạnh của các model và Sub-Agents trong ZenPanel.
          </Notice>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-slate-700 bg-slate-950/70 p-3 space-y-2">
              <div className="font-bold text-white flex items-center justify-between">
                <span>1. Base URL (Public / Mạng ngoài / Cloud):</span>
                <CopyButton value={base} label="Sao chép" />
              </div>
              <div className="mono rounded bg-black/60 p-2 text-indigo-300 break-all select-all">
                {base}
              </div>
              <p className="text-[11px] text-slate-400">
                Dùng khi AI Agent hoặc website nằm ở máy tính khác, hoặc qua mạng Internet.
              </p>
            </div>

            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-3 space-y-2">
              <div className="font-bold text-emerald-300 flex items-center justify-between">
                <span>2. Base URL Docker Internal (n8n, Dify trên cùng VPS):</span>
                <CopyButton value={dockerBase} label="Sao chép" />
              </div>
              <div className="mono rounded bg-black/60 p-2 text-emerald-300 break-all select-all">
                {dockerBase}
              </div>
              <p className="text-[11px] text-slate-400">
                Khuyên dùng tối ưu tốc độ, kết nối trực tiếp trong mạng nội bộ Docker.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-black/60 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
              <div className="font-bold text-white flex items-center gap-2">
                <span>Cách gọi API chuẩn OpenAI:</span>
                {defaultKey ? (
                  <Badge tone="green" className="text-[10px]">
                    Sẵn sàng Default Key
                  </Badge>
                ) : null}
              </div>
              <button
                type="button"
                onClick={handleCopyCurl}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer',
                  copiedCurl
                    ? 'bg-emerald-600 text-white shadow-emerald-900/50 scale-105'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-900/40 hover:scale-105'
                )}
                data-tip="Sao chép câu lệnh cURL (tự động điền sẵn Default API Key & câu lệnh mẫu có thể chạy ngay)"
              >
                {copiedCurl ? <Check className="size-3.5 animate-bounce" /> : <Copy className="size-3.5" />}
                <span>{copiedCurl ? 'Đã sao chép cURL!' : 'Sao chép mã nhanh'}</span>
              </button>
            </div>
            <pre className="mono overflow-x-auto text-emerald-300 text-[11px] leading-relaxed p-2.5 rounded-lg bg-black/40 border border-slate-800/80">
              {curlCommand}
            </pre>
            <p className="text-[11px] text-slate-400">
              * Thay <code className="text-indigo-300">auto</code> bằng bất kỳ model nào: <code className="text-white">gemini/gemini-3.5-flash-lite</code>, <code className="text-white">anthropic/claude-3-7-sonnet</code>, <code className="text-white">openai/gpt-4o</code> hoặc Sub-Agent <code className="text-purple-300">agent/tên_agent</code>.
            </p>
          </div>
        </div>
      </Card>

      {/* MODAL 1: TẠO API KEY MỚI */}
      <Modal
        open={createModalOpen}
        title="Tạo API Key Mới Cho ZenPanel AI Gateway"
        onClose={() => !submitting && setCreateModalOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <Notice tone="blue">
            Khóa API mới sẽ được tạo với định dạng chuẩn <code className="mono font-bold">tzp_live_...</code>. Bạn có thể chọn thời hạn tự động hết hạn cho khóa này.
          </Notice>

          <Field label="Tên API Key (Gợi nhớ mục đích sử dụng)">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: n8n Production Workflow, Dify Chatbot, Webhook CSKH..."
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              autoFocus
            />
          </Field>

          <div className="space-y-2">
            <label className="font-semibold text-slate-200">Thời hạn sử dụng (Expiration)</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                { id: 'never', label: 'Vĩnh viễn', sub: 'Không bao giờ hết hạn' },
                { id: '1', label: '24 giờ', sub: 'Dùng thử' },
                { id: '3', label: '3 ngày', sub: 'Ngắn hạn' },
                { id: '7', label: '7 ngày', sub: 'Thử nghiệm ngắn hạn' },
                { id: '14', label: '14 ngày', sub: '2 tuần' },
                { id: '30', label: '30 ngày', sub: 'Khuyên dùng' },
                { id: '60', label: '60 ngày', sub: '2 tháng' },
                { id: '90', label: '90 ngày', sub: '3 tháng' },
                { id: '180', label: '180 ngày', sub: '6 tháng' },
                { id: '365', label: '1 năm', sub: '365 ngày' },
                { id: 'days', label: 'Số ngày...', sub: 'Tự nhập 1 - 3650' },
                { id: 'custom', label: 'Ngày giờ...', sub: 'Chọn thời điểm cụ thể' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExpiryOption(opt.id as typeof expiryOption)}
                  className={cn(
                    'flex flex-col items-start p-2.5 rounded-xl border text-left transition cursor-pointer',
                    expiryOption === opt.id
                      ? 'border-indigo-500 bg-indigo-950/60 ring-2 ring-indigo-500/30'
                      : 'border-slate-800 bg-slate-900/60 hover:border-slate-700 text-slate-400'
                  )}
                >
                  <span className={cn('font-bold text-xs', expiryOption === opt.id ? 'text-white' : 'text-slate-300')}>
                    {opt.label}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5">{opt.sub}</span>
                </button>
              ))}
            </div>

            {expiryOption === 'days' && (
              <div className="mt-2.5 space-y-1">
                <label className="text-[11px] text-slate-400">Số ngày sử dụng:</label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={customDays}
                  onChange={(e) => setCustomDays(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            {expiryOption === 'custom' && (
              <div className="mt-2.5 space-y-1">
                <label className="text-[11px] text-slate-400">Chọn ngày giờ hết hạn:</label>
                <input
                  type="datetime-local"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  required
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setCreateModalOpen(false)} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" icon={Plus} disabled={submitting} className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold">
              {submitting ? 'Đang tạo...' : 'Tạo API Key'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL 2: HIỂN THỊ SECRET KEY MỚI (CHỈ HIỆN 1 LẦN DUY NHẤT) */}
      <Modal
        open={Boolean(createdSecret)}
        title="🎉 API Key Đã Được Tạo Thành Công!"
        onClose={() => setCreatedSecret(null)}
      >
        <div className="space-y-4 text-xs">
          {/* Cảnh báo bảo mật quan trọng */}
          <div className="rounded-xl border border-amber-500/50 bg-amber-950/40 p-3.5 space-y-1.5 text-amber-200">
            <div className="flex items-center gap-2 font-bold text-sm text-amber-300">
              <span>⚠️ LƯU Ý BẢO MẬT: CHỈ HIỂN THỊ 1 LẦN DUY NHẤT</span>
            </div>
            <p className="text-xs leading-relaxed text-amber-200/90">
              Vì lý do an toàn bảo mật, bạn chỉ có thể <strong>xem và sao chép mã khóa này MỘT LẦN DUY NHẤT</strong> tại đây. Sau khi đóng cửa sổ này, hệ thống sẽ tự động che giấu mã khóa và bạn sẽ không thể xem lại được nữa!
            </p>
          </div>

          {/* Ô Secret Key to rõ */}
          <div className="space-y-2">
            <label className="font-semibold text-slate-200 text-xs">Mã API Key bí mật của bạn:</label>
            <div className="relative rounded-2xl border-2 border-indigo-500/70 bg-black/90 p-3.5 shadow-2xl space-y-3">
              <div className="mono break-all text-xs sm:text-sm font-bold text-emerald-300 select-all leading-relaxed p-1">
                {createdSecret}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => createdSecret && void handleCopySecret(createdSecret)}
                  className={cn(
                    'inline-flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs shadow-lg transition cursor-pointer',
                    copiedKey
                      ? 'bg-emerald-600 text-white'
                      : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-900/50'
                  )}
                >
                  {copiedKey ? <Check className="size-4" /> : <Copy className="size-4" />}
                  <span>{copiedKey ? 'Đã sao chép vào Clipboard!' : 'Sao chép API Key'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Cách sử dụng nhanh */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-1.5 text-slate-300">
            <div className="font-semibold text-white">Cách cấu hình vào n8n, Flowise, Dify hoặc SDK:</div>
            <div className="text-[11px] space-y-1 text-slate-400">
              <div>• <strong>Base URL:</strong> <code className="text-indigo-300">{base}</code></div>
              <div>• <strong>API Key:</strong> <code className="text-emerald-300">{createdSecret ? `${createdSecret.slice(0, 18)}...` : ''}</code></div>
              <div>• <strong>Authorization Header:</strong> <code className="text-indigo-300">Bearer {createdSecret ? `${createdSecret.slice(0, 18)}...` : ''}</code></div>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <Button
              onClick={() => setCreatedSecret(null)}
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-6 py-2.5 rounded-xl shadow-lg"
            >
              Tôi đã sao chép và lưu khóa an toàn (Hoàn tất)
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ------------------------------------------------------------------ Tổng quan

function OverviewTab({
  gateway,
  saveGateway,
  providers,
  models,
  keys,
  onOpenCreateKey,
  onSwitchToKeysTab,
  onSwitchTab,
}: {
  gateway: GatewaySettings;
  saveGateway: (patch: Partial<GatewaySettings>, msg: string) => Promise<void>;
  providers: AiProvider[];
  models: AiModel[];
  keys: GatewayApiKeyView[];
  onOpenCreateKey: () => void;
  onSwitchToKeysTab: () => void;
  onSwitchTab: (tab: TabId) => void;
}) {
  const { tunnel } = usePanel();
  const { host: publicHost, rawIp } = usePublicHost();
  const logs = useApi<GatewayLog[]>('/api/ai/gateway/logs', 15000);
  const orConfigured = providers.some((p) => p.id === 'openrouter' && p.configured);
  const orStatus = useApi<OpenRouterStatus>(orConfigured ? '/api/ai/openrouter/status' : null);
  const [integrationTab, setIntegrationTab] = useState<'postman' | 'claude' | 'cursor' | 'cline' | 'openwebui' | 'dify' | 'n8n' | 'aider' | 'curl' | 'python' | 'node'>('postman');

  // Tính toán các loại Base URL chính xác theo cổng và mạng
  const currentPort = window.location.port || (window.location.protocol === 'https:' ? '443' : '80') || '2083';
  const hostname = window.location.hostname;
  const isTunnelOrigin = hostname.includes('trycloudflare.com');
  const resolvedIp = rawIp || (publicHost && !publicHost.includes('<') ? publicHost : null);
  const directOrigin = isTunnelOrigin
    ? (resolvedIp ? `http://${resolvedIp}:${currentPort}` : `http://<IP_VPS_CỦA_BẠN>:${currentPort}`)
    : window.location.origin;

  const directBase = `${directOrigin}/zen/v1`;
  const dockerLinuxBase = `http://172.17.0.1:${currentPort}/zen/v1`;
  const dockerWinBase = `http://host.docker.internal:${currentPort}/zen/v1`;
  const dockerBase = dockerLinuxBase;
  const tunnelBase = tunnel?.status === 'online' && tunnel.url ? `${tunnel.url}/zen/v1` : null;

  const [customHost, setCustomHost] = useState<string>(() => localStorage.getItem('zen_gateway_custom_host') || '');
  const handleCustomHostChange = (val: string) => {
    setCustomHost(val);
    localStorage.setItem('zen_gateway_custom_host', val);
  };
  const customBase = customHost
    ? `${customHost.startsWith('http://') || customHost.startsWith('https://') ? customHost : `http://${customHost}`}${customHost.endsWith('/zen/v1') ? '' : '/zen/v1'}`
    : directBase;

  const [urlMode, setUrlMode] = useState<'direct' | 'docker' | 'custom' | 'tunnel'>(isTunnelOrigin && tunnelBase ? 'tunnel' : 'direct');
  const base = urlMode === 'docker' ? dockerLinuxBase : urlMode === 'custom' ? customBase : urlMode === 'tunnel' && tunnelBase ? tunnelBase : directBase;

  const model = gateway.tier1Model || gateway.defaultModel || 'auto';
  const day = (logs.data ?? []).filter((l) => Date.now() - new Date(l.at).getTime() < 86_400_000);
  const ok = day.filter((l) => l.status >= 200 && l.status < 300).length;
  const tokens = day.reduce((s, l) => s + (l.promptTokens ?? 0) + (l.completionTokens ?? 0), 0);
  const rtkSavedTotal = day.reduce((s, l) => s + (l.rtkSavedTokens ?? 0), 0);
  const top = Object.entries(day.reduce<Record<string, number>>((acc, l) => ({ ...acc, [l.model]: (acc[l.model] ?? 0) + 1 }), {}))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const connected = providers.filter((p) => p.configured).length;
  const totalAccounts = providers.reduce((sum, p) => sum + (p.totalAccounts ?? (p.configured ? 1 : 0)), 0);
  const cost24h = day.reduce((s, l) => s + (l.costUsd ?? 0), 0);
  const freeModels = models.filter((m) => (m.pricing && m.pricing.prompt === 0 && m.pricing.completion === 0) || m.id.endsWith(':free'));
  const tier1Resolved = gateway.tier1Model || gateway.defaultModel || null;
  const tier2Resolved = gateway.tier2Model || gateway.fallbacks[0] || null;
  const tier3Resolved = gateway.tier3Model || gateway.fallbacks[1] || null;

  const activeKeyStr = keys[0]?.masked ? '<API_KEY_CỦA_BẠN>' : gateway.apiKey;

  const integrations = {
    postman: {
      name: 'Postman & API',
      badge: '1-Click Import',
      desc: 'Import Collection đầy đủ vào Postman để test Auto Routing & Set nhanh Model Default/Fallback trực tiếp từ xa mà không cần vào Dashboard.',
      code: `=== BƯỚC 1: IMPORT 1-CLICK VÀO POSTMAN ===
1. Mở Postman -> Bấm nút "Import" (góc trên bên trái).
2. Dán đường link sau vào ô Import URL:
   ${base}/postman.json
(Postman sẽ tự động import toàn bộ 9 Request kèm biến môi trường {{baseUrl}} và {{apiKey}})

=== BƯỚC 2: TRA CỨU HƯỚNG DẪN TỰ ĐỘNG CHO AI AGENT (KHÔNG CẦN TOKEN) ===
GET ${base}/guide
(Trả về toàn bộ danh sách endpoint, model aliases: auto, tier1, tier2, tier3)

=== BƯỚC 3: TEST CHAT VỚI AUTO-ROUTING 3 TẦNG ===
POST ${base}/chat/completions
Header:
  Authorization: Bearer ${activeKeyStr}
  Content-Type: application/json
Body:
{
  "model": "auto",
  "messages": [{"role": "user", "content": "Xin chào ZenPanel AI Gateway!"}],
  "stream": false
}

=== BƯỚC 4: SET NHANH MODEL MỚI TỨC THÌ (THAY THẾ MODEL HIỆN TẠI QUA POSTMAN) ===
Khi test thấy 1 model mới trả về mã 200 ngon lành, gọi ngay lệnh này để set làm Default / Fallback:
POST ${base}/config
Header:
  Authorization: Bearer ${activeKeyStr}
  Content-Type: application/json
Body:
{
  "model": "gemini-3.5-flash-lite",
  "tier1Model": "gemini-3.5-flash-lite",
  "tier2Model": "openai/gpt-4o-mini",
  "fallbacks": ["openai/gpt-4o-mini"]
}
=> Gateway sẽ lưu và áp dụng ngay lập tức cho toàn bộ các ứng dụng bên ngoài!`,
    },
    claude: {
      name: 'Claude Code',
      badge: 'CLI Agent',
      desc: 'Công cụ lập trình terminal mới nhất từ Anthropic. Hỗ trợ đầy đủ định tuyến 3 Tầng & RTK Token Saver.',
      code: `# 1. Thiết lập biến môi trường trỏ về ZenPanel AI Gateway
export ANTHROPIC_BASE_URL="${base}"
export ANTHROPIC_API_KEY="${activeKeyStr}"

# 2. Khởi chạy Claude Code với Model Tier 1 hoặc auto
claude --model tier1

# Mẹo: Claude Code nén output terminal tự động qua RTK Token Saver của ZenPanel!`,
    },
    cursor: {
      name: 'Cursor IDE',
      badge: 'AI IDE',
      desc: 'Cấu hình Cursor dùng chung 1 Base URL duy nhất, tự failover sang Tier 2 khi Tier 1 hết hạn ngạch.',
      code: `// Trong Cursor Settings -> Models -> OpenAI API:
OpenAI API Key: ${activeKeyStr}
Override OpenAI Base URL: ${base}

// Thêm các custom model IDs trong ô "Add Model":
- tier1                       (Tự động gọi model chính cao cấp)
- tier2                       (Model tốc độ cao giá rẻ: Flash Lite / DeepSeek)
- tier3                       (Tầng miễn phí cứu cánh)
- auto                        (Định tuyến thông minh)`,
    },
    cline: {
      name: 'Cline / Roo Code',
      badge: 'VS Code Extension',
      desc: 'Autonomous coding agent trong Visual Studio Code. Không lo bị dừng code giữa chừng khi gặp 429.',
      code: `// Cấu hình trong Cline Settings:
API Provider: OpenAI Compatible
Base URL: ${base}
API Key: ${activeKeyStr}
Model ID: tier1 (hoặc: auto / gemini/gemini-3.5-flash-lite)

// Tính năng RTK Token Saver của ZenPanel giúp giảm 30%-60% token terminal / file diff cho Cline!`,
    },
    openwebui: {
      name: 'Open WebUI',
      badge: 'Web UI',
      desc: 'Giao diện web chat ChatGPT tự host cực đẹp. Kết nối siêu tốc qua Docker nội bộ hoặc VPS IP.',
      code: `# Chạy Open WebUI bằng Docker kết nối tới ZenPanel AI Gateway:
docker run -d -p 3000:8080 \\
  -e OPENAI_API_BASE_URL="${dockerBase}" \\
  -e OPENAI_API_KEY="${activeKeyStr}" \\
  -v open-webui:/app/backend/data \\
  --name open-webui \\
  --restart always \\
  ghcr.io/open-webui/open-webui:main

# Lưu ý: Các model auto, tier1, tier2, tier3 đã được ZenPanel đưa sẵn vào danh sách /models, bạn chỉ cần chọn trong dropdown!`,
    },
    dify: {
      name: 'Dify & FastGPT',
      badge: 'LLMOps',
      desc: 'Nền tảng tạo AI App & RAG Workflows. Kết nối dễ dàng theo chuẩn OpenAI API-compatible.',
      code: `=== CẤU HÌNH TRONG DIFY (Settings -> Model Provider -> OpenAI-API-compatible) ===

1. Provider: OpenAI-API-compatible
2. Model Name: auto (hoặc tier1, tier2, tier3, gemini-3.5-flash-lite)
3. Server URL (Base URL):
   ${dockerBase}  (Khuyên dùng nếu Dify chạy Docker cùng VPS)
   ${base}        (Nếu Dify chạy ở máy chủ khác)
4. API Key:
   ${activeKeyStr}`,
    },
    aider: {
      name: 'Aider / Codex',
      badge: 'Pair Programming',
      desc: 'Công cụ CLI pair programming nổi tiếng trên terminal.',
      code: `# Chạy Aider qua ZenPanel AI Gateway
aider \\
  --openai-api-base "${base}" \\
  --openai-api-key "${activeKeyStr}" \\
  --model "openai/tier1"`,
    },
    n8n: {
      name: 'n8n Workflow',
      badge: 'Automation',
      desc: 'Tự động hóa workflow AI. Dùng Base URL Docker nội bộ để đạt tốc độ phản hồi cực nhanh dưới 1ms.',
      code: `=== THIẾT LẬP N8N & DIFY VỚI ZENPANEL AI GATEWAY ===

1. Base URL (Khuyên dùng nội bộ Docker):
   ${dockerBase}
   (Nếu gọi từ xa qua internet: ${base})

2. API Key:
   ${activeKeyStr} (hoặc tạo key mới tại tab "Cấp phát API Keys")

3. Model Name:
   - auto (ZenPanel tự động phân luồng)
   - tier1 (Model mạnh nhất)
   - tier2 (Model tiết kiệm)
   - agent/coder (Sub-Agent chuyên gia của bạn)`,
    },
    curl: {
      name: 'cURL',
      badge: 'REST API',
      desc: 'Gọi trực tiếp qua HTTP/SSE từ bất kỳ ngôn ngữ lập trình nào.',
      code: `curl ${base}/chat/completions \\
  -H "Authorization: Bearer ${activeKeyStr}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${model}",
    "stream": true,
    "messages": [
      {"role": "user", "content": "Xin chào! Kiểm tra hệ thống ZenPanel AI Gateway."}
    ]
  }'`,
    },
    python: {
      name: 'OpenAI Python',
      badge: 'Python SDK',
      desc: 'Thư viện openai-python chính thức, đổi base_url là chạy 100% mượt mà.',
      code: `from openai import OpenAI

client = OpenAI(
    base_url="${base}",
    api_key="${activeKeyStr}"
)

res = client.chat.completions.create(
    model="${model}",
    messages=[{"role": "user", "content": "Phân tích đoạn code sau..."}]
)
print(res.choices[0].message.content)`,
    },
    node: {
      name: 'OpenAI Node.js',
      badge: 'TypeScript / Node',
      desc: 'Thư viện openai npm package chính thức.',
      code: `import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: '${base}',
  apiKey: '${activeKeyStr}',
});

const res = await client.chat.completions.create({
  model: '${model}',
  messages: [{ role: 'user', content: 'Xin chào!' }],
});
console.log(res.choices[0].message.content);`,
    },
  };

  return (
    <div className="space-y-5">
      {/* 4 HERO KPI 9ROUTER CARDS */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: 3-Tier Fallback */}
        <div className="glass p-4 border-indigo-500/30 bg-gradient-to-br from-indigo-950/40 via-slate-900 to-slate-950 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider">Smart 3-Tier Routing</span>
            <span className="flex size-6 items-center justify-center rounded-lg bg-indigo-500/20 text-xs">🔀</span>
          </div>
          <div className="mono text-lg font-black text-white mt-1">Tier 1 ➔ 2 ➔ 3</div>
          <div className="text-[11px] text-slate-400 mt-0.5 truncate">
            {gateway.tier1Model ? `Tier 1: ${gateway.tier1Model}` : 'Tự động phân tầng dự phòng'}
          </div>
        </div>

        {/* Card 2: RTK Token Saver */}
        <div className="glass p-4 border-emerald-500/30 bg-gradient-to-br from-emerald-950/30 via-slate-900 to-slate-950 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">RTK Token Saver</span>
            <span className="flex size-6 items-center justify-center rounded-lg bg-emerald-500/20 text-xs">⚡</span>
          </div>
          <div className="mono text-lg font-black text-emerald-300 mt-1">
            {gateway.rtkEnabled !== false ? 'Đang kích hoạt' : 'Đang tắt'}
          </div>
          <div className="text-[11px] text-emerald-400/80 mt-0.5">
            {rtkSavedTotal > 0 ? `Đã tiết kiệm ${rtkSavedTotal.toLocaleString()} tokens 24h` : 'Nén 20% – 65% token terminal'}
          </div>
        </div>

        {/* Card 3: Multi-Account Rotation */}
        <div className="glass p-4 border-purple-500/30 bg-gradient-to-br from-purple-950/30 via-slate-900 to-slate-950 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">Account Pool</span>
            <span className="flex size-6 items-center justify-center rounded-lg bg-purple-500/20 text-xs">🔄</span>
          </div>
          <div className="mono text-lg font-black text-purple-200 mt-1">
            {totalAccounts} Acc ({gateway.rotationStrategy === 'round-robin' ? 'Round-Robin' : 'Failover'})
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {connected}/{providers.length} nhà cung cấp đã kết nối
          </div>
        </div>

        {/* Card 4: Requests & Traffic */}
        <div className="glass p-4 border-sky-500/30 bg-gradient-to-br from-sky-950/30 via-slate-900 to-slate-950 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-sky-300 uppercase tracking-wider">Traffic 24h</span>
            <span className="flex size-6 items-center justify-center rounded-lg bg-sky-500/20 text-xs">🌐</span>
          </div>
          <div className="mono text-lg font-black text-white mt-1">
            {day.length} Req <span className="text-xs font-normal text-slate-400">({day.length ? Math.round((ok / day.length) * 100) : 100}% OK)</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {tokens.toLocaleString('vi-VN')} tokens {cost24h > 0 ? `· $${cost24h.toFixed(4)}` : 'xử lý'}
          </div>
        </div>
      </div>

      {/* 9ROUTER × OPENROUTER VISUAL ROUTING PIPELINE & CREDITS */}
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="glass space-y-4 border-purple-500/30 bg-gradient-to-br from-slate-950 via-indigo-950/20 to-purple-950/20 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-xl bg-purple-600/25 text-purple-300 ring-1 ring-purple-500/30">
                <Route className="size-4" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-extrabold text-white">9Router Smart Routing Pipeline</h3>
                  <Badge tone={gateway.enabled ? 'green' : 'amber'}>{gateway.enabled ? 'Live' : 'Đang tắt'}</Badge>
                </div>
                <p className="text-[11px] text-slate-400">Luồng xử lý request thực tế: RTK Compressor → Tier 1 → Tier 2 → Tier 3 → Fallbacks</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {freeModels.length > 0 && !gateway.tier3Model && (
                <Button
                  size="xs"
                  variant="soft"
                  icon={Zap}
                  onClick={() => void saveGateway({ tier3Model: freeModels[0].id }, `Đã gán nhanh Tier 3 (Free): ${freeModels[0].id}`)}
                >
                  Gán nhanh Tier 3 (:free)
                </Button>
              )}
              <Button size="xs" variant="ghost" onClick={() => onSwitchTab('routing')}>
                Tuỳ chỉnh Định tuyến →
              </Button>
            </div>
          </div>

          {/* Pipeline Nodes */}
          <div className="grid gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-3">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase text-emerald-300">
                <span>0. RTK Saver</span>
                <span>{gateway.rtkEnabled !== false ? 'ON' : 'OFF'}</span>
              </div>
              <div className="mono mt-1 text-xs font-bold text-white">{rtkSavedTotal > 0 ? `-${rtkSavedTotal.toLocaleString()} tok` : 'Nén ANSI & Log'}</div>
              <div className="mt-1 text-[10px] text-slate-400">{gateway.injectIdentity ? 'Tiêm danh tính: Bật' : 'IDE Clean Prompt'}</div>
            </div>

            {[
              { label: '1. Tier 1 (Primary)', model: tier1Resolved, border: 'border-indigo-500/40 bg-indigo-950/20', badge: 'text-indigo-300' },
              { label: '2. Tier 2 (Workhorse)', model: tier2Resolved, border: 'border-amber-500/40 bg-amber-950/15', badge: 'text-amber-300' },
              { label: '3. Tier 3 (Free Net)', model: tier3Resolved, border: 'border-emerald-500/40 bg-emerald-950/15', badge: 'text-emerald-300' },
            ].map((node) => (
              <div key={node.label} className={cn('rounded-xl border p-3', node.border)}>
                <div className={cn('flex items-center justify-between text-[10px] font-bold uppercase', node.badge)}>
                  <span>{node.label}</span>
                  <span className={cn('size-2 rounded-full', node.model ? 'bg-emerald-400' : 'bg-slate-600')} />
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  {node.model && <ProviderLogo id={node.model} size="sm" />}
                  <span className="mono truncate text-xs font-semibold text-white">{node.model ?? 'Chưa cấu hình'}</span>
                </div>
                <div className="mt-1 truncate text-[10px] text-slate-400">{node.model ? node.model.split('/')[0] : 'Nhảy bước kế tiếp'}</div>
              </div>
            ))}
          </div>

          {/* Provider Pool Health Strip */}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-3">
            <span className="mr-1 text-[11px] font-semibold text-slate-400">Upstreams:</span>
            {providers.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSwitchTab('providers')}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition',
                  p.configured
                    ? p.lastTest?.ok === false
                      ? 'border-rose-500/40 bg-rose-950/20 text-rose-200'
                      : 'border-emerald-500/30 bg-emerald-950/15 text-slate-200 hover:border-emerald-400'
                    : 'border-slate-800 bg-ink-950/40 text-slate-500 hover:text-slate-300',
                )}
              >
                <span className={cn('size-1.5 rounded-full', !p.configured ? 'bg-slate-600' : p.lastTest?.ok === false ? 'bg-rose-400' : 'bg-emerald-400')} />
                <span className="font-semibold">{p.id}</span>
                {p.configured && <span className="mono text-[10px] text-slate-400">{p.activeAccounts ?? 0}/{p.totalAccounts ?? 0}</span>}
              </button>
            ))}
          </div>
        </div>

        {/* OpenRouter Credits & Models Quick Card */}
        <div className="glass flex flex-col justify-between gap-3 border-slate-700/60 bg-ink-950/70 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <ProviderLogo id="openrouter" />
              <div>
                <div className="text-sm font-extrabold text-white">OpenRouter Hub</div>
                <div className="text-[11px] text-slate-400">
                  {orConfigured ? `Sort: ${gateway.openrouterSort ?? 'default'} · ${freeModels.length} :free` : 'Chưa kết nối API Key'}
                </div>
              </div>
            </div>
            <Button size="xs" variant="ghost" onClick={() => onSwitchTab('models')}>
              Kho Model →
            </Button>
          </div>

          {orConfigured && orStatus.data ? (
            <div className="space-y-2 rounded-xl border border-purple-500/25 bg-purple-950/15 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Số dư / Hạn mức:</span>
                <span className="mono font-bold text-emerald-300">
                  {orStatus.data.credits
                    ? `$${orStatus.data.credits.remaining.toFixed(4)} / $${orStatus.data.credits.totalCredits.toFixed(2)}`
                    : orStatus.data.keyInfo?.limitRemaining !== null && orStatus.data.keyInfo?.limitRemaining !== undefined
                      ? `$${orStatus.data.keyInfo.limitRemaining.toFixed(4)}`
                      : 'Không giới hạn'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Tiêu thụ hôm nay / tháng:</span>
                <span className="mono text-slate-200">
                  ${(orStatus.data.keyInfo?.usageDaily ?? 0).toFixed(4)} / ${(orStatus.data.keyInfo?.usageMonthly ?? 0).toFixed(4)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Model :free sẵn sàng:</span>
                <Badge tone="green">{orStatus.data.freeModelsCount} models</Badge>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-black/30 p-3 text-xs text-slate-400">
              Kết nối OpenRouter API Key để xem số dư realtime, chi phí từng request USD và mở kho 200+ model (có lọc `:free`).
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button size="xs" variant="soft" className="flex-1" onClick={() => onSwitchTab('providers')}>
              {orConfigured ? 'Quản lý Upstreams' : 'Kết nối OpenRouter'}
            </Button>
            <Button size="xs" variant="primary" className="flex-1" onClick={() => onSwitchTab('connect')}>
              Combos ({gateway.combos?.length ?? 0})
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* QUICK INTEGRATION CENTER */}
        <Card
          title="⚡ Trung tâm Tích hợp 1-Click (ZenPanel AI Gateway cho Coding Agents & IDE)"
          icon={Route}
          actions={
            <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
              <Toggle checked={gateway.enabled} onChange={(v) => void saveGateway({ enabled: v }, v ? 'Đã bật AI Gateway' : 'Đã tắt AI Gateway')} />
              <span className={gateway.enabled ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                {gateway.enabled ? 'Gateway Đang Bật' : 'Gateway Đang Tắt'}
              </span>
            </label>
          }
        >
          <div className="space-y-4">
            {!gateway.enabled && <Notice tone="amber">Gateway đang tắt: endpoint trả lỗi 503. Bật công tắc ở góc trên để dùng từ app khác.</Notice>}

            {/* MỤC QUẢN LÝ CẤP PHÁT API KEYS CỦA ZENPANEL */}
            <div className="rounded-2xl border-2 border-indigo-500/50 bg-gradient-to-br from-indigo-950/60 via-slate-900 to-slate-950 p-4 shadow-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600/30 text-lg ring-1 ring-indigo-400/40">
                    🔑
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-extrabold text-white">Quản lý Cấp phát API Keys (Gateway Keys)</h4>
                      <Badge tone="blue" className="text-[10px] font-bold uppercase tracking-wider">Format: tzp_live_*</Badge>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Cấp API Key riêng cho Claude Code, Cursor, Cline, n8n. Đặt hạn dùng và thu hồi linh hoạt.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="xs" variant="ghost" onClick={onSwitchToKeysTab} className="text-indigo-300 hover:text-white">
                    Quản lý tất cả ({keys.length}) →
                  </Button>
                  <Button size="xs" icon={Plus} onClick={onOpenCreateKey} className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold">
                    + Tạo API Key mới
                  </Button>
                </div>
              </div>

              {/* Danh sách rút gọn 2 key mới nhất */}
              <div className="space-y-1.5 pt-1">
                {keys.slice(0, 2).map((k) => {
                  const exp = getExpiryInfo(k.expiresAt);
                  return (
                    <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-black/60 p-2.5 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-white truncate">{k.name}</span>
                        <span className="mono text-[11px] text-slate-400">{k.masked}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={exp.tone} className="text-[10px]">{exp.label}</Badge>
                        <Badge tone={k.enabled ? 'green' : 'slate'} className="text-[10px]">
                          {k.enabled ? 'Đang bật' : 'Đã tắt'}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="text-[11px] text-emerald-400 flex items-center gap-2 bg-emerald-950/30 border border-emerald-500/20 rounded-xl px-3 py-2">
                <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
                <span>
                  <b>Muốn cấp key mới?</b> Bấm <b>[+ Tạo API Key mới]</b> để đặt tên, chọn hạn dùng (Vĩnh viễn hoặc theo ngày). Khóa bí mật chỉ hiện 1 lần duy nhất trên modal tạo để bạn sao chép an toàn!
                </span>
              </div>
            </div>

            {/* BASE URL ENDPOINTS - 4 CHẾ ĐỘ TƯƠNG THÍCH MỌI VPS */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-200">Chọn Base URL mẫu cho các hướng dẫn tích hợp bên dưới:</span>
                <div className="flex flex-wrap rounded-lg bg-slate-900 p-0.5 border border-slate-800 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setUrlMode('direct')}
                    className={cn('px-2.5 py-1 rounded font-semibold transition', urlMode === 'direct' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white')}
                  >
                    🌐 Cổng Mở VPS
                  </button>
                  <button
                    type="button"
                    onClick={() => setUrlMode('docker')}
                    className={cn('px-2.5 py-1 rounded font-semibold transition', urlMode === 'docker' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white')}
                  >
                    🐳 Nội Bộ Docker
                  </button>
                  <button
                    type="button"
                    onClick={() => setUrlMode('custom')}
                    className={cn('px-2.5 py-1 rounded font-semibold transition', urlMode === 'custom' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white')}
                  >
                    🔗 Tùy Biến Domain/IP
                  </button>
                  {tunnelBase && (
                    <button
                      type="button"
                      onClick={() => setUrlMode('tunnel')}
                      className={cn('px-2.5 py-1 rounded font-semibold transition', urlMode === 'tunnel' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white')}
                    >
                      ☁️ Cloudflare Tunnel
                    </button>
                  )}
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {/* 1. DIRECT PORT / IP / DOMAIN */}
                <div
                  onClick={() => setUrlMode('direct')}
                  className={cn(
                    'rounded-xl border p-3 cursor-pointer transition flex flex-col justify-between',
                    urlMode === 'direct'
                      ? 'border-indigo-500 bg-indigo-950/40 ring-1 ring-indigo-500/50'
                      : 'border-slate-800 bg-ink-950/60 hover:border-slate-700'
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <span>🌐 Cổng Mở VPS</span>
                      </span>
                      <Badge tone="green" className="text-[9px]">CORS: All (*)</Badge>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-tight">
                      Dành cho app App Store có gán link public/domain & bên ngoài.
                    </p>
                    <div className="flex items-center gap-1 mt-1 pt-1 border-t border-slate-800/80">
                      <span className="mono min-w-0 flex-1 truncate text-indigo-300 font-bold text-xs">{directBase}</span>
                      <CopyButton value={directBase} label="Copy" />
                    </div>
                  </div>
                  <div className="mt-2 text-[10px] text-slate-500">Hỗ trợ alias: <code className="text-slate-300">{directOrigin}/v1</code></div>
                </div>

                {/* 2. DOCKER INTERNAL */}
                <div
                  onClick={() => setUrlMode('docker')}
                  className={cn(
                    'rounded-xl border p-3 cursor-pointer transition flex flex-col justify-between',
                    urlMode === 'docker'
                      ? 'border-emerald-500 bg-emerald-950/40 ring-1 ring-emerald-500/50'
                      : 'border-slate-800 bg-ink-950/60 hover:border-slate-700'
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <span>🐳 Nội Bộ Docker</span>
                      </span>
                      <Badge tone="blue" className="text-[9px]">Dưới 1ms</Badge>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-tight">
                      Dành cho n8n, Open WebUI, Dify chạy cùng VPS.
                    </p>
                    <div className="flex items-center gap-1 mt-1 pt-1 border-t border-slate-800/80">
                      <span className="mono min-w-0 flex-1 truncate text-emerald-300 font-bold text-xs">{dockerLinuxBase}</span>
                      <CopyButton value={dockerLinuxBase} label="Copy" />
                    </div>
                  </div>
                  <div className="mt-2 text-[10px] text-slate-500">Win/Mac Docker: <code className="text-slate-300">{dockerWinBase}</code></div>
                </div>

                {/* 3. CUSTOM DOMAIN / IP */}
                <div
                  onClick={() => setUrlMode('custom')}
                  className={cn(
                    'rounded-xl border p-3 cursor-pointer transition flex flex-col justify-between',
                    urlMode === 'custom'
                      ? 'border-amber-500 bg-amber-950/40 ring-1 ring-amber-500/50'
                      : 'border-slate-800 bg-ink-950/60 hover:border-slate-700'
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <span>🔗 Domain / IP Riêng</span>
                      </span>
                      <Badge tone="amber" className="text-[9px]">Tự định nghĩa</Badge>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-tight">
                      VPS qua Nginx proxy, Cloudflare DNS hoặc IP tĩnh khác.
                    </p>
                    <div className="flex items-center gap-1 mt-1 pt-1 border-t border-slate-800/80">
                      <input
                        type="text"
                        placeholder="api.domain.com:2083"
                        value={customHost}
                        onChange={(e) => handleCustomHostChange(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full rounded bg-slate-900 px-2 py-0.5 text-xs text-amber-200 border border-slate-700 focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="mt-2 text-[10px] text-slate-500 truncate">URL: <code className="text-amber-300">{customBase}</code></div>
                </div>

                {/* 4. CLOUDFLARE TUNNEL */}
                <div
                  onClick={() => tunnelBase && setUrlMode('tunnel')}
                  className={cn(
                    'rounded-xl border p-3 cursor-pointer transition flex flex-col justify-between',
                    urlMode === 'tunnel'
                      ? 'border-purple-500 bg-purple-950/40 ring-1 ring-purple-500/50'
                      : 'border-slate-800 bg-ink-950/60 hover:border-slate-700'
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <span>☁️ Cloudflare Tunnel</span>
                      </span>
                      <Badge tone={tunnelBase ? 'blue' : 'slate'} className="text-[9px]">
                        {tunnelBase ? 'Online' : 'Chưa bật'}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-tight">
                      Truy cập từ xa không cần mở cổng modem/VPS.
                    </p>
                    <div className="flex items-center gap-1 mt-1 pt-1 border-t border-slate-800/80">
                      <span className="mono min-w-0 flex-1 truncate text-purple-300 font-bold text-xs">{tunnelBase ?? 'Chưa bật tunnel'}</span>
                      {tunnelBase && <CopyButton value={tunnelBase} label="Copy" />}
                    </div>
                  </div>
                  <div className="mt-2 text-[10px] text-slate-500">Domain trycloudflare.com</div>
                </div>
              </div>

              {/* 2 THANH CÔNG CỤ NHANH: POSTMAN COLLECTION & API GUIDE */}
              <div className="grid gap-2 sm:grid-cols-2 pt-1">
                <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-950/20 p-2.5 text-xs text-amber-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-base">🚀</span>
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">Postman Collection v2.1.0</div>
                      <div className="text-[11px] text-amber-300/80 truncate">Import 1-Click vào Postman để test Auto & Đổi model</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <CopyButton value={`${base}/postman.json`} label="Copy Link" />
                    <a
                      href={`${base}/postman.json`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg bg-amber-600/30 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-600/50"
                    >
                      Mở JSON ↗
                    </a>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-blue-500/30 bg-blue-950/20 p-2.5 text-xs text-blue-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-base">📖</span>
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">Tài liệu API Tự Động (AI Guide)</div>
                      <div className="text-[11px] text-blue-300/80 truncate">Endpoint public để các AI Agent khác tự đọc cách dùng</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <CopyButton value={`${base}/guide`} label="Copy Link" />
                    <a
                      href={`${base}/guide`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg bg-blue-600/30 px-2 py-1 text-[11px] font-semibold text-blue-200 hover:bg-blue-600/50"
                    >
                      Xem Guide ↗
                    </a>
                  </div>
                </div>
              </div>

              {/* Thông báo fix lỗi truy cập ngoài & CORS */}
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-2.5 text-[11px] text-indigo-200 flex items-center gap-2">
                <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
                <span>
                  <strong>Đã kích hoạt Full CORS & Hỗ trợ cả 2 chuẩn endpoint:</strong> Mọi web app từ App Store (dù có gán link public hay domain riêng) đều gửi request qua cổng VPS (port <code className="text-white font-bold">{currentPort}</code>) mượt mà mà không bao giờ bị chặn preflight OPTIONS!
                </span>
              </div>
            </div>

            {/* QUICK INTEGRATION TABS (9ROUTER STYLE) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 pb-2">
                {(Object.keys(integrations) as (keyof typeof integrations)[]).map((tabKey) => {
                  const it = integrations[tabKey];
                  const isCur = integrationTab === tabKey;
                  return (
                    <button
                      key={tabKey}
                      type="button"
                      onClick={() => setIntegrationTab(tabKey)}
                      className={cn(
                        'flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition',
                        isCur ? 'bg-indigo-600 text-white shadow-md shadow-indigo-950/50' : 'bg-slate-800 text-slate-400 hover:text-white'
                      )}
                    >
                      <span>{it.name}</span>
                      <span className={cn('text-[10px] px-1 py-0.2 rounded font-normal', isCur ? 'bg-indigo-700/80 text-indigo-100' : 'bg-slate-700 text-slate-400')}>
                        {it.badge}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{integrations[integrationTab].desc}</span>
                <CopyButton value={integrations[integrationTab].code} label="Sao chép toàn bộ" />
              </div>

              <pre className="mono max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-[#0a0e17] p-4 text-xs text-emerald-200 border border-slate-800/80">
                {integrations[integrationTab].code}
              </pre>

              <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-3 pt-1">
                <span>• Alias khả dụng: <code className="text-white">tier1</code>, <code className="text-white">tier2</code>, <code className="text-white">tier3</code>, <code className="text-white">auto</code></span>
                <span>• Sub-Agents: <code className="text-purple-300">agent/&lt;tên_agent&gt;</code></span>
              </div>
            </div>
          </div>
        </Card>

        {/* CỘT PHẢI: ENDPOINTS & TOP MODELS */}
        <div className="space-y-4">
          <Card title="OpenAI Universal Endpoints" icon={ListOrdered} actions={<Link to="/api-tester" className="text-xs font-semibold text-blue-300 hover:underline">API Tester →</Link>}>
            <div className="space-y-1.5">
              {[
                ['POST', '/chat/completions', 'Chat & Coding (Stream SSE)'],
                ['GET', '/models', 'Danh sách model & Tier alias'],
                ['GET', '/models/{id}', 'Chi tiết model / Sub-Agent'],
                ['POST', '/completions', 'Prompt → text'],
                ['POST', '/embeddings', 'Vector embedding'],
                ['GET', '/health', 'Health check (không cần auth)'],
              ].map(([method, path, desc]) => (
                <div key={path} className="flex items-center gap-2 text-xs">
                  <span className={cn('mono w-10 shrink-0 font-bold', method === 'GET' ? 'text-emerald-400' : 'text-amber-400')}>{method}</span>
                  <span className="mono min-w-0 flex-1 truncate text-slate-200">{path}</span>
                  <span className="hidden truncate text-slate-500 sm:inline">{desc}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-slate-500">Tương thích 100% tất cả client thư viện OpenAI trên thế giới.</p>
          </Card>

          <Card title="Model dùng nhiều (24h)" icon={Activity}>
            {top.length === 0 ? (
              <p className="text-sm text-slate-500">Chưa có request nào trong 24 giờ.</p>
            ) : (
              <div className="space-y-2">
                {top.map(([m, count]) => (
                  <div key={m} className="space-y-1">
                    <div className="flex justify-between gap-2 text-xs">
                      <span className="mono truncate text-slate-200">{m}</span>
                      <span className="mono text-slate-400">{count}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div className="h-full rounded-full bg-zen-blue" style={{ width: `${(count / top[0][1]) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Card Hướng dẫn setup n8n chuyên sâu chuẩn chỉ */}
      <Card
        title="Hướng dẫn thiết lập n8n kết nối ZenPanel AI Gateway (Chuẩn 100% không lỗi kết nối)"
        icon={Boxes}
      >
        <div className="space-y-4">
          <Notice tone="blue">
            <strong>Nguyên tắc vàng:</strong> Vì n8n chạy trong container Docker, <code className="mono">localhost</code> trong n8n là chính container đó. Để n8n kết nối về ZenPanel Gateway trên cùng máy chủ VPS, bạn <strong>bắt buộc</strong> dùng <code className="mono font-bold text-emerald-300">http://host.docker.internal:8000/zen/v1</code>.
          </Notice>

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-700/60 bg-ink-950/60 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-full bg-purple-500/20 text-xs font-bold text-purple-300">1</span>
                <h4 className="font-bold text-white text-sm">Tạo Credential</h4>
              </div>
              <p className="text-xs text-slate-400">
                Trong n8n, menu trái chọn <strong>Credentials</strong> → <strong>Add Credential</strong> → tìm và chọn <strong>OpenAI</strong>.
              </p>
              <div className="text-[11px] text-slate-500">
                (Không chọn Anthropic hay Gemini vì Gateway của ZenPanel chuẩn hóa theo giao thức OpenAI).
              </div>
            </div>

            <div className="rounded-2xl border border-slate-700/60 bg-ink-950/60 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-full bg-purple-500/20 text-xs font-bold text-purple-300">2</span>
                <h4 className="font-bold text-white text-sm">Nhập URL & API Key</h4>
              </div>
              <div className="space-y-1.5 text-xs">
                <div>
                  <div className="text-slate-400">Base URL:</div>
                  <div className="flex items-center justify-between gap-1 rounded bg-slate-900 px-2 py-1 mono text-[11px] text-emerald-300">
                    <span className="truncate">{dockerBase}</span>
                    <CopyButton value={dockerBase} />
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">API Key:</div>
                  <div className="flex items-center justify-between gap-1 rounded bg-slate-900 px-2 py-1 mono text-[11px] text-slate-300">
                    <span className="truncate">{gateway.apiKey.slice(0, 10)}...</span>
                    <CopyButton value={gateway.apiKey} />
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-700/60 bg-ink-950/60 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-full bg-purple-500/20 text-xs font-bold text-purple-300">3</span>
                <h4 className="font-bold text-white text-sm">Bật Custom Model</h4>
              </div>
              <p className="text-xs text-slate-400">
                Kéo node <strong>AI Agent</strong> + <strong>OpenAI Chat Model</strong>.
              </p>
              <p className="text-xs text-amber-300">
                ⚠️ Bấm biểu tượng bút/chuyển đổi cạnh ô <strong>Model</strong> sang chế độ <strong>Expression (Custom Input)</strong> để gõ tay:
              </p>
              <div className="mono text-[11px] text-slate-300 space-y-0.5">
                <div>• <code className="text-sky-300">gemini/gemini-3.5-flash-lite</code></div>
                <div>• <code className="text-orange-300">anthropic/claude-3-7-sonnet</code></div>
                <div>• <code className="text-purple-300">agent/coder</code> (Sub-Agent)</div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-700/60 bg-ink-950/60 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-full bg-purple-500/20 text-xs font-bold text-purple-300">4</span>
                <h4 className="font-bold text-white text-sm">Test & Theo dõi Log</h4>
              </div>
              <p className="text-xs text-slate-400">
                Thêm node <strong>Window Buffer Memory</strong> + <strong>Chat Trigger</strong> để chat thử trực tiếp trong n8n.
              </p>
              <p className="text-xs text-emerald-400">
                Mở tab <strong>Hoạt động</strong> trong ZenPanel để xem log request nhảy về realtime, đo tốc độ ms, token và trạng thái xoay vòng tài khoản!
              </p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

/** 9Router & OpenRouter Presets Tab: Cấu hình nhanh cho Cursor, Claude Code, Cline, Windsurf, OpenRouter */
function NineRouterTab({
  gateway,
  saveGateway,
  keys,
  providers,
  onSwitchToProviders,
}: {
  gateway: GatewaySettings;
  saveGateway: (patch: Partial<GatewaySettings>, msg: string) => Promise<void>;
  keys: GatewayApiKeyView[];
  providers: AiProvider[];
  onSwitchToProviders: () => void;
}) {
  const [client, setClient] = useState<'cursor' | 'claude' | 'cline' | 'windsurf' | 'continue' | 'aider'>('cursor');
  const [selectedKey, setSelectedKey] = useState<string>(gateway.apiKey);
  const { host, rawIp, isTunnel } = usePublicHost();

  const effectiveHost = isTunnel ? (rawIp || host || window.location.hostname) : host;
  const originUrl = typeof window !== 'undefined'
    ? `${window.location.protocol}//${effectiveHost.includes(':') ? `[${effectiveHost}]` : effectiveHost}${window.location.port ? `:${window.location.port}` : ''}`
    : 'http://127.0.0.1:2083';
  const baseUrl = `${originUrl}/zen/v1`;
  const anthropicBaseUrl = `${originUrl}/zen`;

  const openRouterConfigured = providers.find((p) => p.id === 'openrouter')?.configured ?? false;

  return (
    <div className="space-y-6">
      {/* 9Router Master Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-purple-500/30 bg-gradient-to-br from-purple-950/60 via-ink-950 to-blue-950/60 p-6 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-xl bg-purple-600 text-white shadow-lg shadow-purple-600/30">
                <Zap className="size-5" />
              </span>
              <h2 className="text-xl font-black text-white tracking-tight flex items-center gap-2">
                ZenPanel AI Gateway — Developer Presets
                <span className="rounded-full bg-purple-500/20 border border-purple-500/40 px-2.5 py-0.5 text-xs font-bold text-purple-300">
                  Self-Hosted Gateway
                </span>
              </h2>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Biến máy chủ VPS của bạn thành <b>AI Gateway trung tâm</b> tương thích 100% chuẩn OpenAI API và Anthropic API. Hỗ trợ 3-Tier Fallback thông minh, RTK Token Saver (Request Token Compressor) tiết kiệm đến 30% prompt tokens lãng phí khi code với AI.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-2xl border border-slate-700/60 bg-ink-900/80 p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-slate-300">
                <span className="font-semibold flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-amber-400" /> RTK Token Saver:
                </span>
                <Toggle
                  checked={Boolean(gateway.rtkEnabled)}
                  onChange={(v) => void saveGateway({ rtkEnabled: v }, v ? 'Đã bật RTK Token Saver' : 'Đã tắt RTK')}
                />
              </div>
              <p className="text-[10px] text-slate-400 max-w-[200px]">Tự động lọc ANSI colors & khoảng trắng lặp khi nén context IDE.</p>
            </div>
          </div>
        </div>

        {/* 3-Tier Fallback Status */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-purple-500/20 pt-4 text-xs">
          <div className="rounded-xl border border-blue-500/30 bg-blue-950/20 p-2.5 space-y-1">
            <div className="flex items-center justify-between text-blue-300 font-bold text-[11px]">
              <span>TIER 1 (PRIMARY PRO)</span>
              <Badge tone="blue">Ưu tiên 1</Badge>
            </div>
            <div className="mono font-semibold text-white truncate">{gateway.tier1Model || gateway.defaultModel || 'Chưa đặt'}</div>
          </div>
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-2.5 space-y-1">
            <div className="flex items-center justify-between text-emerald-300 font-bold text-[11px]">
              <span>TIER 2 (LOW COST)</span>
              <Badge tone="green">Dự phòng</Badge>
            </div>
            <div className="mono font-semibold text-white truncate">{gateway.tier2Model || 'Chưa đặt'}</div>
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-2.5 space-y-1">
            <div className="flex items-center justify-between text-amber-300 font-bold text-[11px]">
              <span>TIER 3 (FREE / BACKUP)</span>
              <Badge tone="amber">Cứu hộ</Badge>
            </div>
            <div className="mono font-semibold text-white truncate">{gateway.tier3Model || 'Chưa đặt'}</div>
          </div>
        </div>
      </div>

      {/* IDE Presets Section */}
      <Card title="Cấu hình 1-Click cho Coding Assistants & IDEs">
        <div className="space-y-4">
          <p className="text-xs text-slate-400">Chọn IDE bạn đang dùng để lấy ngay file cấu hình hoặc câu lệnh terminal hoàn chỉnh:</p>
          {/* Key selector & Base URL display */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-2xl border border-slate-700/60 bg-ink-950/60 p-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Network className="size-3.5 text-zen-blue" /> OpenAI Compatible Base URL:
              </label>
              <div className="flex items-center gap-2">
                <input readOnly value={baseUrl} className="input mono text-xs h-9 flex-1 text-blue-300" />
                <CopyButton value={baseUrl} />
              </div>
              <p className="text-[11px] text-slate-400">
                {isTunnel ? 'Đang tự resolve sang IP Public thực tế của VPS để kết nối trực tiếp.' : 'Dùng domain hoặc IP VPS của bạn.'}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <KeyRound className="size-3.5 text-purple-400" /> API Key gắn vào cấu hình:
              </label>
              <div className="flex items-center gap-2">
                <input
                  value={selectedKey}
                  onChange={(e) => setSelectedKey(e.target.value)}
                  placeholder="Dán tzp_live_... hoặc dùng Master Key"
                  className="input text-xs h-9 flex-1 mono"
                />
                {selectedKey !== gateway.apiKey && (
                  <Button size="xs" variant="ghost" onClick={() => setSelectedKey(gateway.apiKey)}>
                    Dùng Master
                  </Button>
                )}
                <CopyButton value={selectedKey} />
              </div>
              <p className="text-[11px] text-slate-400">
                Mặc định dùng Master Key ({gateway.apiKey.slice(0, 10)}…). Nếu muốn giới hạn RPM/Model theo dự án, tạo key ở tab "Cấp phát API Keys" rồi dán <code className="mono">tzp_live_...</code> vào đây.
                {keys.length > 0 ? ` (Đang có ${keys.length} key đã cấp phát)` : ''}
              </p>
            </div>
          </div>

          {/* Client Navigation Pills */}
          <div className="flex flex-wrap gap-2 pt-2">
            {[
              { id: 'cursor', label: 'Cursor IDE', icon: Code },
              { id: 'claude', label: 'Claude Code (CLI)', icon: Terminal },
              { id: 'cline', label: 'Cline / Roo Code (VS Code)', icon: Bot },
              { id: 'windsurf', label: 'Windsurf (Codeium)', icon: Sparkles },
              { id: 'continue', label: 'Continue.dev', icon: Layers },
              { id: 'aider', label: 'Aider AI', icon: Terminal },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setClient(item.id as any)}
                className={cn(
                  'flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition shadow-sm',
                  client === item.id
                    ? 'bg-purple-600 text-white shadow-purple-600/30 ring-1 ring-purple-400'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white',
                )}
              >
                <item.icon className="size-4" />
                {item.label}
              </button>
            ))}
          </div>

          {/* Client Instruction Details */}
          <div className="rounded-2xl border border-slate-700/60 bg-ink-950 p-5 space-y-4">
            {client === 'cursor' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-white flex items-center gap-2">
                    <Code className="size-4 text-purple-400" /> Cấu hình Cursor IDE
                  </h4>
                  <CopyButton
                    value={`Base URL: ${baseUrl}\nAPI Key: ${selectedKey}\nModels: auto, openai/gpt-4o, anthropic/claude-3-7-sonnet, gemini/gemini-2.5-flash`}
                  />
                </div>
                <ol className="list-decimal space-y-2 pl-5 text-xs text-slate-300">
                  <li>Mở Cursor → Nhấn <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-white">Ctrl + Shift + J</kbd> (hoặc Settings → Cursor Settings → Models).</li>
                  <li>Kéo xuống mục <b>OpenAI API Key</b>:
                    <div className="mt-1.5 space-y-1 font-mono text-[11px] bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                      <div><b>Override OpenAI Base URL:</b> <span className="text-blue-300">{baseUrl}</span></div>
                      <div><b>OpenAI API Key:</b> <span className="text-amber-300">{selectedKey}</span></div>
                    </div>
                  </li>
                  <li>Ở danh sách Model, thêm các model mong muốn: <code className="mono text-emerald-300">auto</code>, <code className="mono text-emerald-300">openai/gpt-4o</code>, <code className="mono text-emerald-300">anthropic/claude-3-7-sonnet</code> hoặc <code className="mono text-emerald-300">gemini/gemini-2.5-flash</code>.</li>
                  <li>Bật toggle cho model đó. Khi chat hoặc agent sinh code, Cursor sẽ đi qua ZenPanel AI Gateway của VPS với đầy đủ fallback tự động!</li>
                </ol>
              </div>
            )}

            {client === 'claude' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-white flex items-center gap-2">
                    <Terminal className="size-4 text-purple-400" /> Cấu hình Claude Code CLI (Anthropic)
                  </h4>
                  <CopyButton
                    value={`export ANTHROPIC_BASE_URL="${anthropicBaseUrl}"\nexport ANTHROPIC_AUTH_TOKEN="${selectedKey}"\nclaude`}
                  />
                </div>
                <p className="text-xs text-slate-300">Chạy các câu lệnh sau trong terminal để trỏ Claude Code về AI Gateway:</p>
                <pre className="rounded-xl bg-slate-900 p-3 text-xs font-mono text-emerald-300 border border-slate-800 overflow-x-auto">
{`# 1. Đặt biến môi trường Endpoint & Key (Claude Code tự gọi /v1/messages)
export ANTHROPIC_BASE_URL="${anthropicBaseUrl}"
export ANTHROPIC_AUTH_TOKEN="${selectedKey}"

# 2. Khởi động Claude Code
claude`}
                </pre>
                <p className="text-[11px] text-slate-400">
                  💡 Bạn có thể thêm 2 dòng export trên vào <code className="mono">~/.bashrc</code> hoặc <code className="mono">~/.zshrc</code> để dùng vĩnh viễn.
                </p>
              </div>
            )}

            {client === 'cline' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-white flex items-center gap-2">
                    <Bot className="size-4 text-purple-400" /> Cấu hình Cline / Roo Code (VS Code Extension)
                  </h4>
                  <CopyButton
                    value={JSON.stringify(
                      {
                        apiProvider: 'openai-compatible',
                        openAiBaseUrl: baseUrl,
                        openAiApiKey: selectedKey,
                        openAiModelId: gateway.defaultModel || 'auto',
                      },
                      null,
                      2,
                    )}
                  />
                </div>
                <div className="space-y-2 text-xs text-slate-300">
                  <p>Trong extension Cline / Roo Code trên VS Code, chọn biểu tượng bánh răng Settings và điền:</p>
                  <div className="space-y-1 font-mono text-[11px] bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                    <div><b>API Provider:</b> <span className="text-purple-300">OpenAI Compatible</span></div>
                    <div><b>Base URL:</b> <span className="text-blue-300">{baseUrl}</span></div>
                    <div><b>API Key:</b> <span className="text-amber-300">{selectedKey}</span></div>
                    <div><b>Model ID:</b> <span className="text-emerald-300">{gateway.defaultModel || 'auto'}</span></div>
                  </div>
                </div>
              </div>
            )}

            {client === 'windsurf' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-white flex items-center gap-2">
                    <Sparkles className="size-4 text-purple-400" /> Cấu hình Windsurf (Codeium)
                  </h4>
                  <CopyButton
                    value={`OpenAI Base URL: ${baseUrl}\nAPI Key: ${selectedKey}\nModel: ${gateway.defaultModel || 'auto'}`}
                  />
                </div>
                <p className="text-xs text-slate-300">
                  Trong Windsurf Settings → Cascade → Advanced AI Provider:
                </p>
                <div className="space-y-1 font-mono text-[11px] bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                  <div><b>Custom LLM Base URL:</b> <span className="text-blue-300">{baseUrl}</span></div>
                  <div><b>API Key:</b> <span className="text-amber-300">{selectedKey}</span></div>
                </div>
              </div>
            )}

            {client === 'continue' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-white flex items-center gap-2">
                    <Layers className="size-4 text-purple-400" /> Cấu hình Continue.dev (~/.continue/config.json)
                  </h4>
                  <CopyButton
                    value={JSON.stringify(
                      {
                        models: [
                          {
                            title: 'ZenPanel AI Gateway (Auto Fallback)',
                            provider: 'openai',
                            model: gateway.defaultModel || 'auto',
                            apiKey: selectedKey,
                            apiBase: baseUrl,
                          },
                        ],
                      },
                      null,
                      2,
                    )}
                  />
                </div>
                <pre className="rounded-xl bg-slate-900 p-3 text-xs font-mono text-slate-300 border border-slate-800 overflow-x-auto">
{`{
  "models": [
    {
      "title": "ZenPanel AI Gateway",
      "provider": "openai",
      "model": "${gateway.defaultModel || 'auto'}",
      "apiKey": "${selectedKey}",
      "apiBase": "${baseUrl}"
    }
  ]
}`}
                </pre>
              </div>
            )}

            {client === 'aider' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-white flex items-center gap-2">
                    <Terminal className="size-4 text-purple-400" /> Cấu hình Aider AI
                  </h4>
                  <CopyButton
                    value={`export OPENAI_API_BASE="${baseUrl}"\nexport OPENAI_API_KEY="${selectedKey}"\naider --model openai/${gateway.defaultModel || 'auto'}`}
                  />
                </div>
                <pre className="rounded-xl bg-slate-900 p-3 text-xs font-mono text-emerald-300 border border-slate-800 overflow-x-auto">
{`export OPENAI_API_BASE="${baseUrl}"
export OPENAI_API_KEY="${selectedKey}"
aider --model openai/${gateway.defaultModel || 'auto'}`}
                </pre>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* OpenRouter Integration Banner */}
      <div className="rounded-2xl border border-slate-700/60 bg-ink-950/60 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30">
              <Globe className="size-5" />
            </div>
            <div>
              <h3 className="font-bold text-white text-sm">Tích hợp OpenRouter (openrouter.ai)</h3>
              <p className="text-xs text-slate-400">Kết nối hơn 200+ Open Models: DeepSeek R1/V3, Llama 3.3, Mistral, Qwen 2.5 Coder</p>
            </div>
          </div>

          <Button
            size="sm"
            variant={openRouterConfigured ? 'ghost' : 'primary'}
            icon={KeyRound}
            onClick={onSwitchToProviders}
          >
            {openRouterConfigured ? '✅ OpenRouter đã kết nối' : '⚡ Kết nối OpenRouter API Key'}
          </Button>
        </div>
      </div>
    </div>
  );
}

type TabId = 'overview' | 'connect' | 'ninerouter' | 'apikeys' | 'company' | 'subagents' | 'providers' | 'models' | 'playground' | 'routing' | 'activity';

export default function AiGateway() {
  const providers = useApi<AiProvider[]>('/api/ai/providers');
  const gatewayApi = useApi<GatewaySettings>('/api/ai/gateway');
  const keysApi = useApi<GatewayApiKeyView[]>('/api/ai/gateway/keys');
  const allModels = useApi<AiModel[]>('/api/ai/models');
  const subagents = useApi<SubAgent[]>('/api/ai/subagents');
  const [tab, setTab] = useState<TabId>('overview');
  const [tryModel, setTryModel] = useState('');
  const [createKeyModalOpen, setCreateKeyModalOpen] = useState(false);
  const { run } = useFeedback();

  const saveGateway = async (patch: Partial<GatewaySettings>, msg: string) => {
    const next = await run(() => put<GatewaySettings>('/api/ai/gateway', patch), msg);
    if (next) gatewayApi.setData(next);
  };

  const setProviders = (list: AiProvider[]) => {
    providers.setData(list);
    void allModels.reload();
  };

  if (providers.error) return <ErrorBox message={providers.error} onRetry={providers.reload} />;
  if (!providers.data || !gatewayApi.data) return <Spinner />;
  const gateway = gatewayApi.data;
  const connected = providers.data.some((p) => p.configured);

  return (
    <>
      <PageHeader
        title="AI Gateway"
        description="ZenPanel AI Gateway: 1 endpoint chuẩn OpenAI, Anthropic & Ollama cho mọi model — combo fallback, xoay vòng key, giới hạn theo key"
        icon={Sparkles}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              icon={Plus}
              onClick={() => {
                setTab('apikeys');
                setCreateKeyModalOpen(true);
              }}
              className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md shadow-indigo-900/40"
            >
              + Cấp API Key mới
            </Button>
            <Link to="/integrations">
              <Button icon={BrainCircuit} variant="soft" size="sm">API & MCP</Button>
            </Link>
            <Link to="/apps">
              <Button icon={Play} variant="ghost" size="sm">Cài AI Agent (App Store)</Button>
            </Link>
          </div>
        }
      />
      {!connected && (
        <div className="mb-4">
          <Notice icon={KeyRound}>
            Bắt đầu bằng cách kết nối API key ở tab <b>Nhà cung cấp</b>, rồi tạo <b>API Keys</b> để phân bổ cho các ứng dụng ngoài hoặc tạo <b>Sub-Agents</b> chuyên biệt.
          </Notice>
        </div>
      )}
      <div className="mb-5">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'overview', label: 'Tổng quan', icon: Route },
            { id: 'connect', label: '🔌 Combo & Kết nối', icon: Zap, count: gateway.combos?.length },
            { id: 'ninerouter', label: '⚡ Presets Kết Nối IDE', icon: Zap },
            { id: 'apikeys', label: '🔑 Cấp phát API Keys', icon: KeyRound, count: keysApi.data?.length },
            { id: 'company', label: '🏢 AI Company (Sếp & Công nhân)', icon: Building2 },
            { id: 'subagents', label: 'Sub AI Agents', icon: Bot, count: subagents.data?.length },
            { id: 'providers', label: 'Nhà cung cấp & Keys', icon: KeyRound, count: providers.data.filter((p) => p.configured).length },
            { id: 'models', label: 'Models', icon: Boxes, count: allModels.data?.length },
            { id: 'playground', label: 'Playground', icon: MessageSquare },
            { id: 'routing', label: 'Định tuyến', icon: ListOrdered },
            { id: 'activity', label: 'Nhật ký & Logs', icon: Activity },
          ]}
        />
      </div>
      {tab === 'overview' && (
        <OverviewTab
          gateway={gateway}
          saveGateway={saveGateway}
          providers={providers.data}
          models={allModels.data ?? []}
          keys={keysApi.data ?? []}
          onOpenCreateKey={() => {
            setTab('apikeys');
            setCreateKeyModalOpen(true);
          }}
          onSwitchToKeysTab={() => setTab('apikeys')}
          onSwitchTab={setTab}
        />
      )}
      {tab === 'connect' && (
        <ConnectTab
          combos={gateway.combos ?? []}
          onSaveCombos={(combos) => saveGateway({ combos }, 'Đã lưu combo')}
          models={allModels.data ?? []}
          keys={keysApi.data ?? []}
          onKeysChanged={() => void keysApi.reload()}
        />
      )}
      {tab === 'ninerouter' && (
        <NineRouterTab
          gateway={gateway}
          saveGateway={saveGateway}
          keys={keysApi.data ?? []}
          providers={providers.data}
          onSwitchToProviders={() => setTab('providers')}
        />
      )}
      {tab === 'apikeys' && (
        <ApiKeysTab
          keys={keysApi.data ?? []}
          reloadKeys={keysApi.reload}
          createModalOpen={createKeyModalOpen}
          setCreateModalOpen={setCreateKeyModalOpen}
          defaultKey={gateway.apiKey}
        />
      )}
      {tab === 'company' && <CompanyTab models={allModels.data ?? []} providers={providers.data} />}
      {tab === 'subagents' && (
        <SubAgentsTab
          models={allModels.data ?? []}
          onTry={(m) => {
            setTryModel(m);
            setTab('playground');
          }}
        />
      )}
      {tab === 'providers' && (
        <ProvidersTab
          providers={providers.data}
          setProviders={setProviders}
          gateway={gateway}
          onGoOverview={() => setTab('overview')}
        />
      )}
      {tab === 'models' && (
        <ModelsTab
          gateway={gateway}
          saveGateway={saveGateway}
          onTry={(m) => {
            setTryModel(m);
            setTab('playground');
          }}
        />
      )}
      {tab === 'playground' && <PlaygroundTab initialModel={tryModel || gateway.defaultModel || ''} models={allModels.data ?? []} />}
      {tab === 'routing' && <RoutingTab gateway={gateway} saveGateway={saveGateway} models={allModels.data ?? []} />}
      {tab === 'activity' && <ActivityTab />}
    </>
  );
}

