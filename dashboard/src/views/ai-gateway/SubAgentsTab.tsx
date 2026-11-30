// ZenPanel - AI Gateway (SubAgentsTab)
import { useState, type FormEvent } from 'react';
import { Bot, MessageSquare, Plus, Save, Trash2, X } from 'lucide-react';
import { useFeedback } from '../../components/feedback';
import { Badge, Button, CopyButton, EmptyState, Field, IconButton, Notice, Select, Spinner } from '../../components/ui';
import { del, post } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { type AiModel, type SubAgent, ProviderLogo } from './shared';

export function SubAgentsTab({ models, onTry }: { models: AiModel[]; onTry: (model: string) => void }) {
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
