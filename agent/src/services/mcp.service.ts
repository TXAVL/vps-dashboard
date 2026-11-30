// ZenPanel - MCP server (Model Context Protocol qua HTTP): cho Claude, Cursor, Antigravity, n8n... xem và quản trị VPS, bots và AI Gateway.
// Xác thực bằng API token (zpt_...). Công cụ đọc dùng được với mọi token; công cụ thay đổi cần token quyền "Đầy đủ".
// Không có công cụ chạy lệnh shell tuỳ ý.
import type { FastifyInstance } from 'fastify';
import type { OSAdapter, ServiceAction } from '../adapters/base.adapter.js';
import { verifyApiTokenForMcp, type TokenScope } from '../core/apitokens.js';
import type { MetricsCollector } from '../core/metrics.js';
import { clientIp } from '../core/auth.js';
import { addMcpLog } from '../core/mcplog.js';
import { readJson, writeJson } from '../core/store.js';
import { badRequest, isServiceName } from '../core/validate.js';
import type { AiService } from './ai.service.js';
import type { AiGatewayService } from './aigateway.service.js';
import type { AuditService } from './audit.service.js';
import type { BackupService } from './backup.service.js';
import type { CleanService } from './clean.service.js';
import type { DockerService } from './docker.service.js';
import type { LogService } from './logs.service.js';
import type { ProcessManager } from './procman.service.js';
import type { SiteService } from './site.service.js';
import type { TaskService } from './task.service.js';
import { MCP_SETUP_SCRIPT } from './mcp.setup.js';

type Json = Record<string, unknown>;
interface Caller {
  tokenId?: string;
  client?: string;
  country?: string | null;
  name: string;
  scope: TokenScope;
  ip: string;
}

interface Tool {
  name: string;
  category: 'system' | 'procs' | 'docker' | 'ai' | 'ops';
  description: string;
  inputSchema: Json;
  /** true = thay đổi hệ thống, cần token quyền Đầy đủ */
  write?: boolean;
  /** true = quyền cốt lõi bắt buộc, không thể tắt trên UI */
  required?: boolean;
  requiredReason?: string;
  run: (args: Json, caller: Caller) => Promise<unknown>;
}

interface McpPolicy {
  disabledTools: string[];
}

const POLICY_FILE = 'mcp-policy.json';

interface ResourceDef {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
  read: () => Promise<unknown>;
}

interface PromptDef {
  name: string;
  description: string;
  arguments?: { name: string; description: string; required?: boolean }[];
  render: (args: Json) => string;
}

const PROTOCOL = '2025-03-26';
const obj = (properties: Json, required: string[] = []): Json => ({ type: 'object', properties, required, additionalProperties: false });
const str = (description: string, extra: Json = {}): Json => ({ type: 'string', description, ...extra });

export class McpService {
  private tools: Tool[];
  private resources: ResourceDef[];
  private prompts: PromptDef[];
  private disabledTools = new Set<string>();
  /** Lưu tên client thật từ MCP initialize.clientInfo (vd Antigravity, Claude Code, Cursor) theo tokenId:ip */
  private clientInfoCache = new Map<string, string>();

  constructor(
    private readonly deps: {
      adapter: OSAdapter;
      metrics: MetricsCollector;
      docker: DockerService;
      sites: SiteService;
      logs: LogService;
      clean: CleanService;
      backups: BackupService;
      audit: AuditService;
      procs: ProcessManager;
      ai: AiService;
      gateway: AiGatewayService;
      tasks: TaskService;
      version: string;
    },
  ) {
    const { adapter, metrics, docker, sites, logs, clean, backups, procs, ai, gateway, tasks } = deps;

    const resolveProc = async (idOrName: string) => {
      const list = await procs.list();
      const target = list.find((p) => p.id === idOrName || p.name.toLowerCase() === idOrName.toLowerCase());
      if (!target) throw new Error(`Không tìm thấy ứng dụng nền "${idOrName}"`);
      return target;
    };

    this.tools = [
      {
        name: 'get_system_status',
        category: 'system',
        required: true,
        requiredReason: 'Quyền cốt lõi để AI nhận diện VPS, kiểm tra sức khoẻ và phiên bản ZenPanel — không thể tắt.',
        description: 'Tổng quan VPS: hệ điều hành, CPU, RAM, ổ đĩa, mạng, thời gian chạy.',
        inputSchema: obj({}),
        run: async () => {
          const [info, snap] = await Promise.all([adapter.getInfo(), Promise.resolve(metrics.latest())]);
          return {
            os: info,
            cpuPercent: snap?.cpu.usage,
            ram: snap ? { usedGB: +(snap.memory.used / 1073741824).toFixed(2), totalGB: +(snap.memory.total / 1073741824).toFixed(2), usedPercent: +((snap.memory.used / snap.memory.total) * 100).toFixed(1) } : null,
            disks: snap?.disks.map((d) => ({ mount: d.mount, usedPercent: +((d.used / d.total) * 100).toFixed(1), freeGB: +((d.total - d.used) / 1073741824).toFixed(1) })),
            load: snap?.load,
            uptimeSeconds: snap?.uptime,
            zenpanelVersion: deps.version,
          };
        },
      },
      {
        name: 'list_services',
        category: 'system',
        required: true,
        requiredReason: 'Quyền cốt lõi để kiểm tra trạng thái dịch vụ hệ thống — không thể tắt.',
        description: 'Danh sách dịch vụ hệ thống (systemd / Windows Services) kèm trạng thái và RAM. Lọc theo tên hoặc trạng thái.',
        inputSchema: obj({ search: str('Từ khoá trong tên dịch vụ'), state: str('Lọc trạng thái', { enum: ['running', 'stopped', 'failed'] }), limit: { type: 'integer', description: 'Tối đa (mặc định 50)' } }),
        run: async (a) => {
          const q = String(a.search ?? '').toLowerCase();
          const list = (await adapter.listServices())
            .filter((s) => (!q || s.name.toLowerCase().includes(q) || s.displayName.toLowerCase().includes(q)) && (!a.state || s.state === a.state))
            .slice(0, Math.min(200, Number(a.limit) || 50));
          return list.map((s) => ({ name: s.name, display: s.displayName, state: s.state, startup: s.startup, memoryMB: s.memory ? Math.round(s.memory / 1048576) : null }));
        },
      },
      {
        name: 'list_processes',
        category: 'system',
        description: 'Tiến trình đang chạy, sắp xếp theo RAM hoặc CPU.',
        inputSchema: obj({ sortBy: str('Sắp xếp theo', { enum: ['memory', 'cpu'] }), limit: { type: 'integer' } }),
        run: async (a) => {
          const key = a.sortBy === 'cpu' ? 'cpu' : 'memory';
          return (await adapter.listProcesses())
            .sort((x, y) => y[key] - x[key])
            .slice(0, Math.min(50, Number(a.limit) || 15))
            .map((p) => ({ pid: p.pid, name: p.name, cpuPercent: +p.cpu.toFixed(1), memoryMB: Math.round(p.memory / 1048576), user: p.user }));
        },
      },
      {
        name: 'list_procs',
        category: 'procs',
        required: true,
        requiredReason: 'Quyền cốt lõi để liệt kê các ứng dụng chạy nền (bot/worker) — không thể tắt.',
        description: 'Danh sách ứng dụng chạy nền (bots / workers) trong ZenPanel Process Manager kèm PID, uptime, restarts, CPU/RAM.',
        inputSchema: obj({}),
        run: async () =>
          (await procs.list()).map((p) => ({
            id: p.id,
            name: p.name,
            status: p.status,
            pid: p.pid,
            uptimeSec: p.uptimeSec,
            restarts: p.restarts,
            cpuPercent: p.cpu !== null ? +p.cpu.toFixed(1) : null,
            memoryMB: p.memory !== null ? Math.round(p.memory / 1048576) : null,
            cwd: p.cwd,
            command: p.command,
            autostart: p.autostart,
            lastExit: p.lastExit,
          })),
      },
      {
        name: 'read_proc_log',
        category: 'procs',
        description: 'Đọc N dòng log cuối của 1 ứng dụng chạy nền (bot/worker) theo id hoặc tên.',
        inputSchema: obj({ target: str('ID hoặc tên ứng dụng (vd botelegram, quest-bot, anh4-bot)'), lines: { type: 'integer', description: 'Số dòng cuối (mặc định 120)' }, search: str('Lọc theo từ khoá') }, ['target']),
        run: async (a) => {
          const target = await resolveProc(String(a.target));
          const res = await procs.log(target.id, Math.min(1000, Math.max(20, Number(a.lines) || 120)));
          const q = String(a.search ?? '').trim().toLowerCase();
          const lines = q ? res.lines.filter((l) => l.toLowerCase().includes(q)) : res.lines;
          return lines.join('\n');
        },
      },
      {
        name: 'control_proc',
        category: 'procs',
        description: 'Start / stop / restart 1 ứng dụng chạy nền (bot/worker) trong ZenPanel. CẦN token quyền Đầy đủ.',
        write: true,
        inputSchema: obj({ target: str('ID hoặc tên ứng dụng'), action: str('Thao tác', { enum: ['start', 'stop', 'restart'] }) }, ['target', 'action']),
        run: async (a) => {
          const target = await resolveProc(String(a.target));
          const action = String(a.action);
          if (action === 'start') await procs.start(target.id);
          else if (action === 'stop') await procs.stop(target.id);
          else if (action === 'restart') await procs.restart(target.id);
          else throw new Error('action phải là start, stop hoặc restart');
          const after = (await procs.list()).find((p) => p.id === target.id);
          return { id: target.id, name: target.name, action, statusNow: after?.status ?? 'unknown', pid: after?.pid ?? null };
        },
      },
      {
        name: 'list_containers',
        category: 'docker',
        description: 'Danh sách Docker container và trạng thái.',
        inputSchema: obj({}),
        run: async () => (await docker.containers()).map((c) => ({ id: c.id, name: c.name, image: c.image, state: c.state, status: c.status, ports: c.ports })),
      },
      {
        name: 'container_logs',
        category: 'docker',
        description: 'Đọc N dòng log cuối của 1 Docker container.',
        inputSchema: obj({ id: str('ID hoặc tên container'), lines: { type: 'integer', description: 'Số dòng cuối (mặc định 150)' } }, ['id']),
        run: async (a) => docker.logs(String(a.id), Math.min(1000, Math.max(20, Number(a.lines) || 150))),
      },
      {
        name: 'list_websites',
        category: 'system',
        description: 'Các website / domain đang quản lý trong ZenPanel.',
        inputSchema: obj({}),
        run: async () => sites.list().map((s) => ({ domain: s.domain, root: s.root, type: s.type })),
      },
      {
        name: 'firewall_status',
        category: 'system',
        description: 'Luật tường lửa và các cổng đang lắng nghe.',
        inputSchema: obj({}),
        run: async () => {
          const [status, rules, ports] = await Promise.all([adapter.getFirewallStatus(), adapter.listFirewallRules(), adapter.listListeningPorts()]);
          return { status, rules, listening: ports.slice(0, 80) };
        },
      },
      {
        name: 'list_log_sources',
        category: 'system',
        description: 'Các nguồn nhật ký đọc được (journal, Event Log, nginx, website, ZenPanel...). Dùng id với read_log.',
        inputSchema: obj({}),
        run: async () => (await logs.sources()).map((s) => ({ id: s.id, label: s.label, group: s.group })),
      },
      {
        name: 'read_log',
        category: 'system',
        description: 'Đọc N dòng cuối của 1 nguồn nhật ký, có thể lọc theo từ khoá.',
        inputSchema: obj({ id: str('id lấy từ list_log_sources'), lines: { type: 'integer' }, search: str('Chỉ giữ dòng chứa từ này') }, ['id']),
        run: async (a) => {
          const res = await logs.read(String(a.id), Math.min(1000, Number(a.lines) || 150), String(a.search ?? ''));
          return res.content;
        },
      },
      {
        name: 'ai_gateway_status',
        category: 'ai',
        description: 'Xem trạng thái AI Gateway (3-Tier, Combo, RTK, OpenRouter credits, providers & account pool, usage 24h).',
        inputSchema: obj({ includeOpenRouter: { type: 'boolean', description: 'Gọi API OpenRouter lấy số dư credit (mặc định true)' } }),
        run: async (a) => {
          const s = gateway.getSettings();
          const openrouter = a.includeOpenRouter === false ? null : await ai.openRouterStatus().catch(() => null);
          return {
            enabled: s.enabled,
            routing: {
              defaultModel: s.defaultModel,
              tier1Model: s.tier1Model,
              tier2Model: s.tier2Model,
              tier3Model: s.tier3Model,
              fallbacks: s.fallbacks,
              combos: s.combos,
              rtkEnabled: s.rtkEnabled,
              rotationStrategy: s.rotationStrategy,
              injectIdentity: Boolean(s.injectIdentity),
              openrouterSort: s.openrouterSort ?? 'default',
            },
            providers: ai.list().filter((p) => p.configured).map((p) => ({
              id: p.id,
              label: p.label,
              baseUrl: p.baseUrl,
              defaultModel: p.defaultModel,
              activeAccounts: p.activeAccounts,
              totalAccounts: p.totalAccounts,
              lastTestOk: p.lastTest?.ok ?? null,
            })),
            openrouter,
            usage24h: gateway.usage(24),
          };
        },
      },
      {
        name: 'ai_list_models',
        category: 'ai',
        description: 'Liệt kê các model AI khả dụng qua ZenPanel AI Gateway (lọc theo provider, miễn phí :free, hoặc từ khoá).',
        inputSchema: obj({ provider: str('Tên nhà cung cấp (openrouter, openai, anthropic, gemini, groq, 9router...)'), freeOnly: { type: 'boolean', description: 'Chỉ lấy model miễn phí (:free)' }, search: str('Từ khoá tên model'), limit: { type: 'integer', description: 'Tối đa (mặc định 50)' } }),
        run: async (a) => {
          const all = await gateway.allModels();
          const p = String(a.provider ?? '').toLowerCase();
          const q = String(a.search ?? '').toLowerCase();
          const freeOnly = Boolean(a.freeOnly);
          const filtered = all.filter((m) => {
            if (p && m.provider.toLowerCase() !== p) return false;
            if (freeOnly && !(m.isFree || m.id.endsWith(':free') || (m.pricing && m.pricing.prompt === 0 && m.pricing.completion === 0))) return false;
            if (q && !m.id.toLowerCase().includes(q) && !m.name.toLowerCase().includes(q)) return false;
            return true;
          });
          return {
            totalMatched: filtered.length,
            virtualAliases: ['auto', 'tier1', 'tier2', 'tier3', ...gateway.getSettings().combos.map((c) => c.name)],
            models: filtered.slice(0, Math.min(200, Math.max(1, Number(a.limit) || 50))),
          };
        },
      },
      {
        name: 'ai_gateway_logs',
        category: 'ai',
        description: 'Đọc lịch sử request AI Gateway gần nhất (model, tier, RTK saved tokens, costUsd, latency, lỗi).',
        inputSchema: obj({ limit: { type: 'integer', description: 'Tối đa (mặc định 30)' }, onlyErrors: { type: 'boolean', description: 'Chỉ hiện request lỗi' } }),
        run: async (a) => {
          const all = gateway.logs();
          const filtered = a.onlyErrors ? all.filter((l) => l.status < 200 || l.status >= 300) : all;
          return filtered.slice(0, Math.min(200, Math.max(1, Number(a.limit) || 30)));
        },
      },
      {
        name: 'ai_set_routing',
        category: 'ai',
        description: 'Cấu hình định tuyến AI Gateway (bật/tắt, defaultModel, tier1/2/3, fallbacks, rtkEnabled, rotationStrategy). CẦN token quyền Đầy đủ.',
        write: true,
        inputSchema: obj({
          enabled: { type: 'boolean' },
          defaultModel: str('Model mặc định dạng provider/model'),
          tier1Model: str('Tier 1 Primary model'),
          tier2Model: str('Tier 2 Low-cost model'),
          tier3Model: str('Tier 3 Free safety net model'),
          fallbacks: { type: 'array', items: { type: 'string' }, description: 'Danh sách model fallback' },
          rtkEnabled: { type: 'boolean' },
          rotationStrategy: str('Chiến lược xoay key', { enum: ['failover', 'round-robin'] }),
          openrouterSort: str('Ưu tiên OpenRouter', { enum: ['default', 'price', 'latency', 'throughput'] }),
        }),
        run: async (a) => gateway.update(a as never),
      },
      {
        name: 'list_tasks',
        category: 'ops',
        description: 'Danh sách tác vụ định kỳ (Cron / Task Scheduler) trong ZenPanel và kết quả chạy gần nhất.',
        inputSchema: obj({}),
        run: async () => tasks.list().map((t) => ({ id: t.id, name: t.name, enabled: t.enabled, schedule: t.schedule, lastRunAt: t.lastRunAt, lastExitCode: t.lastExitCode })),
      },
      {
        name: 'run_task',
        category: 'ops',
        description: 'Chạy ngay 1 tác vụ định kỳ (Cron / Task Scheduler) theo id hoặc tên. CẦN token quyền Đầy đủ.',
        write: true,
        inputSchema: obj({ target: str('ID hoặc tên tác vụ') }, ['target']),
        run: async (a) => {
          const q = String(a.target);
          const task = tasks.list().find((t) => t.id === q || t.name.toLowerCase() === q.toLowerCase());
          if (!task) throw new Error(`Không tìm thấy tác vụ "${q}"`);
          void tasks.executeTask(task, 'MCP');
          return { id: task.id, name: task.name, started: true };
        },
      },
      {
        name: 'control_service',
        category: 'ops',
        description: 'Khởi động / dừng / khởi động lại 1 dịch vụ hệ thống. CẦN token quyền Đầy đủ.',
        write: true,
        inputSchema: obj({ name: str('Tên dịch vụ (cột name của list_services)'), action: str('Thao tác', { enum: ['start', 'stop', 'restart'] }) }, ['name', 'action']),
        run: async (a) => {
          const name = String(a.name);
          const action = String(a.action) as ServiceAction;
          if (!isServiceName(name)) throw new Error('Tên dịch vụ không hợp lệ');
          if (!['start', 'stop', 'restart'].includes(action)) throw new Error('action phải là start, stop hoặc restart');
          if (/^zenpanel/i.test(name) && action !== 'start') throw new Error('Không dừng / khởi động lại ZenPanel qua MCP để tránh mất kết nối');
          await adapter.controlService(name, action);
          const after = await adapter.getService(name);
          return { name, action, stateNow: after?.state ?? 'unknown' };
        },
      },
      {
        name: 'container_action',
        category: 'docker',
        description: 'Start / stop / restart 1 Docker container. CẦN token quyền Đầy đủ.',
        write: true,
        inputSchema: obj({ id: str('ID hoặc tên container'), action: str('Thao tác', { enum: ['start', 'stop', 'restart'] }) }, ['id', 'action']),
        run: async (a) => {
          if (!['start', 'stop', 'restart'].includes(String(a.action))) throw new Error('action phải là start, stop hoặc restart');
          await docker.containerAction(String(a.id), String(a.action) as 'start' | 'stop' | 'restart');
          return { id: a.id, action: a.action, ok: true };
        },
      },
      {
        name: 'optimize_ram',
        category: 'ops',
        description: 'Thu hồi cache RAM (an toàn). Trả về job; dùng get_system_status để xem kết quả. CẦN token quyền Đầy đủ.',
        write: true,
        inputSchema: obj({}),
        run: async () => {
          const job = clean.optimizeRam({ dropCache: true, trimWorkingSets: true });
          return { jobId: job.id, note: 'Đang chạy nền, gọi get_system_status sau vài giây' };
        },
      },
      {
        name: 'create_backup',
        category: 'ops',
        description: 'Sao lưu 1 website hoặc cấu hình ZenPanel. CẦN token quyền Đầy đủ.',
        write: true,
        inputSchema: obj({ kind: str('Loại', { enum: ['site', 'panel'] }), domain: str('Domain (khi kind=site)') }, ['kind']),
        run: async (a) => {
          const job = backups.create(a.kind === 'site' ? { kind: 'site', ref: String(a.domain ?? '') } : { kind: 'panel' });
          return { jobId: job.id, note: 'Đang sao lưu nền' };
        },
      },
    ];

    this.resources = [
      {
        uri: 'zenpanel://system/status',
        name: 'VPS System Snapshot',
        description: 'Thông tin OS, CPU, RAM, Disk, Uptime hiện tại của VPS',
        mimeType: 'application/json',
        read: () => this.tools.find((t) => t.name === 'get_system_status')!.run({}, { name: 'resource', scope: 'read', ip: '127.0.0.1' }),
      },
      {
        uri: 'zenpanel://procs/list',
        name: 'Background Processes & Bots',
        description: 'Danh sách bots / workers đang quản lý trong ZenPanel Process Manager',
        mimeType: 'application/json',
        read: () => this.tools.find((t) => t.name === 'list_procs')!.run({}, { name: 'resource', scope: 'read', ip: '127.0.0.1' }),
      },
      {
        uri: 'zenpanel://ai/gateway',
        name: 'AI Gateway & OpenRouter Config',
        description: 'Trạng thái 3-Tier routing, combos, providers và usage 24h',
        mimeType: 'application/json',
        read: () => this.tools.find((t) => t.name === 'ai_gateway_status')!.run({ includeOpenRouter: false }, { name: 'resource', scope: 'read', ip: '127.0.0.1' }),
      },
    ];

    this.prompts = [
      {
        name: 'diagnose_vps',
        description: 'Chẩn đoán nhanh tình trạng VPS, dịch vụ lỗi, container và nhật ký gần đây',
        render: () => 'Hãy gọi lần lượt get_system_status, list_services(state="failed"), list_procs và list_containers để kiểm tra sức khoẻ VPS. Nếu có ứng dụng hoặc dịch vụ lỗi, đọc log tương ứng rồi tóm tắt nguyên nhân & hướng xử lý bằng tiếng Việt.',
      },
      {
        name: 'inspect_bots',
        description: 'Kiểm tra trạng thái & log mới nhất của các bot chạy nền trong ZenPanel',
        arguments: [{ name: 'botName', description: 'Tên bot cần kiểm tra (tuỳ chọn)', required: false }],
        render: (args) =>
          args.botName
            ? `Gọi list_procs và read_proc_log(target="${String(args.botName)}", lines=120) để kiểm tra tình trạng chạy, số lần restart và lỗi gần nhất của bot ${String(args.botName)}.`
            : 'Gọi list_procs để xem tất cả bot đang chạy nền, sau đó đọc 60 dòng log cuối của từng bot bằng read_proc_log và báo cáo gọn bằng tiếng Việt.',
      },
      {
        name: 'optimize_ai_gateway',
        description: 'Kiểm tra số dư OpenRouter, cấu hình 3-Tier, RTK và gợi ý model miễn phí dự phòng',
        render: () => 'Gọi ai_gateway_status và ai_list_models(freeOnly=true, limit=30) để kiểm tra credit OpenRouter, tỉ lệ lỗi trong ai_gateway_logs và đề xuất cấu hình Tier 1 / Tier 2 / Tier 3 tối ưu chi phí.',
      },
    ];
    this.loadPolicy();
  }

  private loadPolicy(): void {
    const saved = readJson<McpPolicy>(POLICY_FILE, { disabledTools: [] });
    const requiredSet = new Set(this.tools.filter((t) => t.required).map((t) => t.name));
    this.disabledTools = new Set((saved.disabledTools ?? []).filter((n) => !requiredSet.has(n)));
  }

  private savePolicy(): void {
    writeJson(POLICY_FILE, { disabledTools: Array.from(this.disabledTools) });
  }

  isToolEnabled(name: string): boolean {
    const t = this.tools.find((x) => x.name === name);
    if (!t) return false;
    if (t.required) return true;
    return !this.disabledTools.has(name);
  }

  /** Danh sách metadata công cụ / tài nguyên / prompt cho dashboard */
  catalog() {
    return {
      protocol: PROTOCOL,
      tools: this.tools.map((t) => ({
        name: t.name,
        category: t.category,
        description: t.description,
        write: Boolean(t.write),
        required: Boolean(t.required),
        requiredReason: t.requiredReason ?? null,
        enabled: t.required ? true : !this.disabledTools.has(t.name),
        inputSchema: t.inputSchema,
      })),
      resources: this.resources.map((r) => ({ uri: r.uri, name: r.name, description: r.description, mimeType: r.mimeType })),
      prompts: this.prompts.map((p) => ({ name: p.name, description: p.description, arguments: p.arguments ?? [] })),
    };
  }

  /** Route nội bộ cho UI ZenPanel để xem catalog, bật/tắt quyền, test tool & đọc resource trực tiếp */
  registerPanelRoutes(secured: FastifyInstance): void {
    secured.get('/api/mcp/tools', async () => this.catalog());
    secured.put('/api/mcp/policy', async (req) => {
      const body = (req.body ?? {}) as { tool?: string; enabled?: boolean; disabledTools?: string[] };
      if (typeof body.tool === 'string' && typeof body.enabled === 'boolean') {
        const tool = this.tools.find((t) => t.name === body.tool);
        if (!tool) throw badRequest(`Không tìm thấy công cụ "${body.tool}"`);
        if (tool.required && !body.enabled) {
          throw badRequest(tool.requiredReason ?? `Quyền "${tool.name}" là bắt buộc, không thể tắt.`);
        }
        if (body.enabled) this.disabledTools.delete(tool.name);
        else this.disabledTools.add(tool.name);
        this.savePolicy();
      } else if (Array.isArray(body.disabledTools)) {
        const requiredSet = new Set(this.tools.filter((t) => t.required).map((t) => t.name));
        const validSet = new Set(this.tools.map((t) => t.name));
        this.disabledTools = new Set(body.disabledTools.filter((n) => validSet.has(n) && !requiredSet.has(n)));
        this.savePolicy();
      } else {
        throw badRequest('Thiếu tool/enabled hoặc disabledTools');
      }
      return this.catalog();
    });
    secured.post('/api/mcp/test', async (req) => {
      const body = (req.body ?? {}) as { tool?: string; args?: Json };
      const tool = this.tools.find((t) => t.name === body.tool);
      if (!tool) throw new Error(`Không có công cụ "${body.tool}"`);
      const started = Date.now();
      const data = await tool.run(body.args ?? {}, { name: 'ZenPanel Tester', scope: 'full', ip: clientIp(req) });
      return { ok: true, ms: Date.now() - started, data };
    });
    secured.post('/api/mcp/resource', async (req) => {
      const uri = String(((req.body ?? {}) as { uri?: string }).uri ?? '');
      const res = this.resources.find((r) => r.uri === uri);
      if (!res) throw new Error(`Không tìm thấy resource "${uri}"`);
      const started = Date.now();
      const data = await res.read();
      return { ok: true, ms: Date.now() - started, uri: res.uri, data };
    });
  }

  /** Gắn route POST /mcp (JSON-RPC 2.0). Xác thực bằng API token riêng, không dùng phiên đăng nhập. */
  register(app: FastifyInstance): void {
    const handler = async (req: { headers: Record<string, unknown>; ip: string; body: unknown }, reply: { code: (n: number) => { send: (b?: unknown) => unknown }; header: (k: string, v: string) => unknown }) => {
      const auth = String(req.headers.authorization ?? '');
      const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : String(req.headers['x-api-key'] ?? '');
      const ip = clientIp(req as never);
      const cfCountry = typeof req.headers['cf-ipcountry'] === 'string' ? req.headers['cf-ipcountry'] : null;
      const ua = String(req.headers['user-agent'] ?? '').slice(0, 80);
      const who = verifyApiTokenForMcp(token, ip);
      if ('error' in who) {
        addMcpLog({ token: '(không hợp lệ)', tokenId: null, ip, country: cfCountry, client: ua, method: 'auth', tool: null, args: null, ok: false, error: who.error, ms: 0 });
        reply.header('WWW-Authenticate', 'Bearer realm="zenpanel-mcp"');
        return reply.code(401).send({ jsonrpc: '2.0', id: null, error: { code: -32001, message: who.error } });
      }
      const cacheKey = `${who.id}:${ip}`;
      const knownClient = this.clientInfoCache.get(cacheKey);
      const caller: Caller = {
        tokenId: who.id,
        name: who.name,
        scope: who.scope,
        ip,
        country: cfCountry,
        client: knownClient ? (ua && !ua.toLowerCase().includes(knownClient.toLowerCase()) ? `${knownClient} (${ua})` : knownClient) : ua,
      };
      const body = req.body as Json | Json[];
      // Batch hoặc 1 message
      if (Array.isArray(body)) {
        const results = (await Promise.all(body.map((m) => this.handle(m, caller)))).filter((r) => r !== null);
        return results.length ? reply.code(200).send(results) : reply.code(202).send();
      }
      const result = await this.handle(body, caller);
      return result === null ? reply.code(202).send() : reply.code(200).send(result);
    };
    // Script MCP Auto Setup (công khai, không chứa bí mật — token truyền khi chạy)
    const setup = async (_req: unknown, reply: { header: (k: string, v: string) => unknown; send: (b: string) => unknown }) => {
      reply.header('Content-Type', 'text/javascript; charset=utf-8');
      reply.header('Cache-Control', 'no-store');
      return reply.send(MCP_SETUP_SCRIPT);
    };
    app.get('/zen/mcp/setup.mjs', setup as never);
    app.post('/mcp', handler as never);
    app.post('/zen/mcp', handler as never);
    const notAllowed = async (_req: unknown, reply: { code: (n: number) => { send: (b?: unknown) => unknown } }) => reply.code(405).send({ error: 'MCP endpoint chỉ nhận POST (Streamable HTTP, không dùng SSE)' });
    app.get('/mcp', notAllowed as never);
    app.get('/zen/mcp', notAllowed as never);
    const closed = async (_req: unknown, reply: { code: (n: number) => { send: () => unknown } }) => reply.code(204).send();
    app.delete('/mcp', closed as never);
    app.delete('/zen/mcp', closed as never);
  }

  private async handle(msg: Json, caller: Caller): Promise<Json | null> {
    const t0 = Date.now();
    const res = await this.dispatch(msg, caller);
    const method = String(msg.method ?? '');
    if (method !== 'ping' && !method.startsWith('notifications/')) {
      const params = (msg.params ?? {}) as { name?: string; uri?: string; arguments?: Json };
      const r = res as { error?: { message?: string }; result?: { isError?: boolean; content?: { text?: string }[] } } | null;
      const failed = Boolean(r?.error) || Boolean(r?.result?.isError);
      addMcpLog({
        token: caller.name,
        tokenId: caller.tokenId ?? null,
        ip: caller.ip,
        country: caller.country ?? null,
        client: caller.client ?? '',
        method,
        tool: method === 'tools/call' ? String(params.name ?? '') : method === 'resources/read' ? String(params.uri ?? '') : method === 'prompts/get' ? String(params.name ?? '') : null,
        args: method === 'tools/call' ? JSON.stringify(params.arguments ?? {}).slice(0, 300) : null,
        ok: !failed,
        error: failed ? (r?.error?.message ?? r?.result?.content?.[0]?.text ?? 'Lỗi').slice(0, 300) : null,
        ms: Date.now() - t0,
      });
    }
    return res;
  }

  private async dispatch(msg: Json, caller: Caller): Promise<Json | null> {
    const id = (msg.id ?? null) as string | number | null;
    const method = String(msg.method ?? '');
    const ok = (result: unknown): Json => ({ jsonrpc: '2.0', id, result });
    const fail = (code: number, message: string): Json => ({ jsonrpc: '2.0', id, error: { code, message } });
    // Thông báo (không có id) không cần trả lời
    if (msg.id === undefined && method.startsWith('notifications/')) return null;

    switch (method) {
      case 'initialize': {
        const ci = (msg.params as { clientInfo?: { name?: string; version?: string } } | undefined)?.clientInfo;
        if (ci?.name) {
          const label = ci.version ? `${ci.name} ${ci.version}` : ci.name;
          if (caller.tokenId) this.clientInfoCache.set(`${caller.tokenId}:${caller.ip}`, label.slice(0, 80));
          caller.client = label.slice(0, 80);
        }
        return ok({
          protocolVersion: PROTOCOL,
          capabilities: { tools: { listChanged: true }, resources: { listChanged: false }, prompts: { listChanged: false } },
          serverInfo: { name: 'zenpanel', version: this.deps.version },
          instructions: `ZenPanel ${this.deps.version}: quản trị VPS, bots chạy nền và AI Gateway (9Router/OpenRouter). Token "${caller.name}" có quyền ${caller.scope === 'full' ? 'ĐẦY ĐỦ (có thể thay đổi hệ thống)' : 'CHỈ ĐỌC'}.`,
        });
      }
      case 'ping':
        return ok({});
      case 'tools/list':
        return ok({
          tools: this.tools
            .filter((t) => this.isToolEnabled(t.name) && (caller.scope === 'full' || !t.write))
            .map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })),
        });
      case 'tools/call': {
        const params = (msg.params ?? {}) as { name?: string; arguments?: Json };
        const tool = this.tools.find((t) => t.name === params.name);
        if (!tool) return fail(-32602, `Không có công cụ "${params.name}"`);
        if (!this.isToolEnabled(tool.name)) {
          return ok({ isError: true, content: [{ type: 'text', text: `Công cụ "${tool.name}" đang bị tắt quyền trong ZenPanel → Kết nối API & MCP.` }] });
        }
        if (tool.write && caller.scope !== 'full') {
          return ok({ isError: true, content: [{ type: 'text', text: `Token "${caller.name}" chỉ có quyền đọc. Tạo token quyền "Đầy đủ" trong ZenPanel → Kết nối API & MCP để dùng ${tool.name}.` }] });
        }
        try {
          const data = await tool.run(params.arguments ?? {}, caller);
          if (tool.write) {
            this.deps.audit.record({ user: `mcp:${caller.name}`, ip: caller.ip, method: 'MCP', path: `/mcp/${tool.name}`, status: 200, action: `MCP: ${tool.name} ${JSON.stringify(params.arguments ?? {}).slice(0, 120)}`, ms: 0 });
          }
          const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
          return ok({ content: [{ type: 'text', text: text.length > 60_000 ? `${text.slice(0, 60_000)}\n...[cắt bớt]` : text }] });
        } catch (err) {
          if (tool.write) {
            this.deps.audit.record({ user: `mcp:${caller.name}`, ip: caller.ip, method: 'MCP', path: `/mcp/${tool.name}`, status: 500, action: `MCP: ${tool.name} thất bại`, ms: 0 });
          }
          return ok({ isError: true, content: [{ type: 'text', text: `Lỗi: ${(err as Error).message}` }] });
        }
      }
      case 'resources/list':
        return ok({ resources: this.resources.map(({ uri, name, description, mimeType }) => ({ uri, name, description, mimeType })) });
      case 'resources/read': {
        const uri = String(((msg.params ?? {}) as { uri?: string }).uri ?? '');
        const res = this.resources.find((r) => r.uri === uri);
        if (!res) return fail(-32602, `Không tìm thấy resource "${uri}"`);
        const data = await res.read();
        return ok({ contents: [{ uri: res.uri, mimeType: res.mimeType, text: JSON.stringify(data, null, 2) }] });
      }
      case 'prompts/list':
        return ok({ prompts: this.prompts.map(({ name, description, arguments: args }) => ({ name, description, arguments: args ?? [] })) });
      case 'prompts/get': {
        const params = (msg.params ?? {}) as { name?: string; arguments?: Json };
        const p = this.prompts.find((x) => x.name === params.name);
        if (!p) return fail(-32602, `Không tìm thấy prompt "${params.name}"`);
        return ok({ description: p.description, messages: [{ role: 'user', content: { type: 'text', text: p.render(params.arguments ?? {}) } }] });
      }
      default:
        return fail(-32601, `Phương thức không hỗ trợ: ${method}`);
    }
  }
}
