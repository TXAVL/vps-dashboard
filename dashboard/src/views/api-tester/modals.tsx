// ZenPanel - API Tester (modals)
import { useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { Button, Modal, cn } from '../../components/ui';
import type { KeyValue, RequestDef, Workspace } from './types';
import { uid, parseCurl, KeyValueEditor } from './helpers';

export function ImportCurlModal({ open, onClose, onImport }: { open: boolean; onClose: () => void; onImport: (req: RequestDef) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleImport = () => {
    if (!text.trim()) return;
    const parsed = parseCurl(text);
    if (!parsed || !parsed.url) {
      setError('Lệnh cURL không hợp lệ. Vui lòng kiểm tra lại định dạng (ví dụ: curl -X POST https://api.com -H "..." -d "...")');
      return;
    }
    const req: RequestDef = {
      id: uid(),
      name: `${parsed.method || 'GET'} ${parsed.url.split('?')[0].split('/').pop() || 'Request'}`,
      method: parsed.method || 'GET',
      url: parsed.url,
      params: parsed.params || [],
      headers: parsed.headers || [],
      auth: { type: 'none' },
      body: parsed.body || { mode: 'none', raw: '', form: [] },
    };
    onImport(req);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Import lệnh cURL (Kiểu Postman)" size="lg">
      <div className="space-y-3">
        <p className="text-xs text-slate-400">
          Dán lệnh cURL từ trình duyệt, terminal hoặc tài liệu API để tự động trích xuất Method, URL, Headers và Body:
        </p>
        <textarea
          rows={7}
          className="w-full rounded-xl border border-slate-700/60 bg-ink-950/80 p-3 text-xs mono text-slate-200 placeholder-slate-600 focus:border-zen-blue outline-none"
          placeholder="curl -X POST 'https://api.example.com/v1/users' \
  -H 'Content-Type: application/json' \
  -d '{&quot;name&quot;: &quot;ZenPanel&quot;}'"
          value={text}
          onChange={(e) => { setText(e.target.value); setError(null); }}
        />
        {error && <p className="text-xs text-red-400 font-semibold">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>Hủy</Button>
          <Button variant="primary" icon={Plus} onClick={handleImport} disabled={!text.trim()}>
            Nhập vào Request
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function QuickEnvModal({ open, onClose, zenVars, activeEnv, envs }: { open: boolean; onClose: () => void; zenVars: KeyValue[]; activeEnv: string | null; envs: Workspace['environments'] }) {
  const currentEnv = envs.find((e) => e.id === activeEnv);
  return (
    <Modal open={open} onClose={onClose} title="Xem nhanh Biến Môi Trường (Environment Quick Look)" size="md">
      <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-400 mb-2">Biến có sẵn của hệ thống ZenPanel</h4>
          <div className="space-y-1.5 rounded-xl border border-slate-700/60 bg-ink-950/60 p-2.5">
            {zenVars.map((v) => (
              <div key={v.key} className="flex items-center justify-between gap-2 text-xs mono">
                <span className="font-semibold text-amber-300">{`{{${v.key}}}`}</span>
                <span className="text-slate-400 truncate max-w-[240px]" title={v.value}>{v.key === 'apiKey' ? `${v.value.slice(0, 10)}…` : v.value}</span>
              </div>
            ))}
          </div>
        </div>

        {currentEnv && (
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-2">Biến môi trường: {currentEnv.name}</h4>
            {currentEnv.vars.length === 0 ? (
              <p className="text-xs text-slate-500">Môi trường này chưa có biến tự đặt.</p>
            ) : (
              <div className="space-y-1.5 rounded-xl border border-slate-700/60 bg-ink-950/60 p-2.5">
                {currentEnv.vars.map((v) => (
                  <div key={v.key} className="flex items-center justify-between gap-2 text-xs mono">
                    <span className="font-semibold text-indigo-300">{`{{${v.key}}}`}</span>
                    <span className="text-slate-300 truncate max-w-[240px]" title={v.value}>{v.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

export function EnvModal({ ws, zenVars, onSave, onClose }: { ws: Workspace; zenVars: KeyValue[]; onSave: (envs: Workspace['environments']) => void; onClose: () => void }) {
  const [envs, setEnvs] = useState(ws.environments);
  const [current, setCurrent] = useState(ws.environments[0]?.id ?? null);
  const env = envs.find((e) => e.id === current);
  return (
    <Modal open onClose={onClose} title="Môi trường & biến" size="lg">
      <div className="grid gap-4 md:grid-cols-[200px_minmax(0,1fr)]">
        <div className="space-y-1">
          <div className="rounded-lg bg-zen-blue/10 px-3 py-2 text-xs text-blue-200">ZenPanel AI Gateway (tự động)</div>
          {envs.map((e) => (
            <button key={e.id} onClick={() => setCurrent(e.id)} className={cn('block w-full truncate rounded-lg px-3 py-2 text-left text-sm', current === e.id ? 'bg-slate-700/60 text-white' : 'text-slate-400 hover:bg-slate-800')}>
              {e.name}
            </button>
          ))}
          <Button
            size="xs"
            variant="ghost"
            icon={Plus}
            onClick={() => {
              const id = uid();
              setEnvs([...envs, { id, name: `Môi trường ${envs.length + 1}`, vars: [] }]);
              setCurrent(id);
            }}
          >
            Thêm môi trường
          </Button>
        </div>
        <div className="space-y-3">
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Biến có sẵn (luôn dùng được)</div>
            <div className="space-y-1 rounded-xl border border-slate-700/50 bg-ink-950/50 p-2">
              {zenVars.map((v) => (
                <div key={v.key} className="mono flex gap-2 truncate text-xs">
                  <span className="text-amber-300">{`{{${v.key}}}`}</span>
                  <span className="truncate text-slate-400">{v.key === 'apiKey' ? `${v.value.slice(0, 8)}…` : v.value}</span>
                </div>
              ))}
            </div>
          </div>
          {env ? (
            <>
              <input className="input" value={env.name} onChange={(e) => setEnvs(envs.map((x) => (x.id === env.id ? { ...x, name: e.target.value } : x)))} />
              <KeyValueEditor rows={env.vars} onChange={(vars) => setEnvs(envs.map((x) => (x.id === env.id ? { ...x, vars } : x)))} keyPlaceholder="Tên biến" valuePlaceholder="Giá trị" />
              <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setEnvs(envs.filter((x) => x.id !== env.id))}>
                Xoá môi trường
              </Button>
            </>
          ) : (
            <p className="text-sm text-slate-500">Chọn hoặc thêm môi trường.</p>
          )}
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Huỷ
        </Button>
        <Button
          variant="primary"
          icon={Save}
          onClick={() => {
            onSave(envs);
            onClose();
          }}
        >
          Lưu
        </Button>
      </div>
    </Modal>
  );
}
