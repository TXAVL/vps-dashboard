// ZenPanel - Lỗi dành cho khách mua qua shop (gateway bán hàng gắn header X-Shop-*)
// Khách mua hàng không được thấy nội bộ (nhà cung cấp, tên tài khoản, số dư); thay vào đó là lời nhắn liên hệ chủ shop.

type Headers = Record<string, string | string[] | undefined>;

export interface ShopContext {
  id: string;
  /** Username Telegram của chủ shop (không có @) */
  support: string | null;
  order: string | null;
  package: string | null;
  customer: string | null;
}

export type ShopReason = 'upstream_credit' | 'source_key' | 'rate_limited' | 'model_unavailable' | 'maintenance' | 'bad_request' | 'upstream_error';

export interface ShopErrorInfo {
  id: string;
  reason: ShopReason;
  contact_required: boolean;
  support_url: string | null;
  order: string | null;
  package: string | null;
  time: string;
}

/** Header HTTP chỉ chở được ASCII nên shop gửi giá trị đã percent-encode; bỏ ký tự điều khiển và cắt ngắn */
function headerText(headers: Headers, name: string): string | null {
  const raw = headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return null;
  let text = value;
  try {
    text = decodeURIComponent(value);
  } catch {
    // giữ nguyên nếu không phải chuỗi percent-encode hợp lệ
  }
  return text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60) || null;
}

/** Không có X-Shop-Id -> không phải request bán hàng, giữ nguyên định dạng lỗi chuẩn */
export function shopContext(headers: Headers): ShopContext | null {
  const id = headerText(headers, 'x-shop-id');
  if (!id) return null;
  const support = headerText(headers, 'x-shop-support')?.replace(/^@/, '') ?? null;
  return {
    id,
    // Chỉ nhận đúng định dạng username Telegram để header không thể chèn link tuỳ ý
    support: support && /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(support) ? support : null,
    order: headerText(headers, 'x-shop-order'),
    package: headerText(headers, 'x-shop-package'),
    customer: headerText(headers, 'x-shop-customer'),
  };
}

function reasonOf(status: number, message: string): ShopReason {
  if (status === 402 || /credit|số dư|insufficient/i.test(message)) return 'upstream_credit';
  if (status === 401 || status === 403) return 'source_key';
  if (status === 429) return 'rate_limited';
  if (status === 404) return 'model_unavailable';
  if (status === 503) return 'maintenance';
  if (status === 400 || status === 413 || status === 422) return 'bad_request';
  return 'upstream_error';
}

const TEXT: Record<ShopReason, string> = {
  upstream_credit: 'Gói dịch vụ đang tạm hết nguồn.',
  source_key: 'Dịch vụ đang lỗi kết nối nguồn.',
  rate_limited: 'Đang quá nhiều yêu cầu, hãy thử lại sau ít phút.',
  model_unavailable: 'Model này hiện chưa phục vụ được.',
  maintenance: 'Dịch vụ đang bảo trì.',
  bad_request: 'Yêu cầu gửi lên chưa hợp lệ.',
  upstream_error: 'Dịch vụ đang gặp sự cố.',
};

/** Lời nhắn + thông tin máy đọc được cho 1 lỗi của khách shop */
export function shopError(ctx: ShopContext, status: number, rawMessage: string, model: string | null): { message: string; shop: ShopErrorInfo } {
  const reason = reasonOf(status, rawMessage);
  // Lỗi do khách gửi sai hoặc quá tải tạm thời: tự xử lý được, không bắt buộc liên hệ
  const contactRequired = reason !== 'bad_request' && reason !== 'rate_limited';

  // Nội dung soạn sẵn trong khung chat Telegram (giữ ngắn để link không quá dài, không bao giờ chứa API key)
  const draft = [
    'Mình cần hỗ trợ API.',
    ctx.order && `Đơn: ${ctx.order}`,
    ctx.package && `Gói: ${ctx.package}`,
    ctx.customer && `ID: ${ctx.customer}`,
    model && `Model: ${model.slice(0, 60)}`,
    `Lỗi: ${reason} (${status})`,
  ]
    .filter(Boolean)
    .join('\n');
  const supportUrl = ctx.support ? `https://t.me/${ctx.support}?text=${encodeURIComponent(draft)}` : null;

  // Lỗi do request: khách cần chi tiết để sửa, chỉ cắt phần "provider [tài khoản]:" ở đầu
  const detail = reason === 'bad_request' ? ` ${rawMessage.replace(/^\S+ \[[^\]]*\]:\s*/, '')}` : '';
  const contact = `${contactRequired ? 'Vui lòng liên hệ chủ shop' : 'Nếu vẫn lỗi, liên hệ chủ shop'}${supportUrl ? `: ${supportUrl}` : ' để được hỗ trợ.'}`;

  return {
    message: `${TEXT[reason]}${detail} ${contact}`,
    shop: {
      id: ctx.id,
      reason,
      contact_required: contactRequired,
      support_url: supportUrl,
      order: ctx.order,
      package: ctx.package,
      time: new Date().toISOString(),
    },
  };
}
