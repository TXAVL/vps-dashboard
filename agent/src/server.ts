// ZenPanel Agent - API Server (Fastify) + phục vụ Dashboard
import { existsSync, readFileSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import Fastify from 'fastify';
import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import { config } from './config.js';
import { ensureAdminAccount, requireAuth } from './core/auth.js';
import { printBanner, printTunnelChanged, printTunnelWarning } from './core/banner.js';
import type { AppContext } from './core/context.js';
import { detectAdapter } from './core/detector.js';
import { CommandError } from './core/exec.js';
import { MetricsCollector } from './core/metrics.js';
import { HttpError } from './core/validate.js';
import { authRoutes } from './routes/auth.routes.js';
import { dockerRoutes } from './routes/docker.routes.js';
import { fileDownloadRoute, fileRoutes } from './routes/files.routes.js';
import { panelRoutes } from './routes/panel.routes.js';
import { procRoutes } from './routes/procs.routes.js';
import { aiGatewayRoutes, aiPanelRoutes, GATEWAY_PREFIXES, ollamaRoutes } from './routes/ai.routes.js';
import { httpRoutes } from './routes/http.routes.js';
import { phpRoutes } from './routes/php.routes.js';
import { siteRoutes } from './routes/sites.routes.js';
import { systemRoutes } from './routes/system.routes.js';
import { opsRoutes } from './routes/ops.routes.js';
import { accessRoutes } from './routes/access.routes.js';
import { bridgeRoutes } from './routes/bridge.routes.js';
import { uptimeRoutes } from './routes/uptime.routes.js';
import { UptimeService } from './services/uptime.service.js';
import { AccessService } from './services/access.service.js';
import { AlertService } from './services/alerts.service.js';
import { AuditService } from './services/audit.service.js';
import { MalwareService } from './services/malware.service.js';
import { McpService } from './services/mcp.service.js';
import { SecureFolderService } from './services/securefolder.service.js';
import { BackupService } from './services/backup.service.js';
import { LogService } from './services/logs.service.js';
import { AiService } from './services/ai.service.js';
import { AiGatewayService } from './services/aigateway.service.js';
import { AiCompanyService } from './services/aicompany.service.js';
import { HttpClientService } from './services/httpclient.service.js';
import { AppStoreService } from './services/appstore.service.js';
import { AppTunnelService } from './services/apptunnel.service.js';
import { CleanService } from './services/clean.service.js';
import { CloudflareService } from './services/cloudflare.service.js';
import { DatabaseService } from './services/database.service.js';
import { DockerService } from './services/docker.service.js';
import { PhpService } from './services/php.service.js';
import { SiteService } from './services/site.service.js';
import { SpeedtestService } from './services/speedtest.service.js';
import { StackService } from './services/stack.service.js';
import { DockerHubService } from './services/dockerhub.service.js';
import { ProcessManager } from './services/procman.service.js';
import { TaskService } from './services/task.service.js';
import { UpdateService } from './services/update.service.js';
import { TunnelService } from './services/tunnel.service.js';
import { realtimeRoutes } from './ws/realtime.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

async function main() {
  const credentials = ensureAdminAccount();
  const adapter = detectAdapter();
  const osInfo = await adapter.getInfo();
  const metrics = new MetricsCollector(adapter);
  metrics.start();

  const tunnel = config.tunnelEnabled ? new TunnelService(adapter, `http://127.0.0.1:${config.port}`, config.cloudflaredPath) : null;
  const ctx: AppContext = { adapter, osInfo, metrics, tunnel, port: config.port, startedAt: Date.now(), version: pkg.version };

  const docker = new DockerService(adapter);
  const ai = new AiService();
  const gateway = new AiGatewayService(ai);
  const company = new AiCompanyService(ai, gateway);
  const http = new HttpClientService();
  const appTunnels = new AppTunnelService(adapter);
  const apps = new AppStoreService(docker, ai, appTunnels, adapter);
  const stacks = new StackService(docker);
  const hub = new DockerHubService();
  const procs = new ProcessManager(adapter);
  const speedtest = new SpeedtestService();
  const databases = new DatabaseService(docker, apps, adapter);
  const sites = new SiteService(adapter);
  const tasks = new TaskService(adapter);
  tasks.startScheduler();
  const updates = new UpdateService(adapter, pkg.version);
  const cloudflare = new CloudflareService();
  const clean = new CleanService(adapter, docker);
  const php = new PhpService(adapter);
  const backups = new BackupService(adapter, sites, databases, docker);
  const logs = new LogService(adapter, sites);
  const access = new AccessService(adapter);
  const alerts = new AlertService(adapter, metrics);
  const uptime = new UptimeService(alerts, sites, pkg.version);
  const audit = new AuditService();
  const malware = new MalwareService(sites);
  const secure = new SecureFolderService(adapter);

  const app = Fastify({ logger: { level: process.env.ZENPANEL_LOG_LEVEL ?? 'warn' }, bodyLimit: 10 * 1024 * 1024 });

  // CORS toàn diện: Hỗ trợ mọi web app từ App Store (Open WebUI, LibreChat, NextChat, Dify...),
  // website ngoài có gắn domain hoặc link public, và client OpenAI SDK kết nối từ bên ngoài
  app.addHook('onRequest', async (req, reply) => {
    reply.header('Access-Control-Allow-Origin', '*');
    reply.header('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, DELETE, PATCH, OPTIONS');
    reply.header('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept, Origin, User-Agent, DNT, Cache-Control, X-Mx-ReqToken, Keep-Alive, X-Requested-With, If-Modified-Since, x-api-key, *');
    reply.header('Access-Control-Expose-Headers', '*');
    reply.header('Access-Control-Max-Age', '86400');

    if (req.method === 'OPTIONS') {
      return reply.code(204).send();
    }
  });

  await app.register(fastifyWebsocket);
  await app.register(fastifyMultipart, { limits: { fileSize: 4 * 1024 * 1024 * 1024 } });

  app.setErrorHandler((err: Error, req, reply) => {
    if (err instanceof HttpError) return reply.code(err.statusCode).send({ error: err.message });
    if (err instanceof CommandError) return reply.code(500).send({ error: err.message });
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return reply.code(404).send({ error: 'Không tìm thấy file hoặc thư mục' });
    if (code === 'EACCES' || code === 'EPERM') return reply.code(403).send({ error: 'Không đủ quyền. Hãy chạy ZenPanel Agent với quyền root/Administrator.' });
    if (code === 'EEXIST') return reply.code(409).send({ error: 'File hoặc thư mục đã tồn tại' });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) req.log.error(err);
    return reply.code(status).send({ error: err.message });
  });

  app.get('/api/health', async () => ({ status: 'ok', name: 'ZenPanel', version: pkg.version }));
  await app.register(authRoutes);
  await app.register(fileDownloadRoute);
  // AI Gateway chuẩn OpenAI, xác thực bằng API key riêng của gateway
  for (const prefix of GATEWAY_PREFIXES) await app.register(async (scope) => aiGatewayRoutes(scope, { gateway }), { prefix });
  // API chuẩn Anthropic dưới /zen (ANTHROPIC_BASE_URL=https://<host>/zen -> /zen/v1/messages đã có ở trên)
  for (const prefix of ['/ollama', '/ollama/k/:key']) await app.register(async (scope) => ollamaRoutes(scope, { gateway }), { prefix });

  // Trang cầu nối lấy link mới sau cập nhật (xem bridge.routes.ts)
  await app.register(bridgeRoutes);
  // MCP server (JSON-RPC qua HTTP) xác thực bằng API token riêng
  const mcp = new McpService({ adapter, metrics, docker, sites, logs, clean, backups, audit, procs, ai, gateway, tasks, version: pkg.version });
  mcp.register(app);

  // Mọi API còn lại bắt buộc đăng nhập
  await app.register(async (secured) => {
    secured.addHook('preHandler', requireAuth);
    audit.attach(secured);
    mcp.registerPanelRoutes(secured);
    await systemRoutes(secured, ctx, { clean });
    await fileRoutes(secured, ctx);
    await dockerRoutes(secured, ctx, { docker, apps, databases, stacks, hub });
    await procRoutes(secured, { procs });
    await aiPanelRoutes(secured, { ai, gateway, company });
    await httpRoutes(secured, { http });
    await phpRoutes(secured, { php });
    await siteRoutes(secured, ctx, { sites, cloudflare });
    await panelRoutes(secured, ctx, { updates, tasks, ai, speedtest });
    await opsRoutes(secured, { backups, logs, clean, databases });
    await accessRoutes(secured, { access, alerts, audit, malware, secure });
    await uptimeRoutes(secured, { uptime });
  });
  // WebSocket tự xác thực bằng ?token= (trình duyệt không gửi được header Authorization)
  await app.register(async (wsScope) => realtimeRoutes(wsScope, ctx));

  if (existsSync(path.join(config.dashboardDir, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: config.dashboardDir,
      // File trong assets/ có hash trong tên nên cache lâu dài; index.html luôn lấy bản mới
      setHeaders: (res, filePath) => {
        res.header('Cache-Control', filePath.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
    // SPA: mọi đường dẫn không phải API trả về index.html; các đường dẫn gateway trả về lỗi JSON chuẩn OpenAI
    app.setNotFoundHandler((req, reply) => {
      const url = req.url;
      const isGateway = url.startsWith('/mcp') || url.startsWith('/zen/mcp') || url.startsWith('/ollama') || url.startsWith('/zen/') || url.startsWith('/ai/') || url.startsWith('/v1/') || url === '/v1' || url === '/zen/v1' || url === '/ai/v1';
      if (isGateway) {
        return reply
          .code(404)
          .header('Content-Type', 'application/json; charset=utf-8')
          .header('Access-Control-Allow-Origin', '*')
          .send({
            error: {
              message: `Đường dẫn "${url}" không tồn tại trên ZenPanel AI Gateway. Các endpoint khả dụng: POST /chat/completions, GET /models, GET /health, GET /`,
              type: 'not_found_error',
              param: null,
              code: 404,
            },
          });
      }
      if (url.startsWith('/api/') || url.startsWith('/ws/')) {
        return reply.code(404).send({ error: 'Endpoint không tồn tại' });
      }
      return reply.sendFile('index.html');
    });
  } else {
    app.get('/', async () => ({ name: 'ZenPanel Agent', note: 'Chưa build dashboard. Chạy: cd dashboard && npm run build' }));
  }

  await app.listen({ host: config.host, port: config.port });
  void sites.bootstrap();
  updates.startAuto();
  clean.startAuto();
  alerts.start();
  uptime.start();
  backups.startScheduler();
  appTunnels.bootstrap();
  void procs.bootstrap();

  let publicUrl: string | null = null;
  let tunnelNote: string | undefined;

  const saveTunnelUrl = async (url: string | null) => {
    try {
      const file = path.join(config.dataDir, 'tunnel.url');
      if (url) await writeFile(file, url.trim(), 'utf8');
      else await rm(file, { force: true });
    } catch {
      // Bỏ qua lỗi ghi file nếu quyền hạn chưa cấp
    }
  };

  if (tunnel) {
    tunnel.on('download', (url: string) => console.log(`Đang tải cloudflared từ ${url} ...`));
    console.log('Đang mở Cloudflare Tunnel (trycloudflare.com) ...');
    try {
      publicUrl = await tunnel.start();
      void saveTunnelUrl(publicUrl);
    } catch (err) {
      tunnelNote = `Lỗi: ${(err as Error).message}`;
      void saveTunnelUrl(null);
    }

    // Báo lại trên console nếu tunnel rớt và được cấp domain mới
    tunnel.on('state', (state) => {
      if (state.status === 'online' && state.url && state.url !== publicUrl) {
        publicUrl = state.url;
        void saveTunnelUrl(state.url);
        printTunnelChanged(state.url);
      } else if (state.status === 'error' && state.error) {
        void saveTunnelUrl(null);
        printTunnelWarning(`${state.error}, đang thử kết nối lại...`);
      }
    });
  }

  printBanner({ osInfo, host: config.host, port: config.port, publicUrl, tunnelNote, credentials });

  const shutdown = async () => {
    // Không xoá tunnel.url hay dừng tunnel khi tắt tiến trình Node để giữ nguyên kết nối & URL
    // TryCloudflare khi agent được khởi động lại hoặc cập nhật phiên bản.
    metrics.stop();
    updates.stop();
    uptime.stop();
    appTunnels.stopAll();
    await procs.shutdown();
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('ZenPanel Agent không khởi động được:', err);
  process.exit(1);
});
