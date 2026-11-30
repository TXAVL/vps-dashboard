// ZenPanel - AI Gateway (ApiKeysTab)
import { useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, Plus, RefreshCw, Route, Trash2 } from 'lucide-react';
import { useFeedback } from '../../components/feedback';
import { Badge, Button, Card, CopyButton, EmptyState, Field, IconButton, Modal, Notice, Toggle, cn, td, th, tr } from '../../components/ui';
import { del, post, put } from '../../lib/api';
import { formatRelative, txaformat } from '../../lib/format';
import { useNow, usePanel } from '../../lib/panel';
import type { GatewayApiKeyView } from './shared';

export function getExpiryInfo(expiresAt: string | null, now = Date.now()): { label: string; fullCountdown: string; tone: 'green' | 'amber' | 'red' | 'blue'; isExpired: boolean } {
  if (!expiresAt) {
    return {
      label: 'Vĩnh viễn',
      fullCountdown: 'Khóa API vĩnh viễn (không bao giờ hết hạn)',
      tone: 'blue',
      isExpired: false,
    };
  }
  const target = new Date(expiresAt).getTime();
  const diffSec = Math.floor((target - now) / 1000);
  const isExpired = diffSec <= 0;
  const absSec = Math.abs(diffSec);
  const d = Math.floor(absSec / 86400);
  const h = Math.floor((absSec % 86400) / 3600);
  const m = Math.floor((absSec % 3600) / 60);
  const s = absSec % 60;

  const fullCountdown = isExpired
    ? `API Key đã hết hạn cách đây: ${d} ngày ${txaformat.pad2(h)} giờ ${txaformat.pad2(m)} phút ${txaformat.pad2(s)} giây (Thời điểm: ${txaformat.datetime(expiresAt)})`
    : `Thời gian sử dụng còn lại: ${d} ngày ${txaformat.pad2(h)} giờ ${txaformat.pad2(m)} phút ${txaformat.pad2(s)} giây (Hết hạn lúc: ${txaformat.datetime(expiresAt)})`;

  if (isExpired) {
    return { label: `Hết hạn (${txaformat.datetime(expiresAt, false)})`, fullCountdown, tone: 'red', isExpired: true };
  }
  if (d <= 3) {
    return { label: `Còn ${d} ngày ${txaformat.pad2(h)}h (${txaformat.datetime(expiresAt, false)})`, fullCountdown, tone: 'amber', isExpired: false };
  }
  return { label: `Còn ${d} ngày (${txaformat.datetime(expiresAt, false)})`, fullCountdown, tone: 'green', isExpired: false };
}

export function ApiKeysTab({
  keys,
  reloadKeys,
  createModalOpen,
  setCreateModalOpen,
  defaultKey = '',
}: {
  keys: GatewayApiKeyView[];
  reloadKeys: () => void;
  createModalOpen: boolean;
  setCreateModalOpen: (open: boolean) => void;
  defaultKey?: string;
}) {
  const { toast, confirm } = useFeedback();
  const { tunnel } = usePanel();
  const now = useNow(1000); // Cập nhật realtime từng giây
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);

  // Form state tạo key
  const [name, setName] = useState('');
  const [expiryOption, setExpiryOption] = useState<'never' | '1' | '3' | '7' | '14' | '30' | '60' | '90' | '180' | '365' | 'days' | 'custom'>('never');
  const [customDays, setCustomDays] = useState('14');
  const [customDate, setCustomDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const base = `${tunnel?.status === 'online' && tunnel.url ? tunnel.url : window.location.origin}/zen/v1`;
  const dockerBase = 'http://host.docker.internal:8000/zen/v1';

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      let expiresInDays: number | null = null;
      let customExpiresAt: string | null = null;

      if (expiryOption === 'custom') {
        if (!customDate || new Date(customDate).getTime() <= Date.now()) {
          toast('Vui lòng chọn ngày giờ hết hạn ở tương lai', 'error');
          setSubmitting(false);
          return;
        }
        customExpiresAt = new Date(customDate).toISOString();
      } else if (expiryOption === 'days') {
        const d = Number(customDays);
        if (!Number.isFinite(d) || d < 1 || d > 3650) {
          toast('Số ngày phải từ 1 đến 3650', 'error');
          setSubmitting(false);
          return;
        }
        expiresInDays = d;
      } else if (expiryOption !== 'never') {
        expiresInDays = parseInt(expiryOption, 10);
      }

      const res = await post<{ key: string; info: GatewayApiKeyView }>('/api/ai/gateway/keys', {
        name: name.trim() || undefined,
        expiresInDays,
        customExpiresAt,
      });

      // Mở modal hiển thị secret key (chỉ hiện 1 lần)
      setCreatedSecret(res.key);
      setCreateModalOpen(false);
      setName('');
      setExpiryOption('never');
      setCustomDate('');
      reloadKeys();
      toast('Đã tạo API Key thành công!', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopySecret = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
    } catch {
      const area = document.createElement('textarea');
      area.value = secret;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setCopiedKey(true);
    toast('Đã sao chép API Key vào clipboard!', 'success');
    setTimeout(() => setCopiedKey(false), 3000);
  };

  const handleToggle = async (key: GatewayApiKeyView) => {
    try {
      await put(`/api/ai/gateway/keys/${key.id}`, { enabled: !key.enabled });
      reloadKeys();
      toast(key.enabled ? `Đã tạm dừng API Key "${key.name}"` : `Đã kích hoạt API Key "${key.name}"`, 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleDelete = (key: GatewayApiKeyView) => {
    if (key.id === 'key_default') {
      toast('Khóa mặc định (Default Gateway Key) không thể xoá!', 'error');
      return;
    }
    void confirm({
      title: 'Xóa & Thu hồi API Key',
      message: `Bạn có chắc chắn muốn thu hồi API Key "${key.name}"?\nMọi ứng dụng (n8n, Dify, Bot AI...) đang dùng key này sẽ bị ngắt kết nối ngay lập tức!`,
      danger: true,
      confirmLabel: 'Thu hồi key',
    }).then(async (yes) => {
      if (!yes) return;
      await del(`/api/ai/gateway/keys/${key.id}`);
      reloadKeys();
      toast(`Đã thu hồi API Key "${key.name}"`, 'success');
    });
  };

  const sampleContent = 'Xin chào ZenPanel AI Gateway! Hãy kiểm tra hệ thống và cho tôi 1 lời khuyên tối ưu máy chủ VPS ngắn gọn.';
  const effectiveKey = defaultKey || '<API_KEY_CỦA_BẠN>';
  const curlCommand = `curl ${base}/chat/completions \\
  -H "Authorization: Bearer ${effectiveKey}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "auto",
    "messages": [{"role": "user", "content": "${sampleContent}"}]
  }'`;

  const handleCopyCurl = async () => {
    try {
      await navigator.clipboard.writeText(curlCommand);
    } catch {
      const area = document.createElement('textarea');
      area.value = curlCommand;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setCopiedCurl(true);
    toast('Đã sao chép cURL (đã tự điền Default API Key và câu lệnh mẫu)!', 'success');
    setTimeout(() => setCopiedCurl(false), 2500);
  };

  const activeKeysCount = keys.filter((k) => k.enabled && !getExpiryInfo(k.expiresAt, now).isExpired).length;

  return (
    <div className="space-y-4">
      {/* Banner & Nút Tạo Key */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-500/30 bg-gradient-to-r from-indigo-950/50 via-slate-900 to-purple-950/40 p-4 shadow-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-extrabold text-white">Quản lý Cấp phát API Keys</h3>
            <Badge tone="blue" className="text-xs">Format: tzp_live_*</Badge>
          </div>
          <p className="text-xs text-slate-300">
            Tạo và phân bổ API Key riêng biệt cho từng website, workflow n8n, AI Agent hoặc ứng dụng ngoài. Đặt hạn dùng và thu hồi bất kỳ lúc nào.
          </p>
        </div>
        <Button
          onClick={() => setCreateModalOpen(true)}
          icon={Plus}
          className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold shadow-lg shadow-indigo-900/50"
        >
          Tạo API Key mới
        </Button>
      </div>

      {/* Thẻ thống kê */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Tổng số API Keys', String(keys.length), 'khóa đã được cấp'],
          ['Đang hoạt động', String(activeKeysCount), 'sẵn sàng xác thực'],
          ['Khóa vĩnh viễn', String(keys.filter((k) => !k.expiresAt).length), 'không hết hạn'],
          ['Khóa có thời hạn', String(keys.filter((k) => k.expiresAt).length), 'tự động hết hạn khi tới ngày'],
        ].map(([label, val, sub]) => (
          <div key={label} className="glass p-3.5">
            <div className="text-xs text-slate-400">{label}</div>
            <div className="mono text-lg font-black text-white mt-0.5">{val}</div>
            <div className="text-[11px] text-slate-500">{sub}</div>
          </div>
        ))}
      </div>

      {/* Bảng danh sách Keys */}
      <Card
        title={`Danh sách API Keys (${keys.length})`}
        icon={KeyRound}
        actions={
          <div className="flex items-center gap-2">
            <Button size="xs" variant="ghost" icon={RefreshCw} onClick={reloadKeys}>
              Làm mới
            </Button>
            <Button size="xs" icon={Plus} onClick={() => setCreateModalOpen(true)} className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold">
              Tạo key mới
            </Button>
          </div>
        }
      >
        {keys.length === 0 ? (
          <EmptyState
            icon={KeyRound}
            title="Chưa có API Key nào"
            description="Tạo API Key đầu tiên để kết nối n8n, Dify, Flowise, hoặc AI Agent từ website ngoài vào ZenPanel."
            action={<Button icon={Plus} onClick={() => setCreateModalOpen(true)}>Tạo API Key mới</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className={tr}>
                  <th className={th}>Tên Khóa</th>
                  <th className={th}>Mã Khóa (Secret)</th>
                  <th className={th}>Hạn sử dụng</th>
                  <th className={th}>Lần dùng cuối</th>
                  <th className={th}>Ngày tạo</th>
                  <th className={th}>Trạng thái</th>
                  <th className={cn(th, 'text-right')}>Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {keys.map((k) => {
                  const expiry = getExpiryInfo(k.expiresAt, now);
                  return (
                    <tr key={k.id} className="hover:bg-slate-900/40 transition">
                      <td className={cn(td, 'font-semibold text-white')}>
                        <div className="flex items-center gap-2">
                          <span>{k.name}</span>
                          {k.id === 'key_default' && (
                            <Badge tone="blue" className="text-[10px]">Mặc định</Badge>
                          )}
                        </div>
                      </td>
                      <td className={td}>
                        <div className="mono flex items-center gap-1.5 text-slate-300 bg-black/40 px-2 py-1 rounded border border-slate-800 max-w-fit">
                          <span>{k.masked}</span>
                        </div>
                      </td>
                      <td className={td}>
                        <div data-tip={expiry.fullCountdown} className="inline-block cursor-default">
                          <Badge tone={expiry.tone} className="text-[11px] font-medium transition hover:scale-105">
                            {expiry.label}
                          </Badge>
                        </div>
                      </td>
                      <td className={cn(td, 'text-slate-400')}>
                        {k.lastUsedAt ? formatRelative(k.lastUsedAt) : 'Chưa sử dụng'}
                      </td>
                      <td className={cn(td, 'text-slate-400')}>
                        {new Date(k.createdAt).toLocaleDateString('vi-VN')}
                      </td>
                      <td className={td}>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <Toggle checked={k.enabled} onChange={() => void handleToggle(k)} />
                          <span className={k.enabled ? 'text-emerald-400 font-medium' : 'text-slate-500'}>
                            {k.enabled ? (expiry.isExpired ? 'Hết hạn' : 'Đang bật') : 'Đã tắt'}
                          </span>
                        </label>
                      </td>
                      <td className={cn(td, 'text-right')}>
                        {k.id === 'key_default' ? (
                          <div
                            className="inline-block"
                            data-tip="Khóa mặc định (Default Gateway Key) không thể xoá để đảm bảo hệ thống và các dịch vụ cốt lõi không bị mất kết nối"
                          >
                            <button
                              type="button"
                              disabled
                              className="inline-flex size-8 items-center justify-center rounded-lg text-slate-600 opacity-25 cursor-not-allowed transition"
                              aria-label="Khóa mặc định không thể xóa"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        ) : (
                          <IconButton
                            icon={Trash2}
                            className="text-red-400 hover:text-red-300"
                            onClick={() => handleDelete(k)}
                            title="Thu hồi / Xóa API Key này"
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Card Hướng dẫn tích hợp Endpoint AI Gateway */}
      <Card title="Hướng dẫn sử dụng Endpoint AI Gateway với API Key" icon={Route}>
        <div className="space-y-3 text-xs text-slate-300">
          <Notice tone="blue">
            Bất kỳ AI Agent nào (n8n, Flowise, Dify, AutoGPT, Chatbot website...) chỉ cần cấu hình 2 thông tin: <strong>Base URL</strong> và <strong>API Key</strong> là có thể sử dụng toàn bộ sức mạnh của các model và Sub-Agents trong ZenPanel.
          </Notice>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-slate-700 bg-slate-950/70 p-3 space-y-2">
              <div className="font-bold text-white flex items-center justify-between">
                <span>1. Base URL (Public / Mạng ngoài / Cloud):</span>
                <CopyButton value={base} label="Sao chép" />
              </div>
              <div className="mono rounded bg-black/60 p-2 text-indigo-300 break-all select-all">
                {base}
              </div>
              <p className="text-[11px] text-slate-400">
                Dùng khi AI Agent hoặc website nằm ở máy tính khác, hoặc qua mạng Internet.
              </p>
            </div>

            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-3 space-y-2">
              <div className="font-bold text-emerald-300 flex items-center justify-between">
                <span>2. Base URL Docker Internal (n8n, Dify trên cùng VPS):</span>
                <CopyButton value={dockerBase} label="Sao chép" />
              </div>
              <div className="mono rounded bg-black/60 p-2 text-emerald-300 break-all select-all">
                {dockerBase}
              </div>
              <p className="text-[11px] text-slate-400">
                Khuyên dùng tối ưu tốc độ, kết nối trực tiếp trong mạng nội bộ Docker.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-black/60 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
              <div className="font-bold text-white flex items-center gap-2">
                <span>Cách gọi API chuẩn OpenAI:</span>
                {defaultKey ? (
                  <Badge tone="green" className="text-[10px]">
                    Sẵn sàng Default Key
                  </Badge>
                ) : null}
              </div>
              <button
                type="button"
                onClick={handleCopyCurl}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer',
                  copiedCurl
                    ? 'bg-emerald-600 text-white shadow-emerald-900/50 scale-105'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-900/40 hover:scale-105'
                )}
                data-tip="Sao chép câu lệnh cURL (tự động điền sẵn Default API Key & câu lệnh mẫu có thể chạy ngay)"
              >
                {copiedCurl ? <Check className="size-3.5 animate-bounce" /> : <Copy className="size-3.5" />}
                <span>{copiedCurl ? 'Đã sao chép cURL!' : 'Sao chép mã nhanh'}</span>
              </button>
            </div>
            <pre className="mono overflow-x-auto text-emerald-300 text-[11px] leading-relaxed p-2.5 rounded-lg bg-black/40 border border-slate-800/80">
              {curlCommand}
            </pre>
            <p className="text-[11px] text-slate-400">
              * Thay <code className="text-indigo-300">auto</code> bằng bất kỳ model nào: <code className="text-white">gemini/gemini-3.5-flash-lite</code>, <code className="text-white">anthropic/claude-3-7-sonnet</code>, <code className="text-white">openai/gpt-4o</code> hoặc Sub-Agent <code className="text-purple-300">agent/tên_agent</code>.
            </p>
          </div>
        </div>
      </Card>

      {/* MODAL 1: TẠO API KEY MỚI */}
      <Modal
        open={createModalOpen}
        title="Tạo API Key Mới Cho ZenPanel AI Gateway"
        onClose={() => !submitting && setCreateModalOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <Notice tone="blue">
            Khóa API mới sẽ được tạo với định dạng chuẩn <code className="mono font-bold">tzp_live_...</code>. Bạn có thể chọn thời hạn tự động hết hạn cho khóa này.
          </Notice>

          <Field label="Tên API Key (Gợi nhớ mục đích sử dụng)">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: n8n Production Workflow, Dify Chatbot, Webhook CSKH..."
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              autoFocus
            />
          </Field>

          <div className="space-y-2">
            <label className="font-semibold text-slate-200">Thời hạn sử dụng (Expiration)</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                { id: 'never', label: 'Vĩnh viễn', sub: 'Không bao giờ hết hạn' },
                { id: '1', label: '24 giờ', sub: 'Dùng thử' },
                { id: '3', label: '3 ngày', sub: 'Ngắn hạn' },
                { id: '7', label: '7 ngày', sub: 'Thử nghiệm ngắn hạn' },
                { id: '14', label: '14 ngày', sub: '2 tuần' },
                { id: '30', label: '30 ngày', sub: 'Khuyên dùng' },
                { id: '60', label: '60 ngày', sub: '2 tháng' },
                { id: '90', label: '90 ngày', sub: '3 tháng' },
                { id: '180', label: '180 ngày', sub: '6 tháng' },
                { id: '365', label: '1 năm', sub: '365 ngày' },
                { id: 'days', label: 'Số ngày...', sub: 'Tự nhập 1 - 3650' },
                { id: 'custom', label: 'Ngày giờ...', sub: 'Chọn thời điểm cụ thể' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExpiryOption(opt.id as typeof expiryOption)}
                  className={cn(
                    'flex flex-col items-start p-2.5 rounded-xl border text-left transition cursor-pointer',
                    expiryOption === opt.id
                      ? 'border-indigo-500 bg-indigo-950/60 ring-2 ring-indigo-500/30'
                      : 'border-slate-800 bg-slate-900/60 hover:border-slate-700 text-slate-400'
                  )}
                >
                  <span className={cn('font-bold text-xs', expiryOption === opt.id ? 'text-white' : 'text-slate-300')}>
                    {opt.label}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5">{opt.sub}</span>
                </button>
              ))}
            </div>

            {expiryOption === 'days' && (
              <div className="mt-2.5 space-y-1">
                <label className="text-[11px] text-slate-400">Số ngày sử dụng:</label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={customDays}
                  onChange={(e) => setCustomDays(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            {expiryOption === 'custom' && (
              <div className="mt-2.5 space-y-1">
                <label className="text-[11px] text-slate-400">Chọn ngày giờ hết hạn:</label>
                <input
                  type="datetime-local"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  required
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setCreateModalOpen(false)} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" icon={Plus} disabled={submitting} className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold">
              {submitting ? 'Đang tạo...' : 'Tạo API Key'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL 2: HIỂN THỊ SECRET KEY MỚI (CHỈ HIỆN 1 LẦN DUY NHẤT) */}
      <Modal
        open={Boolean(createdSecret)}
        title="🎉 API Key Đã Được Tạo Thành Công!"
        onClose={() => setCreatedSecret(null)}
      >
        <div className="space-y-4 text-xs">
          {/* Cảnh báo bảo mật quan trọng */}
          <div className="rounded-xl border border-amber-500/50 bg-amber-950/40 p-3.5 space-y-1.5 text-amber-200">
            <div className="flex items-center gap-2 font-bold text-sm text-amber-300">
              <span>⚠️ LƯU Ý BẢO MẬT: CHỈ HIỂN THỊ 1 LẦN DUY NHẤT</span>
            </div>
            <p className="text-xs leading-relaxed text-amber-200/90">
              Vì lý do an toàn bảo mật, bạn chỉ có thể <strong>xem và sao chép mã khóa này MỘT LẦN DUY NHẤT</strong> tại đây. Sau khi đóng cửa sổ này, hệ thống sẽ tự động che giấu mã khóa và bạn sẽ không thể xem lại được nữa!
            </p>
          </div>

          {/* Ô Secret Key to rõ */}
          <div className="space-y-2">
            <label className="font-semibold text-slate-200 text-xs">Mã API Key bí mật của bạn:</label>
            <div className="relative rounded-2xl border-2 border-indigo-500/70 bg-black/90 p-3.5 shadow-2xl space-y-3">
              <div className="mono break-all text-xs sm:text-sm font-bold text-emerald-300 select-all leading-relaxed p-1">
                {createdSecret}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => createdSecret && void handleCopySecret(createdSecret)}
                  className={cn(
                    'inline-flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs shadow-lg transition cursor-pointer',
                    copiedKey
                      ? 'bg-emerald-600 text-white'
                      : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-900/50'
                  )}
                >
                  {copiedKey ? <Check className="size-4" /> : <Copy className="size-4" />}
                  <span>{copiedKey ? 'Đã sao chép vào Clipboard!' : 'Sao chép API Key'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Cách sử dụng nhanh */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-1.5 text-slate-300">
            <div className="font-semibold text-white">Cách cấu hình vào n8n, Flowise, Dify hoặc SDK:</div>
            <div className="text-[11px] space-y-1 text-slate-400">
              <div>• <strong>Base URL:</strong> <code className="text-indigo-300">{base}</code></div>
              <div>• <strong>API Key:</strong> <code className="text-emerald-300">{createdSecret ? `${createdSecret.slice(0, 18)}...` : ''}</code></div>
              <div>• <strong>Authorization Header:</strong> <code className="text-indigo-300">Bearer {createdSecret ? `${createdSecret.slice(0, 18)}...` : ''}</code></div>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <Button
              onClick={() => setCreatedSecret(null)}
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-6 py-2.5 rounded-xl shadow-lg"
            >
              Tôi đã sao chép và lưu khóa an toàn (Hoàn tất)
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ------------------------------------------------------------------ Tổng quan
