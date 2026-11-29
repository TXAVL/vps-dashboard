// ZenPanel - Bộ phân loại & tô màu dòng log thống nhất cho Nhật ký, Ứng dụng nền, Dịch vụ và Docker

export type LogLevel = 'error' | 'warn' | 'success' | 'info' | 'sys' | 'default';

export interface ClassifiedLog {
  level: LogLevel;
  at: string | null;
  stream: 'out' | 'err' | 'sys' | null;
  text: string;
}

const ANSI_RE = /\x1b\[[0-9;]*[a-zA-Z]/g;

/** Nhận diện các mẫu phủ định lỗi ("0 errors", "no error", "errors: null", "không có lỗi"...) */
const isNegatedError = (text: string): boolean =>
  /\b(no|0|zero|without|false)\s+(errors?|errs?|failures?|fails?|faults?|exceptions?|warnings?|warns?)\b/i.test(text) ||
  /\b(errors?|errs?|failed|fail|faults?|warnings?|warns?)\s*[:=]\s*(null|none|nil|false|undefined|0|\[\]|\{\}|""|'')\b/i.test(text) ||
  /"(errors?|errs?|failed|fail|warning)":\s*(null|false|0|""|\[\]|\{\})/i.test(text) ||
  /\bstatus\s*[:=]\s*(ok|success|true|200)\b/i.test(text) ||
  /\b(không có lỗi|không lỗi|0 lỗi|hết lỗi|đã sửa lỗi|xử lý lỗi|báo lỗi)\b/i.test(text);

/** Tên biến / cấu hình vô hại chứa chữ error/err */
const isHarmlessIdentifier = (text: string): boolean =>
  /\b(error_page|error_log|onerror|err_handler|noerror|error[-_]handling|error[-_]count|err[-_]code)\b/i.test(text);

/** Kiểm tra crash / stack trace chắc chắn 100% là lỗi */
const isCrashOrTraceback = (text: string): boolean =>
  /\b(UnhandledPromiseRejection|Traceback \(most recent call last\)|PanicException|NullPointerException|Segmentation fault|SIGSEGV|SIGKILL|OOMKilled|Out of memory)\b/i.test(text) ||
  /\b(Fatal error|SyntaxError|TypeError|ReferenceError|ImportError|ModuleNotFoundError|ValueError|NameError|AttributeError|KeyError|RuntimeError|OSError):/i.test(text) ||
  /^\s*File ".*", line \d+/.test(text);

/** Parse structured JSON log (Pino / Fastify / Caddy / Docker JSON) */
function classifyJsonLog(text: string): LogLevel | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const obj = JSON.parse(trimmed) as Record<string, unknown>;
    const lvl = obj.level ?? obj.lvl ?? obj.severity;
    if (typeof lvl === 'number') {
      if (lvl >= 50) return 'error';
      if (lvl >= 40) return 'warn';
      if (lvl >= 10) return 'info';
    } else if (typeof lvl === 'string') {
      const l = lvl.toLowerCase();
      if (/^(fatal|emerg|crit|critical|err|error)$/.test(l)) return 'error';
      if (/^(warn|warning)$/.test(l)) return 'warn';
      if (/^(info|debug|trace|notice|verbose)$/.test(l)) return 'info';
    }
    const status = typeof obj.status === 'number' ? obj.status : typeof obj.statusCode === 'number' ? obj.statusCode : null;
    if (status !== null) {
      if (status >= 500) return 'error';
      if (status >= 400) return 'warn';
      if (status >= 200 && status < 300) return 'success';
    }
  } catch {
    return null;
  }
  return null;
}

export function classifyLogLine(rawLine: string): ClassifiedLog {
  const cleaned = rawLine.replace(ANSI_RE, '');
  let at: string | null = null;
  let stream: ClassifiedLog['stream'] = null;
  let text = cleaned;

  const procMatch = /^(\S+)\s+\[(out|err|sys)\]\s+(.*)$/.exec(cleaned);
  if (procMatch) {
    at = procMatch[1];
    stream = procMatch[2] as ClassifiedLog['stream'];
    text = procMatch[3];
  }

  if (!text || !text.trim()) {
    return { level: 'default', at, stream, text };
  }

  // Log nội bộ ZenPanel ProcessManager
  if (stream === 'sys') {
    if (/lỗi|không khởi động lại được|code [^0-]/i.test(text) && !/code 0\b/i.test(text)) {
      return { level: 'error', at, stream, text };
    }
    if (/tự khởi động lại|vượt ngưỡng/i.test(text)) {
      return { level: 'warn', at, stream, text };
    }
    return { level: 'sys', at, stream, text };
  }

  // 1. Stack trace / crash rõ ràng luôn ưu tiên cao nhất
  if (isCrashOrTraceback(text)) {
    return { level: 'error', at, stream, text };
  }

  // 2. JSON log có cấu trúc
  const jsonLvl = classifyJsonLog(text);
  if (jsonLvl) {
    return { level: jsonLvl, at, stream, text };
  }

  // 3. Access log HTTP chuẩn (Nginx / Apache / Caddy / Express)
  const httpMatch = text.match(/"(?:GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS|CONNECT)\s+[^"]+\s+HTTP\/[0-9.]+"\s+([1-5]\d{2})\b/i)
    ?? text.match(/^\S+\s+\S+\s+\S+\s+\[[^\]]+\]\s+"[^"]+"\s+([1-5]\d{2})\b/);
  if (httpMatch) {
    const code = parseInt(httpMatch[1], 10);
    if (code >= 500) return { level: 'error', at, stream, text };
    if (code >= 400) return { level: 'warn', at, stream, text };
    if (code >= 200 && code < 300) return { level: 'success', at, stream, text };
    return { level: 'default', at, stream, text };
  }

  // 4. Nhãn mức log tường minh (bracket [INFO], pipe │ INFO │, logfmt level=info, prefix INFO:)
  const explicitError =
    /\[\s*(ERROR|CRITICAL|FATAL|EMERG|EMERGENCY|FAIL|ERR)\s*\]/i.test(text) ||
    /[│|]\s*(ERROR|CRITICAL|FATAL|EMERG)\s*[│|]/i.test(text) ||
    /\b(?:level|lvl|severity)\s*=\s*"?(?:error|err|fatal|crit|critical|emerg)"?/i.test(text) ||
    /(?:^|\s)(?:ERROR|CRITICAL|FATAL)\s*:\s+/i.test(text);
  if (explicitError) {
    return { level: 'error', at, stream, text };
  }

  const explicitWarn =
    /\[\s*(WARN|WARNING)\s*\]/i.test(text) ||
    /[│|]\s*(WARN|WARNING)\s*[│|]/i.test(text) ||
    /\b(?:level|lvl|severity)\s*=\s*"?(?:warn|warning)"?/i.test(text) ||
    /(?:^|\s)(?:WARN|WARNING)\s*:\s+/i.test(text);
  if (explicitWarn) {
    return { level: 'warn', at, stream, text };
  }

  const explicitSuccess =
    /\[\s*(SUCCESS|OK)\s*\]/i.test(text) ||
    /[│|]\s*(SUCCESS|OK)\s*[│|]/i.test(text);
  if (explicitSuccess) {
    return { level: 'success', at, stream, text };
  }

  // Nhãn INFO / DEBUG / TRACE tường minh: không bao giờ để từ khóa "error"/"warn" trong nội dung tô đỏ/vàng nhầm
  const explicitInfo =
    /\[\s*(INFO|DEBUG|TRACE|NOTICE|VERBOSE)\s*\]/i.test(text) ||
    /[│|]\s*(INFO|DEBUG|TRACE|NOTICE)\s*[│|]/i.test(text) ||
    /\b(?:level|lvl|severity)\s*=\s*"?(?:info|debug|trace|notice|verbose)"?/i.test(text) ||
    /(?:^|\s)(?:INFO|DEBUG|TRACE)\s*:\s+/i.test(text);
  if (explicitInfo) {
    if (/\b(đăng nhập thành công|thành công|hoàn tất|started|connected to|ready|listening on .*:\d+)\b/i.test(text)) {
      return { level: 'success', at, stream, text };
    }
    return { level: 'info', at, stream, text };
  }

  // 5. Fallback heuristic theo từ khoá (chỉ khi không có nhãn tường minh; KHÔNG đánh dấu stderr là lỗi)
  const negated = isNegatedError(text);
  if (!negated) {
    if (/\b(fatal|critical|panic|segfault|authentication failure|failed password|permission denied|econnrefused|eaddrinuse|etimedout|enoent|connection refused)\b/i.test(text)) {
      return { level: 'error', at, stream, text };
    }
    if (/\b(error|failed|exception|lỗi)\b/i.test(text) && !isHarmlessIdentifier(text)) {
      return { level: 'error', at, stream, text };
    }
    if (/\b(warn|warning|deprecated|retrying|rate limit|cảnh báo|quá tải)\b/i.test(text)) {
      return { level: 'warn', at, stream, text };
    }
  }

  if (/\b(accepted publickey|success(ful|fully)?|started|listening on .*:\d+|connected to|healthy|hoàn tất|thành công)\b/i.test(text)) {
    return { level: 'success', at, stream, text };
  }

  return { level: 'default', at, stream, text };
}

export const LOG_TONE_CLASS: Record<LogLevel, string> = {
  error: 'text-rose-300 font-medium',
  warn: 'text-amber-300',
  success: 'text-emerald-300',
  info: 'text-slate-300',
  sys: 'text-sky-300 font-medium',
  default: 'text-slate-300',
};

export function logLineClass(rawLine: string): string {
  return LOG_TONE_CLASS[classifyLogLine(rawLine).level];
}
