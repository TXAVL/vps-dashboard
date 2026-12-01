// ZenPanel - AI Gateway (RoutingTab)
import { useState } from 'react';
import { ArrowDown, ArrowUp, Bot, Check, Globe, Pin, Plus, RotateCw, Route, Sparkles, X } from 'lucide-react';
import { Badge, Button, Card, IconButton, Select, Toggle, cn } from '../../components/ui';
import { MODEL_FAMILIES, modelOfFamily, type AiModel, type GatewaySettings } from './shared';

export function RoutingTab({ gateway, saveGateway, models }: { gateway: GatewaySettings; saveGateway: (patch: Partial<GatewaySettings>, msg: string) => Promise<void>; models: AiModel[] }) {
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
              Model mạnh nhất cho reasoning, coding chuyên sâu và tác vụ phức tạp (Claude Sonnet 5.5, GPT-4o, Gemini 2.5 Pro...).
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

      {/* MODEL CỐ ĐỊNH THEO HÃNG */}
      <Card title="📌 Model cố định theo hãng" icon={Pin}>
        <p className="mb-3 text-xs leading-relaxed text-slate-300">
          Khi khách gửi tên hãng (<code className="mono text-white">claude</code>, <code className="mono text-white">gpt</code>, <code className="mono text-white">grok</code>…), gateway dùng đúng model bạn chọn ở đây. Khách gửi tên model cụ thể (vd <code className="mono text-white">claude-haiku-4-5</code>) thì vẫn nhận đúng model đó, không bị đổi. Hãng chưa chọn model sẽ trả lỗi rõ ràng.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {MODEL_FAMILIES.map((f) => {
            const current = gateway.familyModels?.[f.id] ?? '';
            const options = models.filter((m) => modelOfFamily(m.id, f));
            return (
              <div key={f.id} className="space-y-1 rounded-xl border border-slate-800 bg-ink-950/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-white">{f.label}</span>
                  {current ? <Badge tone="green" className="text-[10px]">Đã đặt</Badge> : <Badge tone="amber" className="text-[10px]">Chưa đặt</Badge>}
                </div>
                <Select
                  value={current}
                  onChange={(e) =>
                    void saveGateway({ familyModels: { [f.id]: e.target.value } }, e.target.value ? `${f.label}: ${e.target.value}` : `Đã bỏ model cố định của ${f.label}`)
                  }
                >
                  <option value="">— Chưa đặt ({options.length} model khả dụng) —</option>
                  {current && !options.some((m) => m.id === current) && <option value={current}>{current}</option>}
                  {options.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id}
                    </option>
                  ))}
                </Select>
                <div className="text-[11px] text-slate-500">
                  Khách gọi: <code className="mono text-slate-300">{[f.id, ...f.aliases].join(', ')}</code>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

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
