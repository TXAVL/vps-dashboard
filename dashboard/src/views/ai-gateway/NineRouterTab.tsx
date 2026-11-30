// ZenPanel - AI Gateway (NineRouterTab)
import { Globe, KeyRound, Sparkles, Zap } from 'lucide-react';
import { Badge, Button, Toggle } from '../../components/ui';
import { usePanel, usePublicHost } from '../../lib/panel';
import { AiAgentConfigGenerator } from '../../components/AiAgentConfigGenerator';
import type { AiProvider } from '../../lib/types';
import type { AiModel, GatewaySettings, GatewayApiKeyView } from './shared';

export function NineRouterTab({
  gateway,
  saveGateway,
  keys,
  providers,
  models,
  onSwitchToProviders,
}: {
  gateway: GatewaySettings;
  saveGateway: (patch: Partial<GatewaySettings>, msg: string) => Promise<void>;
  keys: GatewayApiKeyView[];
  providers: AiProvider[];
  models: AiModel[];
  onSwitchToProviders: () => void;
}) {
  const { rawIp, isTunnel } = usePublicHost();
  const { info, tunnel } = usePanel();
  // Cổng thật của panel; khi vào qua trycloudflare thì link trực tiếp phải là http://IP:cổng
  const panelPort = String(info?.port ?? (window.location.port || '2083'));
  const directOrigin = isTunnel ? `http://${rawIp ?? '<IP_VPS_CỦA_BẠN>'}:${panelPort}` : window.location.origin;
  const directBase = `${directOrigin}/zen/v1`;
  const tunnelBase = tunnel?.status === 'online' && tunnel.url ? `${tunnel.url}/zen/v1` : null;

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

      {/* IDE Presets: dùng chung bộ tạo cấu hình đầy đủ (25+ công cụ, đúng OS/shell) */}
      <AiAgentConfigGenerator
        base={tunnelBase && isTunnel ? tunnelBase : directBase}
        directBase={directBase}
        tunnelBase={tunnelBase}
        dockerBase={`http://172.17.0.1:${panelPort}/zen/v1`}
        panelOrigin={window.location.origin}
        keys={keys.map((k) => ({ id: k.id, name: k.name, masked: k.masked, key: (k as { key?: string }).key }))}
        activeApiKey={gateway.apiKey}
        models={models.map((m) => ({ id: m.id, name: m.name, provider: m.provider }))}
        tier1Model={gateway.tier1Model || gateway.defaultModel || null}
        tier2Model={gateway.tier2Model || gateway.fallbacks[0] || null}
        tier3Model={gateway.tier3Model || gateway.fallbacks[1] || null}
        defaultModel={gateway.defaultModel}
      />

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
