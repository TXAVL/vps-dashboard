// ZenPanel - AI Gateway (ModelsTab)
import { useMemo, useState } from 'react';
import { Boxes, LayoutGrid, ListOrdered, MessageSquare, Search, Star, Table2, Zap } from 'lucide-react';
import { Badge, Button, CopyButton, EmptyState, ErrorBox, IconButton, Select, Spinner, Toggle, cn, td, th, tr } from '../../components/ui';
import { useApi } from '../../lib/hooks';
import { type AiModel, type GatewaySettings, ctx, price, ProviderLogo } from './shared';

export function ModelsTab({ onTry, gateway, saveGateway }: { onTry: (model: string) => void; gateway: GatewaySettings; saveGateway: (patch: Partial<GatewaySettings>, msg: string) => Promise<void> }) {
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
