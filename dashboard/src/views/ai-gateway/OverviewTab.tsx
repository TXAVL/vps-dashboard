// ZenPanel - AI Gateway (OverviewTab)
import type { TabId } from './shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { Activity, Boxes, CheckCircle2, ListOrdered, Plus, Route, Zap } from 'lucide-react';
import { Badge, Button, Card, CopyButton, Notice, Toggle, cn } from '../../components/ui';
import { AiAgentConfigGenerator } from '../../components/AiAgentConfigGenerator';
import { useApi } from '../../lib/hooks';
import { usePanel, usePublicHost } from '../../lib/panel';
import type { AiProvider } from '../../lib/types';
import { type AiModel, type GatewaySettings, type GatewayApiKeyView, type GatewayLog, ProviderLogo } from './shared';
import type { OpenRouterStatus } from './ProvidersTab';
import { getExpiryInfo } from './ApiKeysTab';

export function OverviewTab({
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
  const { tunnel, info } = usePanel();
  const { host: publicHost, rawIp } = usePublicHost();
  const logs = useApi<GatewayLog[]>('/api/ai/gateway/logs', 15000);
  const orConfigured = providers.some((p) => p.id === 'openrouter' && p.configured);
  const orStatus = useApi<OpenRouterStatus>(orConfigured ? '/api/ai/openrouter/status' : null);
  void orStatus;

  // Tính toán các loại Base URL chính xác theo cổng và mạng
  // Cổng thật của panel (không lấy cổng 443 của tunnel trycloudflare)
  const currentPort = String(info?.port ?? (window.location.port || '2083'));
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
  void model;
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
  void activeKeyStr;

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

            {/* UNIVERSAL AI AGENT CONFIGURATOR (CROSS-PLATFORM & MULTI-AGENT) */}
            <div className="pt-2">
              <AiAgentConfigGenerator
                base={base}
                directBase={directBase}
                tunnelBase={tunnelBase}
                dockerBase={dockerBase}
                customBase={customBase}
                panelOrigin={window.location.origin}
                keys={keys.map((k) => ({ id: k.id, name: k.name, masked: k.masked, key: (k as { key?: string }).key }))}
                activeApiKey={gateway.apiKey}
                models={models.map((m) => ({ id: m.id, name: m.name, provider: m.provider }))}
                tier1Model={tier1Resolved}
                tier2Model={tier2Resolved}
                tier3Model={tier3Resolved}
                defaultModel={gateway.defaultModel}
              />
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
                <div>• <code className="text-orange-300">anthropic/claude-sonnet-5-5</code></div>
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
