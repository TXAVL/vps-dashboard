// ZenPanel - Giám sát Uptime: kiểm tra định kỳ website / API (HTTP) và cổng dịch vụ (TCP) ngay từ VPS.
// Ghi thời gian phản hồi, tỉ lệ uptime 24 giờ / 7 ngày / 30 ngày, hạn chứng chỉ SSL, lịch sử sự cố,
// và báo qua các kênh của trang Cảnh báo (Telegram / Discord / Webhook) khi sập và khi phục hồi.
// Chỉ dùng module mạng của Node (http, https, net) nên chạy giống nhau trên Windows lẫn Linux.
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import type { TLSSocket } from 'node:tls';
import { readJson, writeJson } from '../core/store.js';
import { badRequest, HttpError, isPort } from '../core/validate.js';
import type { AlertService } from './alerts.service.js';
import type { SiteService } from './site.service.js';

const FILE = 'uptime.json';
const STATE_FILE = 'uptime-state.json';
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** Số lần kiểm tra gần nhất giữ lại cho thanh nhịp tim + biểu đồ độ trễ */
const RECENT_MAX = 90;
/** Giữ thống kê theo giờ trong 30 ngày */
const HOURLY_MAX = 24 * 30;
const INCIDENT_MAX = 200;
const MAX_MONITORS = 100;
const MAX_BODY = 512 * 1024;

export type MonitorType = 'http' | 'tcp';

export interface Monitor {
  id: string;
  name: string;
  type: MonitorType;
  /** http: URL đầy đủ; tcp: "host:port" */
  target: string;
  intervalSec: number;
  timeoutSec: number;
  /** Số lần lỗi liên tiếp mới coi là sập (tránh báo nhầm khi mạng chập chờn) */
  failThreshold: number;
  /** http: mã trạng thái chấp nhận, vd "200-399" hoặc "200,301,401" */
  expectStatus: string;
  /** http: nội dung trang phải chứa chuỗi này (bỏ trống = không kiểm tra) */
  keyword: string;
  /** http: bỏ qua lỗi chứng chỉ (tự ký / hết hạn) */
  ignoreTls: boolean;
  /** https: cảnh báo khi chứng chỉ còn ít hơn N ngày (0 = tắt) */
  sslWarnDays: number;
  /** Gửi thông báo qua kênh Cảnh báo */
  notify: boolean;
  enabled: boolean;
  createdAt: string;
}

export type MonitorInput = Partial<Omit<Monitor, 'id' | 'createdAt'>>;

interface CheckResult {
  ok: boolean;
  ms: number;
  /** Mã HTTP (nếu có) */
  status: number | null;
  error: string | null;
  /** Hạn chứng chỉ SSL (ms epoch) nếu là https */
  certExpires: number | null;
}

interface CheckPoint {
  t: number;
  ok: boolean;
  ms: number;
}

interface HourBucket {
  /** Giờ tính từ epoch */
  h: number;
  up: number;
  total: number;
  msSum: number;
}

interface MonitorState {
  status: 'up' | 'down' | 'pending';
  /** Thời điểm bắt đầu trạng thái hiện tại */
  since: number;
  lastCheckAt: number;
  lastMs: number | null;
  lastStatus: number | null;
  lastError: string | null;
  fails: number;
  certExpires: number | null;
  /** Lần gần nhất đã báo SSL sắp hết hạn */
  sslNotifiedAt: number;
  recent: CheckPoint[];
  hourly: HourBucket[];
}

export interface Incident {
  id: string;
  monitorId: string;
  name: string;
  target: string;
  startedAt: string;
  endedAt: string | null;
  reason: string;
}

interface Persisted {
  states: Record<string, MonitorState>;
  incidents: Incident[];
}

const newState = (): MonitorState => ({ status: 'pending', since: Date.now(), lastCheckAt: 0, lastMs: null, lastStatus: null, lastError: null, fails: 0, certExpires: null, sslNotifiedAt: 0, recent: [], hourly: [] });

function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 90) return `${s} giây`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m} phút`;
  const h = m / 60;
  return h < 48 ? `${h.toFixed(1)} giờ` : `${Math.round(h / 24)} ngày`;
}

/** "200-399" / "200,301" -> hàm kiểm tra mã trạng thái */
function statusMatcher(spec: string): (code: number) => boolean {
  const ranges = spec
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = /^(\d{3})(?:-(\d{3}))?$/.exec(part);
      if (!m) throw badRequest(`Mã trạng thái "${part}" không hợp lệ. Ví dụ: 200-399 hoặc 200,301,401`);
      return [Number(m[1]), Number(m[2] ?? m[1])] as const;
    });
  if (!ranges.length) throw badRequest('Cần ít nhất một mã trạng thái chấp nhận');
  return (code) => ranges.some(([a, b]) => code >= a && code <= b);
}

/** Biến lỗi mạng thành câu tiếng Việt dễ hiểu */
function friendlyError(err: unknown): string {
  const e = err as NodeJS.ErrnoException & { cause?: NodeJS.ErrnoException };
  const code = e.code ?? e.cause?.code ?? '';
  switch (code) {
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return 'Không phân giải được tên miền (DNS)';
    case 'ECONNREFUSED':
      return 'Kết nối bị từ chối (dịch vụ không chạy hoặc sai cổng)';
    case 'ECONNRESET':
      return 'Kết nối bị ngắt giữa chừng';
    case 'ETIMEDOUT':
    case 'ZP_TIMEOUT':
      return 'Hết thời gian chờ';
    case 'EHOSTUNREACH':
    case 'ENETUNREACH':
      return 'Không tới được máy chủ đích';
    case 'CERT_HAS_EXPIRED':
      return 'Chứng chỉ SSL đã hết hạn';
    case 'DEPTH_ZERO_SELF_SIGNED_CERT':
    case 'SELF_SIGNED_CERT_IN_CHAIN':
      return 'Chứng chỉ SSL tự ký (bật "Bỏ qua lỗi chứng chỉ" nếu cố ý)';
    case 'ERR_TLS_CERT_ALTNAME_INVALID':
      return 'Chứng chỉ SSL không khớp tên miền';
    case 'UNABLE_TO_VERIFY_LEAF_SIGNATURE':
    case 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY':
      return 'Chứng chỉ SSL thiếu chuỗi trung gian';
    default:
      return (e.message || String(err)).slice(0, 200);
  }
}

const timeoutError = () => Object.assign(new Error('timeout'), { code: 'ZP_TIMEOUT' });

/** Tách "host:port" (hỗ trợ IPv6 dạng [::1]:80) */
function parseHostPort(target: string): { host: string; port: number } {
  const m = /^\[([0-9a-f:.]+)\]:(\d{1,5})$/i.exec(target) ?? /^([a-z0-9._-]+):(\d{1,5})$/i.exec(target);
  const port = Number(m?.[2]);
  if (!m || !isPort(port)) throw badRequest('Đích TCP phải có dạng host:port, ví dụ 127.0.0.1:3306 hoặc db.example.com:5432');
  return { host: m[1], port };
}

export class UptimeService {
  private monitors: Monitor[] = readJson<Monitor[]>(FILE, []);
  private states = new Map<string, MonitorState>();
  private incidents: Incident[] = [];
  private running = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private saveTimer: NodeJS.Timeout | null = null;
  private dirty = false;

  constructor(
    private readonly alerts: AlertService,
    private readonly sites: SiteService,
    private readonly version: string,
  ) {
    const saved = readJson<Partial<Persisted>>(STATE_FILE, {});
    for (const [id, st] of Object.entries(saved.states ?? {})) this.states.set(id, { ...newState(), ...st });
    this.incidents = saved.incidents ?? [];
  }

  // ------------------------------------------------------------ Kiểm tra

  private checkTcp(target: string, timeoutMs: number): Promise<CheckResult> {
    const { host, port } = parseHostPort(target);
    const started = Date.now();
    return new Promise((resolve) => {
      const socket = net.connect({ host, port });
      const done = (error: string | null) => {
        socket.destroy();
        resolve({ ok: !error, ms: Date.now() - started, status: null, error, certExpires: null });
      };
      socket.setTimeout(timeoutMs, () => done('Hết thời gian chờ'));
      socket.once('connect', () => done(null));
      socket.once('error', (err) => done(friendlyError(err)));
    });
  }

  /** Một request GET, tự đi theo tối đa 5 lần chuyển hướng; đọc luôn hạn chứng chỉ từ socket TLS */
  private httpOnce(url: URL, m: Pick<Monitor, 'ignoreTls' | 'keyword'>, deadline: number): Promise<{ status: number; location: string | null; body: string; certExpires: number | null }> {
    return new Promise((resolve, reject) => {
      const secure = url.protocol === 'https:';
      const options: https.RequestOptions = {
        method: 'GET',
        // agent: false = mỗi lần một kết nối mới để đo đúng và luôn đọc được chứng chỉ
        agent: false,
        headers: { 'User-Agent': `ZenPanel-Uptime/${this.version}`, Accept: '*/*', 'Accept-Encoding': 'identity', Connection: 'close' },
        ...(secure ? { rejectUnauthorized: !m.ignoreTls } : {}),
      };
      const req = (secure ? https : http).request(url, options, (res) => {
        let certExpires: number | null = null;
        if (secure) {
          const cert = (res.socket as TLSSocket).getPeerCertificate?.();
          const ts = cert?.valid_to ? Date.parse(cert.valid_to) : NaN;
          if (!Number.isNaN(ts)) certExpires = ts;
        }
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === 'string' ? res.headers.location : null;
        const finish = (body: string) => {
          clearTimeout(timer);
          resolve({ status, location, body, certExpires });
        };
        // Không cần nội dung: ngắt luôn để không tải cả trang
        if (!m.keyword || (status >= 300 && status < 400 && location)) {
          res.destroy();
          finish('');
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
          size += chunk.length;
          if (size >= MAX_BODY) res.destroy();
        });
        res.on('close', () => finish(Buffer.concat(chunks).toString('utf8')));
        res.on('error', () => undefined);
      });
      const timer = setTimeout(() => req.destroy(timeoutError()), Math.max(1, deadline - Date.now()));
      req.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      req.end();
    });
  }

  private async checkHttp(m: Pick<Monitor, 'target' | 'timeoutSec' | 'expectStatus' | 'keyword' | 'ignoreTls'>): Promise<CheckResult> {
    const started = Date.now();
    const deadline = started + m.timeoutSec * 1000;
    const accept = statusMatcher(m.expectStatus);
    let certExpires: number | null = null;
    try {
      let url = new URL(m.target);
      for (let hop = 0; ; hop++) {
        const res = await this.httpOnce(url, m, deadline);
        // Hạn chứng chỉ lấy theo URL gốc người dùng nhập (lần nhảy đầu tiên)
        if (hop === 0) certExpires = res.certExpires;
        const redirect = res.status >= 300 && res.status < 400 && res.location;
        // Mã chuyển hướng được chấp nhận rõ ràng (vd "301") thì dừng ở đây, không đi theo
        if (redirect && !(accept(res.status) && !/^\s*\d{3}-\d{3}\s*$/.test(m.expectStatus))) {
          if (hop >= 5) return { ok: false, ms: Date.now() - started, status: res.status, error: 'Chuyển hướng quá 5 lần', certExpires };
          url = new URL(res.location!, url);
          if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, ms: Date.now() - started, status: res.status, error: `Chuyển hướng tới giao thức lạ: ${url.protocol}`, certExpires };
          continue;
        }
        const ms = Date.now() - started;
        if (!accept(res.status)) return { ok: false, ms, status: res.status, error: `HTTP ${res.status} (cần ${m.expectStatus})`, certExpires };
        if (m.keyword && !res.body.includes(m.keyword)) return { ok: false, ms, status: res.status, error: `Không thấy từ khoá "${m.keyword.slice(0, 60)}" trong trang`, certExpires };
        return { ok: true, ms, status: res.status, error: null, certExpires };
      }
    } catch (err) {
      return { ok: false, ms: Date.now() - started, status: null, error: friendlyError(err), certExpires };
    }
  }

  private probe(m: Monitor): Promise<CheckResult> {
    return m.type === 'tcp' ? this.checkTcp(m.target, m.timeoutSec * 1000) : this.checkHttp(m);
  }

  // ------------------------------------------------------------ Ghi nhận kết quả

  private stateOf(id: string): MonitorState {
    let st = this.states.get(id);
    if (!st) {
      st = newState();
      this.states.set(id, st);
    }
    return st;
  }

  private async apply(m: Monitor, r: CheckResult): Promise<void> {
    const st = this.stateOf(m.id);
    const now = Date.now();
    st.lastCheckAt = now;
    st.lastMs = r.ms;
    st.lastStatus = r.status;
    st.lastError = r.error;
    if (r.certExpires) st.certExpires = r.certExpires;
    else if (!m.target.startsWith('https:')) st.certExpires = null;

    st.recent.push({ t: now, ok: r.ok, ms: r.ms });
    if (st.recent.length > RECENT_MAX) st.recent.splice(0, st.recent.length - RECENT_MAX);

    const hour = Math.floor(now / HOUR_MS);
    let bucket = st.hourly[st.hourly.length - 1];
    if (!bucket || bucket.h !== hour) {
      bucket = { h: hour, up: 0, total: 0, msSum: 0 };
      st.hourly.push(bucket);
      if (st.hourly.length > HOURLY_MAX) st.hourly.splice(0, st.hourly.length - HOURLY_MAX);
    }
    bucket.total++;
    if (r.ok) {
      bucket.up++;
      bucket.msSum += r.ms;
    }

    if (r.ok) {
      st.fails = 0;
      if (st.status !== 'up') {
        const wasDown = st.status === 'down';
        const downFor = now - st.since;
        st.status = 'up';
        st.since = now;
        if (wasDown) {
          const open = this.incidents.find((i) => i.monitorId === m.id && !i.endedAt);
          if (open) open.endedAt = new Date(now).toISOString();
          if (m.notify) await this.alerts.notify(`uptime:${m.id}`, 'recovered', `🟢 ${m.name} đã hoạt động lại (${m.target}), phản hồi ${r.ms} ms. Gián đoạn ${duration(downFor)}.`);
        }
      }
    } else {
      st.fails++;
      if (st.status !== 'down' && st.fails >= m.failThreshold) {
        st.status = 'down';
        st.since = now;
        this.incidents.unshift({ id: randomUUID(), monitorId: m.id, name: m.name, target: m.target, startedAt: new Date(now).toISOString(), endedAt: null, reason: r.error ?? 'Không rõ' });
        if (this.incidents.length > INCIDENT_MAX) this.incidents.length = INCIDENT_MAX;
        if (m.notify) await this.alerts.notify(`uptime:${m.id}`, 'warn', `🔴 ${m.name} KHÔNG truy cập được (${m.target}): ${r.error ?? 'lỗi không rõ'}. Đã thử ${st.fails} lần liên tiếp.`);
      }
    }

    // Chứng chỉ SSL sắp hết hạn: nhắc tối đa 1 lần mỗi ngày
    if (m.notify && m.sslWarnDays > 0 && st.certExpires) {
      const days = Math.floor((st.certExpires - now) / DAY_MS);
      if (days <= m.sslWarnDays && now - st.sslNotifiedAt >= DAY_MS) {
        st.sslNotifiedAt = now;
        await this.alerts.notify(`uptime-ssl:${m.id}`, 'warn', days < 0 ? `🔒 Chứng chỉ SSL của ${m.name} (${m.target}) ĐÃ HẾT HẠN ${-days} ngày.` : `🔒 Chứng chỉ SSL của ${m.name} (${m.target}) còn ${days} ngày là hết hạn.`);
      }
    }
    this.dirty = true;
  }

  private async runCheck(m: Monitor): Promise<void> {
    if (this.running.has(m.id)) return;
    this.running.add(m.id);
    try {
      const result = await this.probe(m);
      // Monitor có thể đã bị xoá / sửa trong lúc đang kiểm tra
      const current = this.monitors.find((x) => x.id === m.id);
      if (current) await this.apply(current, result);
    } catch {
      // lỗi cấu hình (không xảy ra với monitor đã qua validate)
    } finally {
      this.running.delete(m.id);
    }
  }

  private tick(): void {
    const now = Date.now();
    for (const m of this.monitors) {
      if (!m.enabled) continue;
      if (now - this.stateOf(m.id).lastCheckAt >= m.intervalSec * 1000) void this.runCheck(m);
    }
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 5000);
    this.saveTimer = setInterval(() => this.flush(), 60_000);
    // Không giữ tiến trình sống chỉ vì các timer này
    this.timer.unref();
    this.saveTimer.unref();
    setTimeout(() => this.tick(), 3000).unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.saveTimer) clearInterval(this.saveTimer);
    this.timer = this.saveTimer = null;
    this.flush();
  }

  private flush(): void {
    if (!this.dirty) return;
    this.dirty = false;
    try {
      writeJson(STATE_FILE, { states: Object.fromEntries(this.states), incidents: this.incidents } satisfies Persisted);
    } catch {
      this.dirty = true;
    }
  }

  // ------------------------------------------------------------ API

  private uptimePct(st: MonitorState, hours: number): number | null {
    const from = Math.floor(Date.now() / HOUR_MS) - hours + 1;
    let up = 0;
    let total = 0;
    for (const b of st.hourly) {
      if (b.h < from) continue;
      up += b.up;
      total += b.total;
    }
    return total ? Math.round((up / total) * 10000) / 100 : null;
  }

  private view(m: Monitor) {
    const st = this.stateOf(m.id);
    const from = Math.floor(Date.now() / HOUR_MS) - 23;
    const day = st.hourly.filter((b) => b.h >= from);
    const upCount = day.reduce((n, b) => n + b.up, 0);
    return {
      ...m,
      status: m.enabled ? st.status : ('paused' as const),
      since: new Date(st.since).toISOString(),
      lastCheckAt: st.lastCheckAt ? new Date(st.lastCheckAt).toISOString() : null,
      lastMs: st.lastMs,
      lastStatus: st.lastStatus,
      lastError: st.lastError,
      checking: this.running.has(m.id),
      sslDaysLeft: st.certExpires ? Math.floor((st.certExpires - Date.now()) / DAY_MS) : null,
      sslExpiresAt: st.certExpires ? new Date(st.certExpires).toISOString() : null,
      uptime: { h24: this.uptimePct(st, 24), d7: this.uptimePct(st, 24 * 7), d30: this.uptimePct(st, 24 * 30) },
      avgMs24h: upCount ? Math.round(day.reduce((n, b) => n + b.msSum, 0) / upCount) : null,
      recent: st.recent,
    };
  }

  list() {
    const monitors = this.monitors.map((m) => this.view(m));
    const active = monitors.filter((m) => m.enabled);
    const pcts = active.map((m) => m.uptime.h24).filter((v): v is number => v !== null);
    return {
      monitors,
      incidents: this.incidents,
      summary: {
        total: monitors.length,
        up: active.filter((m) => m.status === 'up').length,
        down: active.filter((m) => m.status === 'down').length,
        paused: monitors.length - active.length,
        uptime24h: pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 100) / 100 : null,
      },
      suggestions: this.suggestions(),
    };
  }

  /** Website đang quản lý trong ZenPanel nhưng chưa được giám sát */
  private suggestions(): { name: string; target: string }[] {
    const watched = new Set(
      this.monitors
        .filter((m) => m.type === 'http')
        .map((m) => {
          try {
            return new URL(m.target).hostname.toLowerCase();
          } catch {
            return '';
          }
        }),
    );
    try {
      return this.sites
        .list()
        .filter((s) => s.enabled && s.domain !== 'localhost' && !s.domain.startsWith('*') && !watched.has(s.domain.toLowerCase()))
        .slice(0, 20)
        .map((s) => ({ name: s.domain, target: `${s.ssl ? 'https' : 'http'}://${s.domain}/` }));
    } catch {
      return [];
    }
  }

  private normalize(input: MonitorInput, base?: Monitor): Omit<Monitor, 'id' | 'createdAt'> {
    const clamp = (v: unknown, min: number, max: number, fallback: number) => {
      const n = Math.round(Number(v));
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    const type: MonitorType = (input.type ?? base?.type ?? 'http') === 'tcp' ? 'tcp' : 'http';
    let target = String(input.target ?? base?.target ?? '').trim();
    if (!target) throw badRequest('Chưa nhập địa chỉ cần giám sát');
    if (target.length > 2000) throw badRequest('Địa chỉ quá dài');
    if (type === 'http') {
      if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
      let url: URL;
      try {
        url = new URL(target);
      } catch {
        throw badRequest('URL không hợp lệ. Ví dụ: https://example.com/health');
      }
      if (url.username || url.password) throw badRequest('Không đặt tài khoản / mật khẩu trong URL');
      target = url.toString();
    } else {
      const { host, port } = parseHostPort(target.replace(/^tcp:\/\//i, ''));
      target = host.includes(':') ? `[${host}]:${port}` : `${host}:${port}`;
    }
    const expectStatus = String(input.expectStatus ?? base?.expectStatus ?? '200-399').replace(/\s+/g, '') || '200-399';
    statusMatcher(expectStatus);
    const name = String(input.name ?? base?.name ?? '').trim().slice(0, 80) || (type === 'http' ? new URL(target).host : target);
    return {
      name,
      type,
      target,
      intervalSec: clamp(input.intervalSec ?? base?.intervalSec, 20, 86_400, 60),
      timeoutSec: clamp(input.timeoutSec ?? base?.timeoutSec, 2, 60, 10),
      failThreshold: clamp(input.failThreshold ?? base?.failThreshold, 1, 10, 2),
      expectStatus,
      keyword: type === 'http' ? String(input.keyword ?? base?.keyword ?? '').slice(0, 200) : '',
      ignoreTls: type === 'http' && Boolean(input.ignoreTls ?? base?.ignoreTls ?? false),
      sslWarnDays: type === 'http' && target.startsWith('https:') ? clamp(input.sslWarnDays ?? base?.sslWarnDays, 0, 90, 14) : 0,
      notify: Boolean(input.notify ?? base?.notify ?? true),
      enabled: Boolean(input.enabled ?? base?.enabled ?? true),
    };
  }

  private persist(): void {
    writeJson(FILE, this.monitors);
  }

  create(input: MonitorInput) {
    if (this.monitors.length >= MAX_MONITORS) throw badRequest(`Tối đa ${MAX_MONITORS} mục giám sát`);
    const monitor: Monitor = { ...this.normalize(input), id: randomUUID(), createdAt: new Date().toISOString() };
    this.monitors.push(monitor);
    this.persist();
    if (monitor.enabled) void this.runCheck(monitor);
    return this.view(monitor);
  }

  private find(id: string): Monitor {
    const m = this.monitors.find((x) => x.id === id);
    if (!m) throw new HttpError(404, 'Không tìm thấy mục giám sát');
    return m;
  }

  update(id: string, input: MonitorInput) {
    const old = this.find(id);
    const next: Monitor = { ...old, ...this.normalize(input, old) };
    this.monitors = this.monitors.map((m) => (m.id === id ? next : m));
    this.persist();
    const st = this.stateOf(id);
    // Đổi đích hoặc bật lại: bắt đầu lại từ trạng thái chờ, đóng sự cố đang mở
    if (next.target !== old.target || next.type !== old.type || next.enabled !== old.enabled) {
      const open = this.incidents.find((i) => i.monitorId === id && !i.endedAt);
      if (open) open.endedAt = new Date().toISOString();
      st.status = 'pending';
      st.since = Date.now();
      st.fails = 0;
      st.lastCheckAt = 0;
      if (next.target !== old.target || next.type !== old.type) {
        st.recent = [];
        st.hourly = [];
        st.certExpires = null;
        st.lastMs = st.lastStatus = st.lastError = null;
      }
      this.dirty = true;
      if (next.enabled) void this.runCheck(next);
    }
    return this.view(next);
  }

  remove(id: string): void {
    this.find(id);
    this.monitors = this.monitors.filter((m) => m.id !== id);
    this.states.delete(id);
    this.incidents = this.incidents.filter((i) => i.monitorId !== id);
    this.persist();
    this.dirty = true;
    this.flush();
  }

  /** Kiểm tra ngay 1 mục và trả kết quả mới nhất */
  async checkNow(id: string) {
    const m = this.find(id);
    await this.runCheck(m);
    return this.view(this.find(id));
  }

  /** Thử cấu hình chưa lưu (nút "Kiểm tra thử" trong form) */
  async test(input: MonitorInput) {
    const draft = this.normalize(input);
    const r = draft.type === 'tcp' ? await this.checkTcp(draft.target, draft.timeoutSec * 1000) : await this.checkHttp(draft);
    return { ok: r.ok, ms: r.ms, status: r.status, error: r.error, target: draft.target, sslDaysLeft: r.certExpires ? Math.floor((r.certExpires - Date.now()) / DAY_MS) : null };
  }

  clearIncidents(): void {
    // Giữ lại sự cố đang diễn ra để còn đóng được khi phục hồi
    this.incidents = this.incidents.filter((i) => !i.endedAt);
    this.dirty = true;
    this.flush();
  }
}
