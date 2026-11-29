// ZenPanel - Kho ứng dụng 1-Click: sinh docker-compose.yml vào ~/.zenpanel/apps/<id> rồi "compose up"
import { mkdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { generatePassword } from '../core/auth.js';
import net from 'node:net';
import { jobLog, jobResult, jobStep } from '../core/jobs.js';
import { dataPath, JsonCollection, readJson, writeJson } from '../core/store.js';
import { badRequest, HttpError, isPort } from '../core/validate.js';
import type { OSAdapter } from '../adapters/base.adapter.js';
import type { AiService } from './ai.service.js';
import { APP_CATALOG, type AppCategory, type AppDefinition } from './appstore.catalog.js';
import { APP_GUIDES, type AppGuide } from './appstore.guides.js';
import type { AppTunnelService } from './apptunnel.service.js';
import type { DockerContainer, DockerService } from './docker.service.js';
import type { TunnelState } from './tunnel.service.js';

/** Đợi tới khi cổng TCP trên máy nhận kết nối (dùng cho database / dịch vụ non-HTTP) */
async function waitForPort(port: number, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await new Promise<boolean>((resolve) => {
      const socket = net.connect({ host: '127.0.0.1', port });
      socket.setTimeout(2000);
      socket.once('connect', () => (socket.destroy(), resolve(true)));
      socket.once('timeout', () => (socket.destroy(), resolve(false)));
      socket.once('error', () => resolve(false));
    });
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
}

/** Gửi HTTP/HTTPS request tới cổng local, tự theo dõi redirect 3xx (tối đa 5 lần) để kiểm tra mã trạng thái thực tế */
async function probeHttp(targetUrl: string, redirectsLeft = 5): Promise<{ status: number; finalUrl: string } | { error: string }> {
  return new Promise((resolve) => {
    const parsed = new URL(targetUrl);
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.request(
      parsed,
      {
        method: 'GET',
        timeout: 4000,
        rejectUnauthorized: false,
        headers: { 'User-Agent': 'ZenPanel-HealthProbe/1.0', Accept: '*/*' },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = res.headers.location;
        res.resume();
        if (location && [301, 302, 303, 307, 308].includes(status) && redirectsLeft > 0) {
          try {
            const nextUrl = new URL(location, parsed).toString();
            void probeHttp(nextUrl, redirectsLeft - 1).then(resolve);
            return;
          } catch {
            // URL redirect không hợp lệ → trả status hiện tại
          }
        }
        resolve({ status, finalUrl: targetUrl });
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve({ error: 'timeout' });
    });
    req.on('error', (err) => {
      resolve({ error: err.message });
    });
    req.end();
  });
}

export interface InstalledApp {
  id: string;
  params: Record<string, string>;
  installedAt: string;
}

export interface AppRepo {
  id: string;
  name: string;
  url: string;
  description?: string;
  enabled: boolean;
  appCount: number;
  lastSynced?: string;
  error?: string;
}

export interface CustomAppDefinition {
  id: string;
  name: string;
  description: string;
  category: AppCategory;
  icon: string;
  website: string;
  platform?: 'all' | 'windows' | 'linux' | 'darwin' | 'bsd';
  appType: 'docker' | 'native';
  webPort?: string;
  defaultPort?: number;
  composeTemplate?: string;
  nativeCommand?: string;
  repoId?: string;
  repoName?: string;
  isCustom: true;
  createdAt: string;
}

export interface AppView extends Omit<AppDefinition, 'compose' | 'files'> {
  installed: InstalledApp | null;
  status: 'running' | 'stopped' | 'partial' | 'not-installed';
  containers: DockerContainer[];
  guide: AppGuide | null;
  publicLink: (TunnelState & { enabled: boolean }) | null;
  isCompatible: boolean;
  platform: 'all' | 'windows' | 'linux' | 'darwin' | 'bsd';
  requiresGui: boolean;
  appType: 'docker' | 'native';
  isCustom?: boolean;
  repoId?: string;
  repoName?: string;
}

const installed = new JsonCollection<InstalledApp>('apps.json');
const customApps = new JsonCollection<CustomAppDefinition>('custom-apps.json');
const appRepos = new JsonCollection<AppRepo>('app-repos.json');

export const projectName = (id: string) => `zen-${id}`;
export const containerName = (id: string) => `zen-${id}`;
const appDir = (id: string) => dataPath('apps', id);

function getAllRepoApps(): CustomAppDefinition[] {
  const result: CustomAppDefinition[] = [];
  const repos = appRepos.all().filter((r) => r.enabled);
  for (const r of repos) {
    const list = readJson<CustomAppDefinition[]>(`repo-cache/${r.id}.json`, []);
    for (const a of list) {
      result.push({
        ...a,
        repoId: r.id,
        repoName: r.name,
        isCustom: true,
      });
    }
  }
  return result;
}

function customToAppDef(c: CustomAppDefinition): AppDefinition {
  const params: AppDefinition['params'] = [];
  if (c.defaultPort) {
    params.push({
      key: 'port',
      label: 'Cổng Web UI',
      type: 'port',
      default: c.defaultPort,
    });
  }

  return {
    id: c.id,
    name: c.name,
    description: c.description,
    category: c.category || 'tools',
    icon: c.icon || 'Package',
    website: c.website || '',
    platform: c.platform || 'all',
    appType: c.appType,
    params,
    webPort: c.defaultPort ? 'port' : undefined,
    isCustom: true,
    compose:
      c.appType === 'docker' && c.composeTemplate
        ? (p, container) => {
            let tpl = c.composeTemplate!;
            tpl = tpl.replace(/\$\{container\}/g, container).replace(/\$\{port\}/g, p.port || String(c.defaultPort || 8080));
            return tpl;
          }
        : undefined,
    nativeInstall:
      c.appType === 'native' && c.nativeCommand
        ? { command: c.nativeCommand }
        : undefined,
  };
}

function findApp(id: string): AppDefinition {
  const app = APP_CATALOG.find((a) => a.id === id);
  if (app) return app;
  const custom = customApps.get(id);
  if (custom) return customToAppDef(custom);
  const fromRepo = getAllRepoApps().find((a) => a.id === id);
  if (fromRepo) return customToAppDef(fromRepo);
  throw new HttpError(404, 'Không tìm thấy ứng dụng');
}

export class AppStoreService {
  constructor(
    private readonly docker: DockerService,
    private readonly ai: AiService,
    private readonly tunnels: AppTunnelService,
    private readonly adapter?: OSAdapter,
  ) {}

  installedApps(): InstalledApp[] {
    return installed.all();
  }

  systemInfo(): { platform: 'windows' | 'linux' | 'darwin' | 'bsd'; hasGui: boolean } {
    const isWindows = process.platform === 'win32';
    const isDarwin = process.platform === 'darwin';
    const isBsd = process.platform === 'freebsd' || process.platform === 'openbsd';
    const platform = isWindows ? 'windows' : isDarwin ? 'darwin' : isBsd ? 'bsd' : 'linux';
    const hasGui = isWindows || isDarwin ? true : Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
    return { platform, hasGui };
  }

  async list(): Promise<AppView[]> {
    const containers = await this.docker.containers().catch(() => [] as DockerContainer[]);
    const sys = this.systemInfo();
    const repoApps = getAllRepoApps();
    const allDefs: AppDefinition[] = [
      ...APP_CATALOG,
      ...customApps.all().map(customToAppDef),
      ...repoApps.map(customToAppDef),
    ];

    return allDefs.map(({ compose: _compose, files: _files, ...app }) => {
      const record = installed.get(app.id) ?? null;
      const proj = projectName(app.id);
      const projUnderscore = proj.replace(/-/g, '_');
      const cName = containerName(app.id);

      const own = containers.filter((c) => {
        if (c.project && (c.project === proj || c.project === projUnderscore || c.project === app.id)) return true;
        const n = c.name.startsWith('/') ? c.name.slice(1) : c.name;
        return n === cName || n.startsWith(`${cName}-`) || n.startsWith(`${cName}_`);
      });
      const running = own.filter((c) => c.state === 'running').length;

      let status: AppView['status'] = !record
        ? 'not-installed'
        : own.length === 0
          ? 'stopped'
          : running === 0
            ? 'stopped'
            : running === own.length
              ? 'running'
              : 'partial';
      if (record && app.appType === 'native') {
        status = (record as any).stopped ? 'stopped' : 'running';
      }

      const isCompatible =
        (app.platform === undefined || app.platform === 'all' || app.platform === sys.platform) &&
        (!app.requiresGui || sys.hasGui);

      // Không trả mật khẩu ra danh sách; xem lại trong "Cấu hình lại" hoặc mục Databases
      const safeRecord = record
        ? { ...record, params: Object.fromEntries(Object.entries(record.params).filter(([key]) => app.params.find((p) => p.key === key)?.type !== 'password')) }
        : null;

      const meta = customApps.get(app.id) || repoApps.find((r) => r.id === app.id);

      return {
        ...app,
        isCustom: Boolean(app.isCustom || meta),
        repoId: meta?.repoId,
        repoName: meta?.repoName,
        platform: app.platform ?? 'all',
        requiresGui: Boolean(app.requiresGui),
        appType: app.appType ?? 'docker',
        isCompatible,
        installed: safeRecord,
        status,
        containers: own,
        guide: APP_GUIDES[app.id] ?? null,
        publicLink: record && app.webPort ? this.tunnels.state(app.id) : null,
      };
    });
  }

  // ------------------------------------------------------------------ Quản lý Ứng dụng Tùy chỉnh (Custom Apps)
  getCustomApps(): CustomAppDefinition[] {
    return customApps.all();
  }

  createCustomApp(input: {
    id?: string;
    name: string;
    description: string;
    category?: AppCategory;
    icon?: string;
    website?: string;
    platform?: 'all' | 'windows' | 'linux';
    appType: 'docker' | 'native';
    defaultPort?: number;
    composeTemplate?: string;
    nativeCommand?: string;
  }): CustomAppDefinition {
    if (!input.name?.trim()) throw badRequest('Tên ứng dụng không được để trống');
    const rawId = input.id?.trim() || input.name.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 24);
    const id = rawId.startsWith('custom-') ? rawId : `custom-${rawId}`;

    if (APP_CATALOG.some((a) => a.id === id) || customApps.get(id)) {
      throw badRequest(`Mã ứng dụng "${id}" đã tồn tại trong kho, vui lòng chọn tên khác`);
    }

    const app: CustomAppDefinition = {
      id,
      name: input.name.trim(),
      description: (input.description || '').trim(),
      category: input.category || 'tools',
      icon: input.icon || 'Package',
      website: input.website?.trim() || '',
      platform: input.platform || 'all',
      appType: input.appType || 'docker',
      defaultPort: input.defaultPort ? Number(input.defaultPort) : undefined,
      composeTemplate: input.composeTemplate?.trim() || undefined,
      nativeCommand: input.nativeCommand?.trim() || undefined,
      isCustom: true,
      createdAt: new Date().toISOString(),
    };

    customApps.upsert(app);
    return app;
  }

  updateCustomApp(id: string, input: Partial<CustomAppDefinition>): CustomAppDefinition {
    const existing = customApps.get(id);
    if (!existing) throw badRequest('Không tìm thấy ứng dụng tùy chỉnh');

    const updated: CustomAppDefinition = {
      ...existing,
      ...input,
      id, // Giữ nguyên ID
      isCustom: true,
    };
    customApps.upsert(updated);
    return updated;
  }

  deleteCustomApp(id: string): void {
    const existing = customApps.get(id);
    if (!existing) throw badRequest('Không tìm thấy ứng dụng tùy chỉnh');
    if (installed.get(id)) {
      throw badRequest('Ứng dụng đang được cài đặt trên máy chủ. Vui lòng gỡ cài đặt trước khi xóa khỏi kho');
    }
    customApps.remove(id);
  }

  // ------------------------------------------------------------------ Quản lý Kho Repos Ứng Dụng (Community Repos)
  getRepos(): AppRepo[] {
    return appRepos.all();
  }

  async addRepo(input: { name?: string; url: string; description?: string }): Promise<AppRepo> {
    let url = input.url?.trim() || '';
    if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) {
      throw badRequest('URL kho repo không hợp lệ (phải bắt đầu bằng http:// hoặc https://)');
    }
    // Tự động chuyển đổi link GitHub web sang raw JSON nếu người dùng copy từ thanh địa chỉ trình duyệt
    if (url.includes('github.com') && url.includes('/blob/')) {
      url = url.replace('github.com', 'raw.githubusercontent.com').replace('/blob/', '/');
    }

    const id = 'repo-' + Math.random().toString(36).slice(2, 9);
    const repo: AppRepo = {
      id,
      name: input.name?.trim() || 'Community Repository',
      url,
      description: input.description?.trim(),
      enabled: true,
      appCount: 0,
    };
    appRepos.upsert(repo);
    return this.syncRepo(id);
  }

  async syncRepo(id: string): Promise<AppRepo> {
    const repo = appRepos.get(id);
    if (!repo) throw badRequest('Không tìm thấy kho repo');

    let fetchUrl = repo.url.trim();
    if (fetchUrl.includes('github.com') && fetchUrl.includes('/blob/')) {
      fetchUrl = fetchUrl.replace('github.com', 'raw.githubusercontent.com').replace('/blob/', '/');
    }

    try {
      const res = await fetch(fetchUrl, {
        headers: { 'User-Agent': 'ZenPanel-AppStore' },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      const data: any = await res.json();
      const rawApps: any[] = Array.isArray(data) ? data : Array.isArray(data.apps) ? data.apps : [];
      if (!rawApps.length) throw new Error('Kho repo không chứa ứng dụng nào hợp lệ');

      const validatedApps: CustomAppDefinition[] = rawApps.map((a: any, idx: number) => {
        const rawAppId = a.id || a.name?.toLowerCase().replace(/[^a-z0-9_-]/g, '-') || `app-${idx}`;
        const appId = rawAppId.startsWith(`${repo.id}-`) ? rawAppId : `${repo.id}-${rawAppId}`;
        return {
          id: appId,
          name: String(a.name || 'Unnamed App').trim(),
          description: String(a.description || '').trim(),
          category: a.category || 'tools',
          icon: a.icon || 'Package',
          website: a.website || '',
          platform: a.platform || 'all',
          appType: a.appType || 'docker',
          defaultPort: a.defaultPort ? Number(a.defaultPort) : a.port ? Number(a.port) : undefined,
          composeTemplate: a.composeTemplate || (a.compose ? String(a.compose) : undefined),
          nativeCommand: a.nativeCommand || (a.command ? String(a.command) : undefined),
          repoId: repo.id,
          repoName: repo.name,
          isCustom: true,
          createdAt: new Date().toISOString(),
        };
      });

      writeJson(`repo-cache/${repo.id}.json`, validatedApps);
      const updated: AppRepo = {
        ...repo,
        name: (typeof data === 'object' && data.name) ? data.name : repo.name,
        description: (typeof data === 'object' && data.description) ? data.description : repo.description,
        appCount: validatedApps.length,
        lastSynced: new Date().toISOString(),
        error: undefined,
      };
      appRepos.upsert(updated);
      return updated;
    } catch (err: any) {
      const updated: AppRepo = {
        ...repo,
        error: err?.message || String(err),
      };
      appRepos.upsert(updated);
      throw badRequest(`Không thể đồng bộ kho repo: ${err?.message || err}`);
    }
  }

  deleteRepo(id: string): void {
    const repo = appRepos.get(id);
    if (!repo) throw badRequest('Không tìm thấy kho repo');
    appRepos.remove(id);
    writeJson(`repo-cache/${id}.json`, []);
  }

  /** Tham số đầy đủ (kể cả mật khẩu) để xem / sửa trong "Cấu hình lại" */
  config(id: string): InstalledApp {
    findApp(id);
    const record = installed.get(id);
    if (!record) throw badRequest('Ứng dụng chưa được cài đặt');
    return record;
  }

  private validateParams(app: AppDefinition, input: Record<string, unknown>, current?: Record<string, string>): Record<string, string> {
    const params: Record<string, string> = {};
    for (const param of app.params) {
      const raw = input[param.key];
      let value: unknown = raw === undefined || raw === '' ? (current?.[param.key] ?? param.default) : raw;
      // Chỉ chữ + số để không vỡ cú pháp command của docker-compose
      if ((value === undefined || value === '') && param.generate) value = generatePassword(20, false);
      if ((value === undefined || value === '') && param.optional) {
        params[param.key] = '';
        continue;
      }
      if (value === undefined || value === '') throw badRequest(`Thiếu "${param.label}"`);
      const text = String(value).trim();
      if (param.type === 'port' && !isPort(Number(text))) throw badRequest(`${param.label} không hợp lệ`);
      if (param.type === 'password' && !/^[\w.\-+=@#%^*!]{4,200}$/.test(text)) {
        throw badRequest(`${param.label} chỉ được chứa chữ, số và . - + = @ # % ^ * ! _`);
      }
      if (param.key === 'webhookUrl' && text && !/^https?:\/\/\S+$/i.test(text)) throw badRequest('Webhook URL phải bắt đầu bằng http:// hoặc https://');
      params[param.key] = text;
    }
    const used = new Set(
      installed
        .all()
        .filter((record) => record.id !== app.id)
        .flatMap((record) => {
          const def = APP_CATALOG.find((a) => a.id === record.id);
          return def ? def.params.filter((p) => p.type === 'port').map((p) => record.params[p.key]) : [];
        }),
    );
    for (const param of app.params.filter((p) => p.type === 'port')) {
      if (used.has(params[param.key])) throw badRequest(`Cổng ${params[param.key]} đang được ứng dụng khác của ZenPanel sử dụng`);
    }
    return params;
  }

  /** Kiểm tra dung lượng ổ đĩa còn trống trước khi cài đặt để tránh làm đầy ổ cứng (full disk) */
  async assertSufficientDiskSpace(app: AppDefinition): Promise<{ free: number; total: number; mount: string; required: number }> {
    if (!this.adapter) return { free: 0, total: 0, mount: '/', required: 0 };
    const disks = await this.adapter.getDisks().catch(() => []);
    if (!disks.length) return { free: 0, total: 0, mount: '/', required: 0 };

    const targetDir = appDir(app.id);
    let primary = disks.find((d) => targetDir.toLowerCase().startsWith(d.mount.toLowerCase()));
    if (!primary) {
      primary = disks.find((d) => d.mount === '/' || /^[a-zA-Z]:\\?$/.test(d.mount)) ?? disks[0];
    }

    const freeBytes = primary.total - primary.used;
    // App AI cần tối thiểu 4.0 GB trống, các app khác tối thiểu 2.5 GB trống
    const requiredBytes = (app.category === 'ai' ? 4.0 : 2.5) * 1024 * 1024 * 1024;
    const requiredGb = (requiredBytes / (1024 * 1024 * 1024)).toFixed(1);
    const freeGb = (freeBytes / (1024 * 1024 * 1024)).toFixed(2);

    if (freeBytes < requiredBytes) {
      throw badRequest(
        `Dung lượng ổ đĩa khả dụng không đủ (${freeGb} GB còn trống trên phân vùng ${primary.mount}). ` +
        `Cần tối thiểu ${requiredGb} GB trống để cài đặt ${app.name} an toàn nhằm tránh làm đầy ổ đĩa (full disk) gây treo máy chủ. ` +
        `Vui lòng vào tab "Dọn dẹp" để giải phóng bớt dung lượng trước khi cài đặt.`
      );
    }

    return { free: freeBytes, total: primary.total, mount: primary.mount, required: requiredBytes };
  }

  /** Kiểm tra tham số và dung lượng đĩa trước khi chạy job cài đặt */
  async prepareInstall(id: string, input: Record<string, unknown>): Promise<Record<string, string>> {
    const app = findApp(id);
    if (installed.get(id)) throw badRequest('Ứng dụng đã được cài đặt');
    await this.assertSufficientDiskSpace(app);
    return this.validateParams(app, input);
  }

  prepareReconfigure(id: string, input: Record<string, unknown>): Record<string, string> {
    const app = findApp(id);
    return this.validateParams(app, input, this.config(id).params);
  }

  /** Ghi docker-compose.yml (+ file cấu hình đi kèm) với API key AI hiện tại */
  private async writeFiles(app: AppDefinition, params: Record<string, string>): Promise<string> {
    const dir = appDir(app.id);
    await mkdir(dir, { recursive: true });
    const ctx = this.ai.context();
    if (app.usesAiKeys) {
      const providers = Object.keys(ctx.ai);
      jobLog(providers.length ? `API key AI được nối vào app: ${providers.join(', ')}` : 'Chưa có API key AI nào (Cài đặt → AI). App vẫn chạy, thêm key sau rồi "Cấu hình lại".');
    }
    for (const [name, content] of Object.entries(app.files?.(params, ctx) ?? {})) {
      await writeFile(path.join(dir, name), content, { mode: 0o600 });
      jobLog(`Đã tạo ${path.join(dir, name)}`);
    }
    if (app.compose) {
      await writeFile(path.join(dir, 'docker-compose.yml'), app.compose(params, containerName(app.id), ctx), { mode: 0o600 });
      jobLog(`Đã tạo ${path.join(dir, 'docker-compose.yml')}`);
    }
    return dir;
  }

  /** Cài đặt Native App (Windows hoặc Linux GUI/CLI) */
  private async installNativeApp(app: AppDefinition, dir: string): Promise<void> {
    const isWindows = process.platform === 'win32';
    await mkdir(dir, { recursive: true });

    if (isWindows) {
      const { exec } = await import('node:child_process');
      const { promisify } = await import('node:util');
      const execAsync = promisify(exec);

      if (app.nativeInstall?.command) {
        jobLog(`Đang thực thi lệnh tùy chỉnh của ứng dụng: ${app.name}...`);
        await execAsync(`powershell -NoProfile -Command "${app.nativeInstall.command.replace(/\r?\n/g, ' ')}"`);
        jobLog(`✓ Hoàn tất thực thi lệnh cài đặt của ${app.name}`);
      } else if (app.id === 'tdrop') {
        jobLog('Đang kiểm tra và tìm bản phát hành mới nhất của T-Drop (TXAVL/T-Drop)...');
        let downloadUrl = 'https://github.com/TXAVL/T-Drop/releases/download/v0.1.10/T-Drop-Setup-0.1.10.exe';
        let releaseTag = 'v0.1.10';

        try {
          const res = await fetch('https://api.github.com/repos/TXAVL/T-Drop/releases/latest', {
            headers: { 'User-Agent': 'ZenPanel-AppStore' },
            signal: AbortSignal.timeout(6000),
          });
          if (res.ok) {
            const data: any = await res.json();
            if (data.tag_name) releaseTag = data.tag_name;
            const exeAsset = data.assets?.find(
              (a: any) =>
                typeof a.name === 'string' &&
                (a.name.toLowerCase().startsWith('t-drop-setup') || a.name.toLowerCase().endsWith('.exe')) &&
                !a.name.toLowerCase().includes('.blockmap'),
            );
            if (exeAsset?.browser_download_url) {
              downloadUrl = exeAsset.browser_download_url;
              jobLog(`✓ Đã phát hiện bản mới nhất: ${releaseTag} (${exeAsset.name})`);
            }
          }
        } catch {
          jobLog(`Lưu ý: Không thể truy vấn GitHub API, dùng URL mặc định chuẩn (${releaseTag})`);
        }

        jobLog(`Đang tải T-Drop Setup từ: ${downloadUrl}`);
        const installerPath = path.join(dir, 'T-Drop-Setup.exe');
        const script = `
          [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
          $ProgressPreference = 'SilentlyContinue'
          Invoke-WebRequest -Uri "${downloadUrl}" -OutFile "${installerPath}" -UseBasicParsing
        `;
        await execAsync(`powershell -NoProfile -Command "${script.replace(/\r?\n/g, ' ')}"`);
        jobLog(`✓ T-Drop Setup đã được tải thành công về: ${installerPath}`);

        // Chạy cài đặt tự động (silent switch /S)
        jobLog('Đang tiến hành cài đặt T-Drop vào hệ thống Windows...');
        try {
          await execAsync(`powershell -NoProfile -Command "Start-Process -FilePath '${installerPath}' -ArgumentList '/S' -Wait"`).catch(() => undefined);
          jobLog('✓ Đã chạy hoàn tất cài đặt T-Drop');
        } catch (err: any) {
          jobLog(`Lưu ý khi chạy cài đặt silent: ${err?.message || err}. Khởi chạy trình cài đặt trực tiếp...`);
          await execAsync(`powershell -NoProfile -Command "Start-Process -FilePath '${installerPath}'"`).catch(() => undefined);
        }

        // Tạo shortcut trên Desktop
        const desktopShortcut = `
          $WshShell = New-Object -ComObject WScript.Shell
          $installedExe = Join-Path $env:LOCALAPPDATA 'Programs\\T-Drop\\T-Drop.exe'
          $target = if (Test-Path $installedExe) { $installedExe } else { '${installerPath}' }
          $Shortcut = $WshShell.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\\T-Drop.lnk')
          $Shortcut.TargetPath = $target
          $Shortcut.WorkingDirectory = Split-Path $target
          $Shortcut.Save()
        `;
        await execAsync(`powershell -NoProfile -Command "${desktopShortcut.replace(/\r?\n/g, ' ')}"`);
        jobLog('✓ Đã tạo Shortcut T-Drop ngoài Desktop');
      } else if (app.id === 'unikey') {
        jobLog('Đang tải UniKey Windows 64-bit...');
        const zipPath = path.join(dir, 'unikey.zip');
        const script = `
          [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
          $url = "https://www.unikey.org/assets/release/unikey43RC5-200929-win64.zip"
          Invoke-WebRequest -Uri $url -OutFile "${zipPath}" -UseBasicParsing
          Expand-Archive -Path "${zipPath}" -DestinationPath "${dir}" -Force
          Remove-Item -Path "${zipPath}" -Force -ErrorAction SilentlyContinue
        `;
        await execAsync(`powershell -NoProfile -Command "${script.replace(/\r?\n/g, ' ')}"`);
        jobLog(`✓ UniKey đã được giải nén sẵn sàng trong: ${dir}`);
      } else if (app.id === '7zip') {
        jobLog('Đang tải và cài đặt 7-Zip silent...');
        const installerPath = path.join(dir, '7z-installer.exe');
        const script = `
          [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
          $url = "https://www.7-zip.org/a/7z2408-x64.exe"
          Invoke-WebRequest -Uri $url -OutFile "${installerPath}" -UseBasicParsing
          Start-Process -FilePath "${installerPath}" -ArgumentList "/S" -Wait
          Remove-Item -Path "${installerPath}" -Force -ErrorAction SilentlyContinue
        `;
        await execAsync(`powershell -NoProfile -Command "${script.replace(/\r?\n/g, ' ')}"`);
        jobLog('✓ 7-Zip đã được cài đặt thành công vào hệ thống Windows');
      } else if (app.id === 'notepadplusplus') {
        jobLog('Đang tải và cài đặt Notepad++ silent...');
        const installerPath = path.join(dir, 'npp-installer.exe');
        const script = `
          [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
          $url = "https://github.com/notepad-plus-plus/notepad-plus-plus/releases/download/v8.6.9/npp.8.6.9.Installer.x64.exe"
          Invoke-WebRequest -Uri $url -OutFile "${installerPath}" -UseBasicParsing
          Start-Process -FilePath "${installerPath}" -ArgumentList "/S" -Wait
          Remove-Item -Path "${installerPath}" -Force -ErrorAction SilentlyContinue
        `;
        await execAsync(`powershell -NoProfile -Command "${script.replace(/\r?\n/g, ' ')}"`);
        jobLog('✓ Notepad++ đã được cài đặt thành công vào hệ thống Windows');
      } else if (app.id === 'everything') {
        jobLog('Đang tải và cài đặt Everything Search silent...');
        const installerPath = path.join(dir, 'Everything-Setup.exe');
        const script = `
          [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
          $url = "https://www.voidtools.com/Everything-1.4.1.1026.x64-Setup.exe"
          Invoke-WebRequest -Uri $url -OutFile "${installerPath}" -UseBasicParsing
          Start-Process -FilePath "${installerPath}" -ArgumentList "/S" -Wait
          Remove-Item -Path "${installerPath}" -Force -ErrorAction SilentlyContinue
        `;
        await execAsync(`powershell -NoProfile -Command "${script.replace(/\r?\n/g, ' ')}"`);
        jobLog('✓ Everything Search đã được cài đặt thành công vào hệ thống Windows');
      } else if (app.id === 'pwsh7') {
        jobLog('Đang cài đặt PowerShell 7 (Core)...');
        try {
          await execAsync(`powershell -NoProfile -Command "winget install Microsoft.PowerShell --silent --accept-source-agreements --accept-package-agreements"`);
          jobLog('✓ PowerShell 7 đã được cài đặt qua winget');
        } catch {
          jobLog('Thử tải gói MSI PowerShell 7 x64 từ GitHub...');
          const msiPath = path.join(dir, 'pwsh7.msi');
          const script = `
            $url = "https://github.com/PowerShell/PowerShell/releases/download/v7.4.5/PowerShell-7.4.5-win-x64.msi"
            Invoke-WebRequest -Uri $url -OutFile "${msiPath}" -UseBasicParsing
            Start-Process msiexec.exe -ArgumentList "/i \`"${msiPath}\`" /qn /norestart" -Wait
            Remove-Item -Path "${msiPath}" -Force -ErrorAction SilentlyContinue
          `;
          await execAsync(`powershell -NoProfile -Command "${script.replace(/\r?\n/g, ' ')}"`);
          jobLog('✓ PowerShell 7 MSI đã được cài đặt hoàn tất');
        }
      } else if (app.id === 'tailscale-win') {
        jobLog('Đang tải và cài đặt Tailscale VPN cho Windows...');
        const installerPath = path.join(dir, 'tailscale-setup.exe');
        const script = `
          [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
          $url = "https://pkgs.tailscale.com/stable/tailscale-setup-latest.exe"
          Invoke-WebRequest -Uri $url -OutFile "${installerPath}" -UseBasicParsing
          Start-Process -FilePath "${installerPath}" -ArgumentList "/quiet /norestart" -Wait
          Remove-Item -Path "${installerPath}" -Force -ErrorAction SilentlyContinue
        `;
        await execAsync(`powershell -NoProfile -Command "${script.replace(/\r?\n/g, ' ')}"`);
        jobLog('✓ Tailscale VPN đã được cài đặt thành công vào hệ thống Windows');
      } else if (app.id === 'openssh-win') {
        jobLog('Đang kích hoạt và cấu hình OpenSSH Server trên Windows...');
        const script = `
          Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0 -ErrorAction SilentlyContinue
          Start-Service sshd -ErrorAction SilentlyContinue
          Set-Service -Name sshd -StartupType 'Automatic' -ErrorAction SilentlyContinue
          New-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -DisplayName 'OpenSSH Server (sshd)' -Enabled True -Direction Inbound -Protocol TCP -Action Allow -LocalPort 22 -ErrorAction SilentlyContinue
        `;
        await execAsync(`powershell -NoProfile -Command "${script.replace(/\r?\n/g, ' ')}"`);
        jobLog('✓ OpenSSH Server đã được kích hoạt thành công trên Windows (port 22)');
      } else if (app.id === 'git-win') {
        jobLog('Đang cài đặt Git for Windows & Git Bash...');
        try {
          await execAsync('powershell -NoProfile -Command "winget install --id Git.Git -e --source winget --accept-source-agreements --accept-package-agreements --silent"');
          jobLog('✓ Git for Windows đã được cài đặt qua winget');
        } catch {
          jobLog('Thử tải bộ cài Git x64 độc lập...');
          const installerPath = path.join(dir, 'Git-Installer.exe');
          const script = `
            $url = "https://github.com/git-for-windows/git/releases/download/v2.47.1.windows.1/Git-2.47.1-64-bit.exe"
            Invoke-WebRequest -Uri $url -OutFile "${installerPath}" -UseBasicParsing
            Start-Process -FilePath "${installerPath}" -ArgumentList "/VERYSILENT /NORESTART" -Wait
            Remove-Item -Path "${installerPath}" -Force -ErrorAction SilentlyContinue
          `;
          await execAsync(`powershell -NoProfile -Command "${script.replace(/\r?\n/g, ' ')}"`);
          jobLog('✓ Git for Windows đã được cài đặt thành công');
        }
      }
    } else {
      // Linux
      const { exec } = await import('node:child_process');
      const { promisify } = await import('node:util');
      const execAsync = promisify(exec);

      if (app.nativeInstall?.command) {
        jobLog(`Đang thực thi lệnh tùy chỉnh của ứng dụng: ${app.name}...`);
        await execAsync(app.nativeInstall.command);
        jobLog(`✓ Hoàn tất thực thi lệnh cài đặt của ${app.name}`);
      } else if (app.id === 'btop') {
        jobLog('Đang cài đặt btop monitor qua package manager...');
        await execAsync('apt-get update && apt-get install -y btop || (dnf install -y btop || pacman -S --noconfirm btop || apk add btop)');
        jobLog('✓ btop++ monitor đã được cài đặt thành công!');
      } else if (app.id === 'fastfetch') {
        jobLog('Đang cài đặt fastfetch...');
        await execAsync('apt-get update && apt-get install -y fastfetch || (add-apt-repository -y ppa:zhangsongcui3371/fastfetch && apt-get update && apt-get install -y fastfetch || dnf install -y fastfetch || pacman -S --noconfirm fastfetch)');
        jobLog('✓ Fastfetch đã được cài đặt thành công!');
      } else if (app.id === 'fail2ban') {
        jobLog('Đang cài đặt và kích hoạt Fail2ban...');
        await execAsync('apt-get update && apt-get install -y fail2ban && systemctl enable --now fail2ban');
        jobLog('✓ Fail2ban đã hoạt động và đang bảo vệ các cổng mạng');
      } else if (app.id === 'certbot') {
        jobLog('Đang cài đặt Certbot (Let\'s Encrypt)...');
        await execAsync('apt-get update && apt-get install -y certbot');
        jobLog('✓ Certbot đã được cài đặt thành công!');
      } else if (app.id === 'coccoc') {
        jobLog('Đang tải gói Cốc Cốc (.deb)...');
        await execAsync('curl -fsSL https://files.coccoc.com/browser/coccoc.deb -o /tmp/coccoc.deb');
        jobLog('Đang cài đặt trình duyệt Cốc Cốc qua dpkg / apt...');
        await execAsync('dpkg -i /tmp/coccoc.deb || apt-get install -fy');
        jobLog('✓ Trình duyệt Cốc Cốc đã cài đặt thành công!');
      } else if (app.id === 'ibus-bamboo') {
        jobLog('Đang thêm PPA ibus-bamboo và cài đặt bộ gõ tiếng Việt...');
        await execAsync('add-apt-repository -y ppa:bamboo-engine/ibus-bamboo && apt-get update && apt-get install -y ibus-bamboo');
        jobLog('✓ Bộ gõ tiếng Việt IBus-Bamboo đã cài đặt thành công!');
      }
    }
  }

  /** Kiểm tra chắc chắn container sống và cổng dịch vụ thực sự sẵn sàng (webPort phải trả về HTTP 200) */
  private async waitForServiceReady(app: AppDefinition, params: Record<string, string>, timeoutMs = 120_000): Promise<void> {
    const proj = projectName(app.id);
    const cName = containerName(app.id);
    const webPortNum = app.webPort && params[app.webPort] ? Number(params[app.webPort]) : null;
    const isHttpApp = Boolean(webPortNum) || (app.id === 'ollama' && Boolean(params.port));
    const httpPort = webPortNum ?? (app.id === 'ollama' && params.port ? Number(params.port) : null);
    const tcpPort = !isHttpApp && params.port && isPort(Number(params.port)) ? Number(params.port) : null;

    if (!httpPort && !tcpPort) return;

    const logTailOnError = async () => {
      const tail = await this.docker.logs(cName, 25).catch(() => '');
      if (tail.trim()) jobLog(`--- Log cuối của ${cName} ---\n${tail.trim()}`);
    };

    const assertContainerAlive = async () => {
      const list = await this.docker.containers().catch(() => [] as DockerContainer[]);
      const own = list.filter((c) => c.project === proj || c.name.replace(/^\//, '').startsWith(cName));
      const dead = own.find((c) => c.state === 'exited' || c.state === 'dead');
      if (dead) {
        await logTailOnError();
        throw new Error(`Container ${dead.name} đã thoát (${dead.status}) trước khi cổng sẵn sàng.`);
      }
    };

    if (httpPort) {
      const scheme = app.webScheme ?? 'http';
      const url = `${scheme}://127.0.0.1:${httpPort}/`;
      jobStep(`Kiểm tra HTTP 200 trên cổng ${httpPort}`);
      jobLog(`Đang chờ ${url} trả về HTTP 200...`);
      const deadline = Date.now() + timeoutMs;
      let lastDetail = 'chưa có phản hồi';
      while (Date.now() < deadline) {
        await assertContainerAlive();
        const probe = await probeHttp(url);
        if ('status' in probe) {
          if (probe.status === 200) {
            jobLog(`✔ Cổng ${httpPort} (${scheme.toUpperCase()}) đã trả về HTTP 200 OK (${probe.finalUrl})`);
            return;
          }
          lastDetail = `HTTP ${probe.status}`;
        } else {
          lastDetail = probe.error;
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
      await logTailOnError();
      throw new Error(`Cổng ${httpPort} chưa trả về HTTP 200 sau ${Math.round(timeoutMs / 1000)}s (trạng thái cuối: ${lastDetail}). Cài đặt / khởi động thất bại!`);
    }

    if (tcpPort) {
      jobStep(`Kiểm tra cổng TCP ${tcpPort}`);
      const ok = await waitForPort(tcpPort, 45_000);
      await assertContainerAlive();
      if (!ok) {
        await logTailOnError();
        throw new Error(`Cổng TCP ${tcpPort} không phản hồi sau 45s.`);
      }
      jobLog(`✔ Cổng TCP ${tcpPort} đã mở và nhận kết nối`);
    }
  }

  async install(id: string, params: Record<string, string>): Promise<void> {
    const app = findApp(id);
    jobStep('Kiểm tra máy chủ');
    jobLog(`Ứng dụng: ${app.name}`);
    try {
      const disk = await this.assertSufficientDiskSpace(app);
      if (disk.total > 0) {
        jobLog(`Kiểm tra ổ đĩa ${disk.mount}: còn trống ${(disk.free / 1073741824).toFixed(2)} GB / tổng ${(disk.total / 1073741824).toFixed(2)} GB (an toàn) ✔`);
      }
    } catch (err) {
      jobLog(`✘ LỖI Ổ ĐĨA: ${(err as Error).message}`);
      throw err;
    }

    if (app.appType === 'native') {
      jobStep('Tải & cài đặt bộ cài');
      const dir = appDir(app.id);
      await this.installNativeApp(app, dir);
      installed.upsert({ id, params, installedAt: new Date().toISOString() });
      jobLog(`
🎉 Cài đặt hoàn tất ${app.name}!`);
      jobResult({ appId: id, native: true });
      return;
    }

    jobStep('Tạo cấu hình docker-compose');
    const dir = await this.writeFiles(app, params);
    const project = ['-p', projectName(id)];
    try {
      jobStep('Tải image từ Docker Hub');
      jobLog('Đang tải image (lần đầu có thể mất vài phút)...');
      await this.docker.compose([...project, 'pull'], dir);
      jobStep('Khởi động container');
      await this.docker.compose([...project, 'up', '-d', '--remove-orphans'], dir);
      await this.waitForServiceReady(app, params, 120_000);
    } catch (err) {
      // Dọn dẹp nếu cài thất bại để có thể cài lại
      await this.docker.compose([...project, 'down'], dir).catch(() => undefined);
      throw err;
    }
    installed.upsert({ id, params, installedAt: new Date().toISOString() });

    if (app.webPort && params[app.webPort]) {
      jobLog(`
➜ Mở app: bấm "Truy cập" trên thẻ ${app.name} → "Bật link public", hoặc http://<IP máy chủ>:${params[app.webPort]}`);
    }
    jobResult({ appId: id, webPort: app.webPort ? Number(params[app.webPort]) : null, ready: true });
  }

  /** Đổi tham số / nạp lại API key AI rồi tạo lại container (dữ liệu trong volume giữ nguyên) */
  async reconfigure(id: string, params: Record<string, string>): Promise<void> {
    const app = findApp(id);
    const record = this.config(id);
    if (app.appType === 'native') {
      installed.upsert({ ...record, params });
      return;
    }
    const dir = await this.writeFiles(app, params);
    await this.docker.compose(['-p', projectName(id), 'up', '-d', '--remove-orphans'], dir);
    await this.waitForServiceReady(app, params, 90_000);
    installed.upsert({ ...record, params });
    // Đổi cổng thì tunnel phải trỏ sang cổng mới
    if (app.webPort && this.tunnels.state(id).enabled && params[app.webPort] !== record.params[app.webPort]) {
      jobLog('Cổng web đổi → bật lại link public');
      await this.tunnels.enable(id, Number(params[app.webPort]), app.webScheme ?? 'http');
    }
  }

  async setPublicLink(id: string, enabled: boolean): Promise<TunnelState & { enabled: boolean }> {
    const app = findApp(id);
    const record = this.config(id);
    if (!app.webPort) throw badRequest('Ứng dụng này không có giao diện web');
    if (enabled) await this.tunnels.enable(id, Number(record.params[app.webPort]), app.webScheme ?? 'http');
    else this.tunnels.disable(id);
    return this.tunnels.state(id);
  }

  async action(id: string, action: 'start' | 'stop' | 'restart' | 'update'): Promise<void> {
    const app = findApp(id);
    if (!installed.get(id)) throw badRequest('Ứng dụng chưa được cài đặt');

    if (app.appType === 'native') {
      const record = installed.get(id);
      if (action === 'stop' && record) {
        installed.upsert({ ...record, stopped: true } as any);
      } else if (action === 'start' && record) {
        const { stopped: _, ...rest } = record as any;
        installed.upsert(rest);
      }

      if (action === 'update') {
        jobLog(`Đang cập nhật phiên bản mới nhất cho ứng dụng ${app.name}...`);
        await this.installNativeApp(app, appDir(id));
        jobLog(`✓ Cập nhật ứng dụng ${app.name} hoàn tất!`);
        return;
      }

      const isWindows = process.platform === 'win32';
      if (isWindows && app.nativeInstall?.targetExe) {
        const { exec } = await import('node:child_process');
        const { promisify } = await import('node:util');
        const execAsync = promisify(exec);
        const exeName = app.nativeInstall.targetExe.replace(/\.exe$/i, '');
        const exePath = path.join(appDir(id), app.nativeInstall.targetExe);

        if (action === 'stop' || action === 'restart') {
          await execAsync(`powershell -NoProfile -Command "Stop-Process -Name '${exeName}' -Force -ErrorAction SilentlyContinue"`).catch(() => undefined);
        }
        if (action === 'start' || action === 'restart') {
          await execAsync(`powershell -NoProfile -Command "Start-Process -FilePath '${exePath}' -WorkingDirectory '${appDir(id)}' -ErrorAction SilentlyContinue"`).catch(() => undefined);
        }
      }
      return;
    }

    const dir = appDir(id);
    const project = ['-p', projectName(id)];
    const record = installed.get(id);

    // Tự động làm mới file cấu hình docker-compose.yml từ catalog để fix lỗi template cũ
    if (app.compose && record) {
      await this.writeFiles(app, record.params);
    }

    if (action === 'update') {
      jobStep('Tải image mới nhất');
      jobLog(`Đang cập nhật image mới nhất cho ứng dụng ${app.name}...`);
      await this.docker.compose([...project, 'pull'], dir);
      jobStep('Tạo lại container');
      const out = await this.docker.compose([...project, 'up', '-d', '--remove-orphans'], dir);
      if (out) jobLog(out);
      if (record) await this.waitForServiceReady(app, record.params, 90_000);
      jobLog(`✓ Cập nhật ${app.name} thành công!`);
    } else if (action === 'start') {
      jobLog(`Đang khởi động ứng dụng ${app.name}...`);
      const out = await this.docker.compose([...project, 'up', '-d'], dir);
      if (out) jobLog(out);
      if (record) await this.waitForServiceReady(app, record.params, 90_000);
      jobLog(`✓ Khởi động ${app.name} thành công!`);
    } else if (action === 'restart') {
      jobLog(`Đang khởi động lại ứng dụng ${app.name}...`);
      const out = await this.docker.compose([...project, 'restart'], dir);
      if (out) jobLog(out);
      if (record) await this.waitForServiceReady(app, record.params, 90_000);
      jobLog(`✓ Khởi động lại ${app.name} thành công!`);
    } else {
      jobLog(`Đang dừng ứng dụng ${app.name}...`);
      try {
        const out = await this.docker.compose([...project, action], dir);
        jobLog(out || `✓ Đã dừng ${app.name}!`);
      } catch (err: unknown) {
        const msg = String((err as Error)?.message || '');
        if (msg.includes('no container found')) {
          jobLog(`Container của ${app.name} đã dừng trước đó.`);
          return;
        }
        throw err;
      }
    }
  }

  async uninstall(id: string, removeData: boolean): Promise<void> {
    const app = findApp(id);
    const dir = appDir(id);
    this.tunnels.disable(id);

    if (app.appType === 'native') {
      await this.action(id, 'stop').catch(() => undefined);
      installed.remove(id);
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
      return;
    }

    await this.docker.compose(['-p', projectName(id), 'down', ...(removeData ? ['-v'] : [])], dir).catch(() => undefined);
    installed.remove(id);
    await rm(dir, { recursive: true, force: true });
  }

  async composeFile(id: string): Promise<string> {
    const app = findApp(id);
    if (!installed.get(id)) throw badRequest('Ứng dụng chưa được cài đặt');
    if (app.appType === 'native') throw badRequest('Ứng dụng native không sử dụng docker-compose.yml');
    return path.join(appDir(id), 'docker-compose.yml');
  }
}
