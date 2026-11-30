// ZenPanel - AI Gateway (ActivityTab)
import { useMemo, useState } from 'react';
import { Activity, Check, Copy, Download, RefreshCw, RotateCw, Search, Terminal, Trash2 } from 'lucide-react';
import { useFeedback } from '../../components/feedback';
import { Badge, Button, EmptyState, IconButton, Spinner, cn, td, th, tr } from '../../components/ui';
import { del } from '../../lib/api';
import { formatRelative } from '../../lib/format';
import { useApi } from '../../lib/hooks';
import { type GatewayLog, ProviderLogo } from './shared';

export function ActivityTab() {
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
