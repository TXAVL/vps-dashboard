// ZenPanel - AI Gateway (ProvidersTab)
import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Clock, Plus, RefreshCw, RotateCw, Save, Trash2, Users } from 'lucide-react';
import { useFeedback } from '../../components/feedback';
import { Badge, Button, CopyButton, ErrorBox, IconButton, Select, Spinner, cn } from '../../components/ui';
import { del, get, post, put } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import type { AiAccountKey, AiProvider } from '../../lib/types';
import { type AiModel, type GatewaySettings, ProviderLogo } from './shared';

export function ProviderCard({ p, onChanged }: { p: AiProvider; onChanged: (list: AiProvider[]) => void }) {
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

export interface OpenRouterStatus {
  configured: boolean;
  credits: { totalCredits: number; totalUsage: number; remaining: number } | null;
  keyInfo: { label: string; isFreeTier: boolean; limit: number | null; limitRemaining: number | null; usage: number; usageDaily: number; usageMonthly: number } | null;
  freeModelsCount: number;
}

export function ProvidersTab({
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
