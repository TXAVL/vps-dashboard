// ZenPanel - AI Gateway (PlaygroundTab)
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FileCode, AlertTriangle, Copy, MessageSquare, RotateCw, Send, Sparkles, Trash2, X } from 'lucide-react';
import { Button, Card, EmptyState, ErrorBox, Field, Select, cn } from '../../components/ui';
import { getToken } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { RichText } from '../../components/rich/RichText';
import { type AiModel, type SubAgent, ProviderLogo } from './shared';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  error?: string;
}

export function PlaygroundTab({ initialModel, models }: { initialModel: string; models: AiModel[] }) {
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
