// ZenPanel - Giám sát Uptime: website / API (HTTP) và cổng dịch vụ (TCP), kèm hạn SSL và lịch sử sự cố
import { useState } from 'react';
import { Activity, ChevronDown, Globe, History, Lock, Network, Pause, Pencil, Play, Plus, RefreshCw, Trash2, Zap } from 'lucide-react';
import { Link } from 'react-router';
import { AreaChart } from '../components/charts';
import { useFeedback } from '../components/feedback';
import { Badge, Button, Card, EmptyState, ErrorBox, Field, IconButton, Modal, Notice, PageHeader, Select, Spinner, StatusDot, Toggle, cn, td, th, tr, type Tone } from '../components/ui';
import { del, post, put } from '../lib/api';
import { formatDate, formatRelative } from '../lib/format';
import { useApi } from '../lib/hooks';

type MonitorType = 'http' | 'tcp';
type Status = 'up' | 'down' | 'pending' | 'paused';

interface MonitorForm {
  name: string;
  type: MonitorType;
  target: string;
  intervalSec: number;
  timeoutSec: number;
  failThreshold: number;
  expectStatus: string;
  keyword: string;
  ignoreTls: boolean;
  sslWarnDays: number;
  notify: boolean;
  enabled: boolean;
}

interface Monitor extends MonitorForm {
  id: string;
  status: Status;
  since: string;
  lastCheckAt: string | null;
  lastMs: number | null;
  lastStatus: number | null;
  lastError: string | null;
  checking: boolean;
  sslDaysLeft: number | null;
  sslExpiresAt: string | null;
  uptime: { h24: number | null; d7: number | null; d30: number | null };
  avgMs24h: number | null;
  recent: { t: number; ok: boolean; ms: number }[];
}

interface Incident { id: string; monitorId: string; name: string; target: string; startedAt: string; endedAt: string | null; reason: string }

interface Data {
  monitors: Monitor[];
  incidents: Incident[];
  summary: { total: number; up: number; down: number; paused: number; uptime24h: number | null };
  suggestions: { name: string; target: string }[];
}

interface TestResult { ok: boolean; ms: number; status: number | null; error: string | null; target: string; sslDaysLeft: number | null }

const EMPTY: MonitorForm = { name: '', type: 'http', target: '', intervalSec: 60, timeoutSec: 10, failThreshold: 2, expectStatus: '200-399', keyword: '', ignoreTls: false, sslWarnDays: 14, notify: true, enabled: true };

const INTERVALS: [number, string][] = [[30, '30 giây'], [60, '1 phút'], [120, '2 phút'], [300, '5 phút'], [600, '10 phút'], [1800, '30 phút'], [3600, '1 giờ']];

const STATUS: Record<Status, { tone: Tone; label: string }> = {
  up: { tone: 'green', label: 'Hoạt động' },
  down: { tone: 'red', label: 'Đang sập' },
  pending: { tone: 'amber', label: 'Đang chờ' },
  paused: { tone: 'slate', label: 'Tạm dừng' },
};

const pct = (v: number | null) => (v === null ? '—' : `${v.toFixed(v === 100 ? 0 : 2)}%`);
const pctTone = (v: number | null) => (v === null ? 'text-slate-500' : v >= 99.5 ? 'text-emerald-300' : v >= 95 ? 'text-amber-300' : 'text-red-300');

function span(fromIso: string, toIso: string | null): string {
  const s = Math.max(0, Math.round(((toIso ? new Date(toIso).getTime() : Date.now()) - new Date(fromIso).getTime()) / 1000));
  if (s < 90) return `${s} giây`;
  if (s < 5400) return `${Math.round(s / 60)} phút`;
  if (s < 172800) return `${(s / 3600).toFixed(1)} giờ`;
  return `${Math.round(s / 86400)} ngày`;
}

/** Thanh nhịp tim: mỗi vạch là một lần kiểm tra gần đây */
function Heartbeat({ points, slots = 40 }: { points: Monitor['recent']; slots?: number }) {
  const shown = points.slice(-slots);
  const blanks = Math.max(0, slots - shown.length);
  return (
    <div className="flex h-7 items-stretch gap-[2px]">
      {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} className="w-1.5 flex-1 rounded-sm bg-slate-800/80" />)}
      {shown.map((p) => (
        <span
          key={p.t}
          data-tip={`${new Date(p.t).toLocaleTimeString('vi-VN')} · ${p.ok ? `${p.ms} ms` : 'lỗi'}`}
          className={cn('w-1.5 flex-1 rounded-sm transition hover:opacity-70', p.ok ? 'bg-zen-green' : 'bg-zen-red')}
        />
      ))}
    </div>
  );
}

function Stat({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={cn('mono truncate text-sm font-bold text-slate-100', className)}>{value}</p>
    </div>
  );
}

function SslBadge({ days }: { days: number | null }) {
  if (days === null) return null;
  const tone: Tone = days < 0 ? 'red' : days <= 14 ? 'amber' : 'green';
  return (
    <Badge tone={tone}>
      <Lock className="size-3" />
      {days < 0 ? `SSL hết hạn ${-days} ngày` : `SSL còn ${days} ngày`}
    </Badge>
  );
}

function MonitorCard({ m, busy, onCheck, onToggle, onEdit, onDelete }: { m: Monitor; busy: boolean; onCheck: () => void; onToggle: () => void; onEdit: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const st = STATUS[m.status];
  const okPoints = m.recent.filter((p) => p.ok).map((p) => p.ms);
  return (
    <div className={cn('glass overflow-hidden', m.status === 'down' && 'border-zen-red/40')}>
      <div className="flex flex-col gap-3 p-3.5 sm:p-4 lg:flex-row lg:items-center lg:gap-5">
        <div className="flex min-w-0 items-center gap-3 lg:w-72 lg:shrink-0">
          <StatusDot tone={st.tone} pulse={m.status === 'up' || m.status === 'down'} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-bold text-white">{m.name}</span>
              <Badge tone={st.tone}>{st.label}</Badge>
            </div>
            <p className="mono mt-0.5 flex items-center gap-1 truncate text-xs text-slate-400">
              {m.type === 'http' ? <Globe className="size-3 shrink-0" /> : <Network className="size-3 shrink-0" />}
              <span className="truncate">{m.target}</span>
            </p>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <Heartbeat points={m.recent} />
          <p className="mt-1 truncate text-[11px] text-slate-500">
            {m.status === 'down' && m.lastError ? <span className="text-red-300">{m.lastError} · sập {span(m.since, null)}</span> : m.lastCheckAt ? `Kiểm tra ${formatRelative(m.lastCheckAt)} · mỗi ${INTERVALS.find(([v]) => v === m.intervalSec)?.[1] ?? `${m.intervalSec} giây`}` : 'Chưa kiểm tra lần nào'}
          </p>
        </div>

        <div className="grid grid-cols-4 gap-3 lg:w-80 lg:shrink-0">
          <Stat label="Phản hồi" value={m.lastMs === null ? '—' : `${m.lastMs} ms`} />
          <Stat label="24 giờ" value={pct(m.uptime.h24)} className={pctTone(m.uptime.h24)} />
          <Stat label="7 ngày" value={pct(m.uptime.d7)} className={pctTone(m.uptime.d7)} />
          <Stat label="30 ngày" value={pct(m.uptime.d30)} className={pctTone(m.uptime.d30)} />
        </div>

        <div className="flex items-center justify-end gap-0.5">
          <IconButton icon={RefreshCw} title="Kiểm tra ngay" onClick={onCheck} disabled={busy || !m.enabled} className={cn((busy || m.checking) && '[&>svg]:animate-spin')} />
          <IconButton icon={m.enabled ? Pause : Play} title={m.enabled ? 'Tạm dừng giám sát' : 'Tiếp tục giám sát'} onClick={onToggle} />
          <IconButton icon={Pencil} title="Sửa" onClick={onEdit} />
          <IconButton icon={Trash2} title="Xoá" onClick={onDelete} className="hover:text-red-300" />
          <IconButton icon={ChevronDown} title={open ? 'Thu gọn' : 'Xem chi tiết'} onClick={() => setOpen(!open)} className={cn('[&>svg]:transition', open && '[&>svg]:rotate-180')} />
        </div>
      </div>

      {open && (
        <div className="grid gap-4 border-t border-slate-700/40 bg-ink-950/40 p-3.5 sm:p-4 lg:grid-cols-[1fr_280px]">
          <div>
            <p className="mb-2 text-xs font-semibold text-slate-400">Thời gian phản hồi ({okPoints.length} lần kiểm tra gần nhất)</p>
            {okPoints.length >= 2 ? <AreaChart series={[{ values: okPoints, color: 'blue' }]} height={110} /> : <p className="py-8 text-center text-xs text-slate-500">Chưa đủ dữ liệu để vẽ biểu đồ.</p>}
            {okPoints.length >= 2 && (
              <p className="mono mt-1.5 text-[11px] text-slate-500">
                thấp nhất {Math.min(...okPoints)} ms · trung bình {Math.round(okPoints.reduce((a, b) => a + b, 0) / okPoints.length)} ms · cao nhất {Math.max(...okPoints)} ms
              </p>
            )}
          </div>
          <dl className="space-y-2 text-xs">
            {[
              ['Trạng thái từ', `${formatDate(m.since)} (${span(m.since, null)})`],
              ['Phản hồi TB 24 giờ', m.avgMs24h === null ? '—' : `${m.avgMs24h} ms`],
              ...(m.type === 'http' ? [['Mã HTTP gần nhất', m.lastStatus === null ? '—' : String(m.lastStatus)], ['Mã chấp nhận', m.expectStatus], ['Từ khoá', m.keyword || 'không kiểm tra']] : []),
              ['Coi là sập sau', `${m.failThreshold} lần lỗi liên tiếp`],
              ['Thời gian chờ', `${m.timeoutSec} giây`],
              ['Thông báo', m.notify ? 'Gửi qua kênh Cảnh báo' : 'Tắt'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="shrink-0 text-slate-500">{k}</dt>
                <dd className="mono truncate text-right text-slate-200">{v}</dd>
              </div>
            ))}
            {m.sslDaysLeft !== null && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <SslBadge days={m.sslDaysLeft} />
                <span className="mono text-slate-400">{formatDate(m.sslExpiresAt, false)}</span>
              </div>
            )}
          </dl>
        </div>
      )}
    </div>
  );
}

function MonitorModal({ initial, id, onClose, onSaved }: { initial: MonitorForm; id: string | null; onClose: () => void; onSaved: () => void }) {
  const { toast } = useFeedback();
  const [form, setForm] = useState<MonitorForm>(initial);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const set = <K extends keyof MonitorForm>(key: K, value: MonitorForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setResult(null);
  };
  const isHttps = form.type === 'http' && !/^http:\/\//i.test(form.target.trim());

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      setResult(await post<TestResult>('/api/uptime/test', form, { timeout: 70_000 }));
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await (id ? put(`/api/uptime/${id}`, form) : post('/api/uptime', form));
      toast(id ? 'Đã lưu thay đổi' : 'Đã thêm mục giám sát', 'success');
      onSaved();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={id ? 'Sửa mục giám sát' : 'Thêm mục giám sát'}
      footer={
        <>
          <Button icon={Zap} onClick={test} loading={testing} disabled={!form.target.trim()}>Kiểm tra thử</Button>
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button variant="primary" onClick={save} loading={saving} disabled={!form.target.trim()}>{id ? 'Lưu' : 'Thêm'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Loại kiểm tra">
          <div className="grid grid-cols-2 gap-2">
            {([['http', 'Website / API (HTTP)', 'Gọi URL, kiểm tra mã trạng thái, từ khoá, hạn SSL', Globe], ['tcp', 'Cổng dịch vụ (TCP)', 'MySQL, Redis, SSH, game server... chỉ cần mở được kết nối', Network]] as const).map(([value, label, hint, Icon]) => (
              <button
                key={value}
                type="button"
                onClick={() => set('type', value)}
                className={cn('flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition', form.type === value ? 'border-zen-blue bg-zen-blue/15 text-white' : 'border-slate-700/60 text-slate-400 hover:text-white')}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold"><Icon className="size-3.5" />{label}</span>
                <span className="text-[11px] text-slate-400">{hint}</span>
              </button>
            ))}
          </div>
        </Field>

        <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
          <Field label={form.type === 'http' ? 'URL' : 'Địa chỉ host:port'} hint={form.type === 'http' ? 'Không ghi http(s):// thì mặc định dùng https://' : 'Ví dụ 127.0.0.1:3306 hoặc db.example.com:5432'}>
            <input className="input mono" autoFocus value={form.target} onChange={(e) => set('target', e.target.value)} placeholder={form.type === 'http' ? 'https://example.com/health' : '127.0.0.1:3306'} />
          </Field>
          <Field label="Tên hiển thị" hint="Bỏ trống = lấy theo địa chỉ">
            <input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Trang chủ" />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Kiểm tra mỗi">
            <Select value={form.intervalSec} onChange={(e) => set('intervalSec', Number(e.target.value))}>
              {!INTERVALS.some(([v]) => v === form.intervalSec) && <option value={form.intervalSec}>{form.intervalSec} giây</option>}
              {INTERVALS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </Select>
          </Field>
          <Field label="Thời gian chờ (giây)">
            <input className="input mono" type="number" min={2} max={60} value={form.timeoutSec} onChange={(e) => set('timeoutSec', Number(e.target.value))} />
          </Field>
          <Field label="Sập sau số lần lỗi" hint="Lỗi liên tiếp mới báo">
            <input className="input mono" type="number" min={1} max={10} value={form.failThreshold} onChange={(e) => set('failThreshold', Number(e.target.value))} />
          </Field>
        </div>

        {form.type === 'http' && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Mã trạng thái chấp nhận" hint="Dải 200-399 hoặc liệt kê 200,301,401">
                <input className="input mono" value={form.expectStatus} onChange={(e) => set('expectStatus', e.target.value)} />
              </Field>
              <Field label="Từ khoá phải có (tuỳ chọn)" hint="Trang trả 200 nhưng thiếu chữ này vẫn tính là lỗi">
                <input className="input" value={form.keyword} onChange={(e) => set('keyword', e.target.value)} placeholder="vd: Đăng nhập" />
              </Field>
            </div>
            {isHttps && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Báo khi SSL còn (ngày)" hint="0 = không theo dõi hạn chứng chỉ">
                  <input className="input mono" type="number" min={0} max={90} value={form.sslWarnDays} onChange={(e) => set('sslWarnDays', Number(e.target.value))} />
                </Field>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-700/50 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-200">Bỏ qua lỗi chứng chỉ</p>
                    <p className="text-xs text-slate-500">Dùng cho chứng chỉ tự ký</p>
                  </div>
                  <Toggle checked={form.ignoreTls} onChange={(v) => set('ignoreTls', v)} label="Bỏ qua lỗi chứng chỉ" />
                </div>
              </div>
            )}
          </>
        )}

        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-700/50 px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-200">Gửi thông báo khi sập / phục hồi</p>
            <p className="text-xs text-slate-500">
              Dùng kênh Telegram / Discord / Webhook ở trang <Link to="/alerts" className="text-blue-300 hover:underline">Cảnh báo</Link>
            </p>
          </div>
          <Toggle checked={form.notify} onChange={(v) => set('notify', v)} label="Gửi thông báo" />
        </div>

        {result && (
          <Notice tone={result.ok ? 'green' : 'red'}>
            {result.ok ? (
              <>
                <b className="text-emerald-300">Hoạt động tốt</b> · phản hồi <span className="mono">{result.ms} ms</span>
                {result.status !== null && <> · HTTP <span className="mono">{result.status}</span></>}
                {result.sslDaysLeft !== null && <> · SSL còn <span className="mono">{result.sslDaysLeft}</span> ngày</>}
              </>
            ) : (
              <>
                <b className="text-red-300">Không đạt</b> · {result.error} <span className="mono text-slate-500">({result.ms} ms)</span>
              </>
            )}
            <p className="mono mt-0.5 break-all text-xs text-slate-500">{result.target}</p>
          </Notice>
        )}
      </div>
    </Modal>
  );
}

export default function Uptime() {
  const { data, error, loading, reload } = useApi<Data>('/api/uptime', 10_000);
  const { toast, confirm, run } = useFeedback();
  const [editing, setEditing] = useState<{ id: string | null; form: MonitorForm } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (!data) return error ? <ErrorBox message={error} onRetry={reload} /> : <Spinner />;
  const { monitors, incidents, summary, suggestions } = data;

  const check = async (m: Monitor) => {
    setBusy(m.id);
    try {
      const r = await post<Monitor>(`/api/uptime/${m.id}/check`, {}, { timeout: 70_000 });
      toast(r.lastError ? `${m.name}: ${r.lastError}` : `${m.name}: phản hồi ${r.lastMs} ms`, r.lastError ? 'error' : 'success');
      await reload();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const toggle = (m: Monitor) => run(async () => {
    await put(`/api/uptime/${m.id}`, { enabled: !m.enabled });
    await reload();
  }, m.enabled ? `Đã tạm dừng ${m.name}` : `Đã tiếp tục giám sát ${m.name}`);

  const remove = async (m: Monitor) => {
    if (!(await confirm({ title: 'Xoá mục giám sát', message: <>Xoá <b>{m.name}</b> cùng toàn bộ lịch sử uptime và sự cố của nó?</>, confirmLabel: 'Xoá', danger: true }))) return;
    await run(async () => {
      await del(`/api/uptime/${m.id}`);
      await reload();
    }, 'Đã xoá');
  };

  const addSuggestion = (s: { name: string; target: string }) => run(async () => {
    await post('/api/uptime', { ...EMPTY, name: s.name, target: s.target });
    await reload();
  }, `Đã thêm ${s.name}`);

  const clearIncidents = async () => {
    if (!(await confirm({ title: 'Xoá lịch sử sự cố', message: 'Xoá mọi sự cố đã kết thúc? Sự cố đang diễn ra được giữ lại.', confirmLabel: 'Xoá', danger: true }))) return;
    await run(async () => {
      await del('/api/uptime-incidents');
      await reload();
    }, 'Đã xoá lịch sử sự cố');
  };

  const tiles: { label: string; value: string; tone: string }[] = [
    { label: 'Đang giám sát', value: String(summary.total - summary.paused), tone: 'text-white' },
    { label: 'Hoạt động', value: String(summary.up), tone: 'text-emerald-300' },
    { label: 'Đang sập', value: String(summary.down), tone: summary.down ? 'text-red-300' : 'text-slate-400' },
    { label: 'Uptime 24 giờ', value: pct(summary.uptime24h), tone: pctTone(summary.uptime24h) },
  ];

  return (
    <div>
      <PageHeader
        icon={Activity}
        title="Giám sát Uptime"
        description="VPS tự kiểm tra website, API và cổng dịch vụ theo chu kỳ; báo ngay khi sập, khi phục hồi và khi chứng chỉ SSL sắp hết hạn."
        actions={
          <>
            <Button icon={RefreshCw} onClick={() => void reload()} loading={loading}>Làm mới</Button>
            <Button variant="primary" icon={Plus} onClick={() => setEditing({ id: null, form: EMPTY })}>Thêm giám sát</Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:mb-6 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="glass px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t.label}</p>
            <p className={cn('mono mt-1 text-2xl font-extrabold', t.tone)}>{t.value}</p>
          </div>
        ))}
      </div>

      {suggestions.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-zen-blue/25 bg-zen-blue/5 px-4 py-3">
          <span className="text-xs font-semibold text-slate-300">Website của bạn chưa được giám sát:</span>
          {suggestions.map((s) => (
            <button key={s.target} onClick={() => void addSuggestion(s)} data-tip={`Thêm ${s.target}`} className="mono inline-flex items-center gap-1 rounded-lg border border-zen-blue/30 bg-zen-blue/10 px-2 py-1 text-xs text-blue-200 transition hover:bg-zen-blue/20">
              <Plus className="size-3" />
              {s.name}
            </button>
          ))}
        </div>
      )}

      {monitors.length === 0 ? (
        <Card>
          <EmptyState
            icon={Activity}
            title="Chưa có mục giám sát nào"
            description="Thêm URL website / API hoặc một cổng dịch vụ (MySQL, Redis, SSH...). ZenPanel sẽ kiểm tra đều đặn và báo cho bạn khi có sự cố."
            action={<Button variant="primary" icon={Plus} onClick={() => setEditing({ id: null, form: EMPTY })}>Thêm giám sát đầu tiên</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {monitors.map((m) => (
            <MonitorCard
              key={m.id}
              m={m}
              busy={busy === m.id}
              onCheck={() => void check(m)}
              onToggle={() => void toggle(m)}
              onEdit={() => setEditing({ id: m.id, form: { name: m.name, type: m.type, target: m.target, intervalSec: m.intervalSec, timeoutSec: m.timeoutSec, failThreshold: m.failThreshold, expectStatus: m.expectStatus, keyword: m.keyword, ignoreTls: m.ignoreTls, sslWarnDays: m.sslWarnDays, notify: m.notify, enabled: m.enabled } })}
              onDelete={() => void remove(m)}
            />
          ))}
        </div>
      )}

      <Card
        className="mt-4 sm:mt-6"
        title="Lịch sử sự cố"
        icon={History}
        bodyClassName="p-0 sm:p-0"
        actions={incidents.some((i) => i.endedAt) && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => void clearIncidents()}>Xoá lịch sử</Button>}
      >
        {incidents.length === 0 ? (
          <EmptyState title="Chưa ghi nhận sự cố nào" description="Mỗi lần một mục giám sát sập sẽ được ghi lại ở đây kèm lý do và thời gian gián đoạn." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr>
                  <th className={th}>Mục giám sát</th>
                  <th className={th}>Bắt đầu</th>
                  <th className={th}>Gián đoạn</th>
                  <th className={th}>Lý do</th>
                </tr>
              </thead>
              <tbody>
                {incidents.slice(0, 50).map((i) => (
                  <tr key={i.id} className={tr}>
                    <td className={td}>
                      <p className="font-semibold text-slate-100">{i.name}</p>
                      <p className="mono max-w-[260px] truncate text-xs text-slate-500">{i.target}</p>
                    </td>
                    <td className={cn(td, 'mono whitespace-nowrap text-slate-300')}>{formatDate(i.startedAt)}</td>
                    <td className={cn(td, 'whitespace-nowrap')}>
                      {i.endedAt ? <span className="mono text-slate-300">{span(i.startedAt, i.endedAt)}</span> : <Badge tone="red">Đang diễn ra · {span(i.startedAt, null)}</Badge>}
                    </td>
                    <td className={cn(td, 'text-slate-300')}>{i.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing && (
        <MonitorModal
          key={editing.id ?? 'new'}
          id={editing.id}
          initial={editing.form}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reload();
          }}
        />
      )}
    </div>
  );
}
