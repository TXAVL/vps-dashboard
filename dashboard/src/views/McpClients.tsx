// ZenPanel - Hướng dẫn + prompt kết nối MCP cho các AI agent / IDE phổ biến, và nhật ký các lần AI gọi MCP
import { useState } from 'react';
import { Link } from 'react-router';
import { Ban, Lock, Play, ScrollText, ShieldOff, Sparkles, Terminal, Trash2, Wrench } from 'lucide-react';
import { useFeedback } from '../components/feedback';
import { Badge, Button, Card, CopyButton, EmptyState, ErrorBox, SearchInput, Select, Spinner, cn, td, th, tr } from '../components/ui';
import { del, post, put } from '../lib/api';
import { formatDate, formatRelative } from '../lib/format';
import { useApi } from '../lib/hooks';

interface Client {
  id: string;
  name: string;
  /** nơi dán cấu hình */
  where: string;
  lang: 'bash' | 'json' | 'toml' | 'text';
  config: (url: string, token: string) => string;
  note?: string;
}

const json = (v: unknown) => JSON.stringify(v, null, 2);
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export const CLIENTS: Client[] = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    where: 'Chạy trong terminal (thêm cho mọi dự án: --scope user)',
    lang: 'bash',
    config: (url, t) => `claude mcp add --transport http --scope user zenpanel ${url} \\\n  --header "Authorization: Bearer ${t}"\n\n# Kiểm tra\nclaude mcp list`,
  },
  {
    id: 'claude-cli',
    name: 'Claude CLI (file .mcp.json)',
    where: '.mcp.json ở thư mục dự án (hoặc ~/.claude.json)',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { type: 'http', url, headers: bearer(t) } } }),
  },
  {
    id: 'claude-desktop',
    name: 'Claude Desktop',
    where: 'claude_desktop_config.json (Settings → Developer → Edit Config). Dùng cầu nối mcp-remote',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { command: 'npx', args: ['-y', 'mcp-remote', url, '--header', `Authorization:Bearer ${t}`] } } }),
  },
  {
    id: 'codex',
    name: 'OpenAI Codex (CLI / IDE)',
    where: '~/.codex/config.toml (hoặc .codex/config.toml trong dự án tin cậy)',
    lang: 'toml',
    config: (url, t) => `# Cách 1 (khuyên dùng): token đọc từ biến môi trường
# export ZENPANEL_TOKEN=${t}
[mcp_servers.zenpanel]
url = "${url}"
bearer_token_env_var = "ZENPANEL_TOKEN"

# Cách 2: ghi thẳng header vào file
# [mcp_servers.zenpanel]
# url = "${url}"
# http_headers = { Authorization = "Bearer ${t}" }

# Kiểm tra: codex mcp list`,
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT (Connector)',
    where: 'Settings → Connectors → Advanced → Developer mode → Create',
    lang: 'text',
    config: (url) => `MCP server URL: ${url}
Xác thực: ChatGPT chỉ hỗ trợ OAuth hoặc No Authentication, không gửi được header "Authorization: Bearer".
ZenPanel MCP dùng API token (Bearer) nên ChatGPT chưa kết nối trực tiếp được.
Dùng Codex (cùng tài khoản OpenAI) hoặc các client khác trong danh sách để thay thế.`,
  },
  {
    id: 'antigravity-ide',
    name: 'Antigravity IDE',
    where: '~/.gemini/config/mcp_config.json (Agent panel → … → Manage MCP Servers → View raw config)',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { serverUrl: url, headers: bearer(t) } } }),
  },
  {
    id: 'antigravity-cli',
    name: 'Antigravity CLI',
    where: '~/.gemini/config/mcp_config.json (dùng chung với IDE). Kiểm tra: chạy agy rồi gõ /mcp',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { serverUrl: url, headers: bearer(t) } } }),
  },
  {
    id: 'zed',
    name: 'Zed',
    where: 'settings.json (Cmd/Ctrl + , → Open Settings)',
    lang: 'json',
    config: (url, t) => json({ context_servers: { zenpanel: { url, headers: bearer(t) } } }),
  },
  {
    id: 'cursor',
    name: 'Cursor',
    where: '~/.cursor/mcp.json (toàn cục) hoặc .cursor/mcp.json (dự án)',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { url, headers: bearer(t) } } }),
  },
  {
    id: 'vscode',
    name: 'VS Code (GitHub Copilot)',
    where: '.vscode/mcp.json hoặc lệnh "MCP: Add Server"',
    lang: 'json',
    config: (url, t) => json({ servers: { zenpanel: { type: 'http', url, headers: bearer(t) } } }),
  },
  {
    id: 'windsurf',
    name: 'Windsurf',
    where: '~/.codeium/windsurf/mcp_config.json',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { serverUrl: url, headers: bearer(t) } } }),
  },
  {
    id: 'gemini-cli',
    name: 'Gemini CLI',
    where: '~/.gemini/settings.json',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { httpUrl: url, headers: bearer(t) } } }),
  },
  {
    id: 'cline',
    name: 'Cline / Roo Code',
    where: 'MCP Servers → Configure → cline_mcp_settings.json',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { type: 'streamableHttp', url, headers: bearer(t), disabled: false } } }),
  },
  {
    id: 'antigravity-2',
    name: 'Antigravity 2.0',
    where: '~/.gemini/antigravity/mcp_config.json (Agent Manager → MCP Servers → Manage → View raw config)',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { serverUrl: url, headers: bearer(t) } } }),
    note: 'Antigravity 2.0 dùng chung file MCP giữa IDE, Agent Manager và CLI (agy). Lệnh Auto Setup phía trên ghi cả 2 vị trí ~/.gemini/antigravity và ~/.gemini/config.',
  },
  {
    id: 'copilot-cli',
    name: 'GitHub Copilot CLI',
    where: '~/.copilot/mcp-config.json (hoặc gõ /mcp add trong copilot)',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { type: 'http', url, headers: bearer(t), tools: ['*'] } } }),
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    where: '~/.config/opencode/opencode.json (hoặc opencode.json trong dự án)',
    lang: 'json',
    config: (url, t) => json({ $schema: 'https://opencode.ai/config.json', mcp: { zenpanel: { type: 'remote', url, headers: bearer(t), enabled: true } } }),
  },
  {
    id: 'qwen-code',
    name: 'Qwen Code',
    where: '~/.qwen/settings.json',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { httpUrl: url, headers: bearer(t) } } }),
  },
  {
    id: 'kiro',
    name: 'Kiro',
    where: '~/.kiro/settings/mcp.json (hoặc .kiro/settings/mcp.json trong dự án)',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { url, headers: bearer(t) } } }),
  },
  {
    id: 'kilo-code',
    name: 'Kilo Code',
    where: 'Kilo Code → MCP Servers → Edit Global MCP (mcp_settings.json)',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { type: 'streamable-http', url, headers: bearer(t), disabled: false } } }),
  },
  {
    id: 'trae',
    name: 'Trae IDE',
    where: 'AI Chat → Settings → MCP → Add → Configure Manually',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { url, headers: bearer(t) } } }),
  },
  {
    id: 'jetbrains',
    name: 'JetBrains AI Assistant / Junie',
    where: 'Settings → Tools → AI Assistant → Model Context Protocol (MCP) → Add → As JSON',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { command: 'npx', args: ['-y', 'mcp-remote', url, '--header', `Authorization:Bearer ${t}`] } } }),
  },
  {
    id: 'lmstudio',
    name: 'LM Studio',
    where: '~/.lmstudio/mcp.json (Program → Install → Edit mcp.json)',
    lang: 'json',
    config: (url, t) => json({ mcpServers: { zenpanel: { url, headers: bearer(t) } } }),
  },
  {
    id: 'amp',
    name: 'Amp (Sourcegraph)',
    where: 'settings.json của VS Code hoặc ~/.config/amp/settings.json',
    lang: 'json',
    config: (url, t) => json({ 'amp.mcpServers': { zenpanel: { url, headers: bearer(t) } } }),
  },
  {
    id: 'goose',
    name: 'Goose',
    where: 'goose configure → Add Extension → Remote Extension (Streamable HTTP)',
    lang: 'text',
    config: (url, t) => `Tên: zenpanel
Endpoint: ${url}
Header: Authorization = Bearer ${t}
Timeout: 300`,
  },
  {
    id: 'n8n',
    name: 'n8n / Dify / công cụ khác',
    where: 'Node "MCP Client" → HTTP Streamable',
    lang: 'text',
    config: (url, t) => `Endpoint: ${url}\nTransport: HTTP Streamable (POST, không dùng SSE)\nHeader: Authorization: Bearer ${t}`,
  },
];

/** Prompt dán cho AI agent để nó tự cấu hình + biết cách dùng ZenPanel an toàn */
export function agentPrompt(client: Client, url: string, token: string): string {
  return `Hãy kết nối MCP server "ZenPanel" (quản trị VPS) vào ${client.name} của tôi.

Thông tin:
- URL (HTTP Streamable, JSON-RPC qua POST, KHÔNG dùng SSE): ${url}
- Xác thực: header "Authorization: Bearer ${token}"
- Tên server: zenpanel

Việc cần làm:
1. Thêm cấu hình MCP vào đúng nơi ${client.name} lưu (${client.where}). Nếu đã có mục "zenpanel" thì cập nhật chứ đừng tạo trùng. Giữ nguyên các server MCP khác.
2. Cấu hình mẫu tham khảo:
${client.config(url, token)}
3. Khởi động lại / tải lại MCP rồi gọi công cụ get_system_status để kiểm tra kết nối, và báo kết quả cho tôi.

Quy tắc khi dùng ZenPanel MCP:
- Ưu tiên công cụ chỉ đọc (get_system_status, list_services, list_processes, list_procs, read_proc_log, list_containers, container_logs, list_websites, firewall_status, list_log_sources, read_log, list_tasks, ai_gateway_status, ai_list_models, ai_gateway_logs) để chẩn đoán trước.
- Công cụ thay đổi (control_service, control_proc, container_action, optimize_ram, create_backup, run_task, ai_set_routing) chỉ gọi khi tôi yêu cầu rõ; luôn nói rõ sẽ làm gì trước khi gọi.
- Không dừng hay khởi động lại dịch vụ ZenPanel. Không in token ra màn hình hoặc commit token vào git.
- Trả lời bằng tiếng Việt.`;
}

const LANG_LABEL = { bash: 'Terminal', json: 'JSON', toml: 'TOML', text: 'Thông tin nhập' } as const;

function Code({ label, code }: { label: string; code: string }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-400">
        {label}
        <CopyButton value={code} />
      </div>
      <pre className="mono max-h-72 overflow-auto whitespace-pre rounded-xl bg-black/40 p-3 text-[11px] leading-relaxed text-emerald-200">{code}</pre>
    </div>
  );
}

export function McpClients({ origin, token }: { origin: string; token: string }) {
  const [active, setActive] = useState(CLIENTS[0].id);
  const client = CLIENTS.find((c) => c.id === active) ?? CLIENTS[0];
  const url = `${origin}/mcp`;
  return (
    <Card title="Kết nối cho từng AI / IDE" icon={Terminal}>
      <div className="space-y-4">
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-3">
          <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-emerald-200">
            <Wrench className="size-4" /> Auto Setup 1 lệnh (Claude Code/Desktop, Cursor, Windsurf, Gemini CLI, Antigravity IDE/2.0/CLI, Qwen Code, Kiro, LM Studio, Copilot CLI, OpenCode)
          </div>
          <p className="mb-2 text-xs text-slate-400">Chạy trên máy bạn (cần Node.js ≥ 18). Script tự phát hiện client đã cài, gộp vào file config hiện có và tạo bản sao <code>.zenpanel.bak</code>.</p>
          <div className="grid gap-2 lg:grid-cols-2">
            <Code label="Windows (PowerShell)" code={`irm ${origin}/zen/mcp/setup.mjs -OutFile $env:TEMP\zp-mcp.mjs; node $env:TEMP\zp-mcp.mjs ${url} ${token}`} />
            <Code label="macOS / Linux" code={`curl -fsSL ${origin}/zen/mcp/setup.mjs -o /tmp/zp-mcp.mjs && node /tmp/zp-mcp.mjs ${url} ${token}`} />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CLIENTS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActive(c.id)}
              className={cn('rounded-lg px-3 py-1.5 text-xs font-semibold transition', active === c.id ? 'bg-zen-blue text-white shadow' : 'bg-ink-950/60 text-slate-400 hover:bg-slate-800 hover:text-white')}
            >
              {c.name}
            </button>
          ))}
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <Badge tone="blue">{LANG_LABEL[client.lang]}</Badge>
            <span>Dán vào: <b className="text-slate-200">{client.where}</b></span>
          </div>
          <Code label="Cấu hình" code={client.config(url, token)} />
          {client.note && <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">{client.note}</div>}
          <div>
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Sparkles className="size-3.5 text-amber-300" /> Prompt để AI tự cấu hình giúp bạn
            </div>
            <Code label="Dán nguyên văn cho AI agent" code={agentPrompt(client, url, token)} />
          </div>
        </div>
      </div>
    </Card>
  );
}

interface McpCatalog {
  protocol: string;
  tools: { name: string; category: string; description: string; write: boolean; required?: boolean; requiredReason?: string | null; enabled?: boolean; inputSchema: Record<string, unknown> }[];
  resources: { uri: string; name: string; description: string; mimeType: string }[];
  prompts: { name: string; description: string; arguments: { name: string; description: string; required?: boolean }[] }[];
}

const CAT_LABEL: Record<string, string> = { system: 'Hệ thống', procs: 'Bot / Ứng dụng nền', docker: 'Docker', ai: 'AI Gateway', ops: 'Vận hành' };

export function McpInspector() {
  const catalog = useApi<McpCatalog>('/api/mcp/tools');
  const [studioTab, setStudioTab] = useState<'tools' | 'resources' | 'prompts'>('tools');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [selected, setSelected] = useState('list_procs');
  const [argsText, setArgsText] = useState('{}');
  const [running, setRunning] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; ms: number; data: unknown } | null>(null);
  const [resPreview, setResPreview] = useState<{ uri: string; ms: number; data: unknown } | null>(null);
  const { toast } = useFeedback();

  const allTools = catalog.data?.tools ?? [];
  const enabledCount = allTools.filter((t) => t.enabled !== false).length;
  const tools = allTools.filter((t) => catFilter === 'all' || t.category === catFilter);
  const currentTool = tools.find((t) => t.name === selected) ?? tools[0];

  const toggleTool = async (name: string, nextEnabled: boolean) => {
    setToggling(name);
    try {
      await put('/api/mcp/policy', { tool: name, enabled: nextEnabled });
      toast(nextEnabled ? `Đã bật quyền ${name}` : `Đã tắt quyền ${name}`, 'success');
      await catalog.reload();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setToggling(null);
    }
  };

  const applyBulkPolicy = async (disabledTools: string[], msg: string) => {
    setToggling('__bulk__');
    try {
      await put('/api/mcp/policy', { disabledTools });
      toast(msg, 'success');
      await catalog.reload();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setToggling(null);
    }
  };

  const runTest = async () => {
    if (!currentTool) return;
    let parsed: Record<string, unknown> = {};
    try {
      parsed = argsText.trim() ? (JSON.parse(argsText) as Record<string, unknown>) : {};
    } catch {
      toast('Tham số JSON không hợp lệ', 'error');
      return;
    }
    setRunning(true);
    try {
      const res = await post<{ ok: boolean; ms: number; data: unknown }>('/api/mcp/test', { tool: currentTool.name, args: parsed });
      setResult(res);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setRunning(false);
    }
  };

  const readResource = async (uri: string) => {
    setRunning(true);
    try {
      const res = await post<{ ok: boolean; ms: number; uri: string; data: unknown }>('/api/mcp/resource', { uri });
      setResPreview({ uri: res.uri, ms: res.ms, data: res.data });
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card
      title={`MCP Studio · Protocol ${catalog.data?.protocol ?? '2025-03-26'}`}
      icon={Wrench}
      actions={
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-slate-900 p-0.5 border border-slate-800 text-xs">
            {[
              { id: 'tools', label: `Tools (${catalog.data?.tools.length ?? 0})` },
              { id: 'resources', label: `Resources (${catalog.data?.resources.length ?? 0})` },
              { id: 'prompts', label: `Prompts (${catalog.data?.prompts.length ?? 0})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStudioTab(t.id as typeof studioTab)}
                className={cn('rounded-md px-2.5 py-1 font-semibold transition', studioTab === t.id ? 'bg-zen-blue text-white' : 'text-slate-400 hover:text-white')}
              >
                {t.label}
              </button>
            ))}
          </div>
          <Link to="/ai" className="text-xs font-semibold text-zen-blue hover:underline">
            AI Gateway →
          </Link>
        </div>
      }
    >
      {catalog.error ? (
        <ErrorBox message={catalog.error} onRetry={catalog.reload} />
      ) : !catalog.data ? (
        <Spinner />
      ) : studioTab === 'tools' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {['all', 'system', 'procs', 'docker', 'ai', 'ops'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 text-xs font-semibold transition',
                    catFilter === cat ? 'border-zen-blue bg-zen-blue/15 text-white' : 'border-slate-800 text-slate-400 hover:text-white',
                  )}
                >
                  {cat === 'all' ? `Tất cả (${enabledCount}/${allTools.length} bật)` : CAT_LABEL[cat] ?? cat}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="xs"
                variant="ghost"
                disabled={toggling !== null}
                onClick={() => void applyBulkPolicy([], 'Đã bật lại toàn bộ công cụ MCP')}
              >
                Bật tất cả
              </Button>
              <Button
                size="xs"
                variant="soft"
                icon={ShieldOff}
                disabled={toggling !== null}
                data-tip="Tắt toàn bộ công cụ có quyền thay đổi hệ thống (chỉ giữ lại các công cụ đọc)"
                onClick={() =>
                  void applyBulkPolicy(
                    allTools.filter((t) => t.write && !t.required).map((t) => t.name),
                    'Đã tắt toàn bộ quyền thay đổi (chế độ chỉ đọc)',
                  )
                }
              >
                Tắt quyền ghi
              </Button>
            </div>
          </div>
          <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
            <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
              {tools.map((t) => {
                const isEnabled = t.required ? true : t.enabled !== false;
                return (
                  <div
                    key={t.name}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelected(t.name);
                      setArgsText('{}');
                      setResult(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelected(t.name);
                        setArgsText('{}');
                        setResult(null);
                      }
                    }}
                    className={cn(
                      'w-full cursor-pointer rounded-xl border p-2.5 text-left transition',
                      currentTool?.name === t.name
                        ? 'border-zen-blue bg-zen-blue/10'
                        : 'border-slate-800 bg-ink-950/50 hover:border-slate-700',
                      !isEnabled && 'opacity-55',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mono text-xs font-bold text-white">{t.name}</span>
                        <Badge tone="slate">{CAT_LABEL[t.category] ?? t.category}</Badge>
                        <Badge tone={t.write ? 'amber' : 'green'}>{t.write ? 'Thay đổi' : 'Chỉ đọc'}</Badge>
                        {t.required && (
                          <span data-tip={t.requiredReason || 'Quyền cốt lõi bắt buộc của hệ thống MCP — không thể tắt.'}>
                            <Badge tone="blue">
                              <Lock className="mr-0.5 inline size-2.5" />
                              Bắt buộc
                            </Badge>
                          </span>
                        )}
                        {!isEnabled && <Badge tone="red">Đã tắt</Badge>}
                      </div>
                      <div
                        className="shrink-0"
                        onClick={(e) => e.stopPropagation()}
                        data-tip={
                          t.required
                            ? t.requiredReason || 'Quyền bắt buộc của hệ thống MCP — không thể tắt.'
                            : isEnabled
                              ? `Nhấn để tắt quyền gọi ${t.name}`
                              : `Nhấn để bật lại quyền gọi ${t.name}`
                        }
                      >
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isEnabled}
                          disabled={Boolean(t.required) || toggling === t.name}
                          onClick={() => void toggleTool(t.name, !isEnabled)}
                          className={cn(
                            'relative inline-flex h-5 w-9 items-center rounded-full border transition',
                            t.required
                              ? 'cursor-not-allowed border-sky-500/40 bg-sky-500/30'
                              : isEnabled
                                ? 'border-emerald-500/50 bg-emerald-500/80'
                                : 'border-slate-700 bg-slate-800',
                          )}
                        >
                          <span
                            className={cn(
                              'inline-block size-3.5 rounded-full bg-white shadow transition-transform',
                              isEnabled ? 'translate-x-4' : 'translate-x-0.5',
                            )}
                          />
                        </button>
                      </div>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{t.description}</p>
                  </div>
                );
              })}
            </div>
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-ink-950/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="mono text-sm font-bold text-white">{currentTool?.name}</div>
                  <div className="text-xs text-slate-400">{currentTool?.description}</div>
                </div>
                <Button size="sm" variant="primary" icon={Play} loading={running} onClick={() => void runTest()}>
                  Chạy thử
                </Button>
              </div>
              <div>
                <div className="mb-1 text-xs font-semibold text-slate-400">Arguments (JSON)</div>
                <textarea
                  className="input mono h-20 text-xs"
                  value={argsText}
                  onChange={(e) => setArgsText(e.target.value)}
                  placeholder="{}"
                />
              </div>
              {result && (
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
                    <span>Kết quả ({result.ms} ms)</span>
                    <CopyButton value={typeof result.data === 'string' ? result.data : JSON.stringify(result.data, null, 2)} />
                  </div>
                  <pre className="mono max-h-56 overflow-auto whitespace-pre-wrap rounded-xl bg-black/50 p-3 text-[11px] text-emerald-200">
                    {typeof result.data === 'string' ? result.data : JSON.stringify(result.data, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : studioTab === 'resources' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            {catalog.data.resources.map((r) => (
              <div key={r.uri} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-ink-950/50 p-3">
                <div className="min-w-0">
                  <div className="mono text-xs font-bold text-emerald-300">{r.uri}</div>
                  <div className="text-xs font-semibold text-white">{r.name}</div>
                  <div className="text-xs text-slate-400">{r.description}</div>
                </div>
                <Button size="xs" variant="soft" icon={Play} loading={running} onClick={() => void readResource(r.uri)}>
                  Đọc thử
                </Button>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-slate-800 bg-black/40 p-3">
            {resPreview ? (
              <>
                <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                  <span className="mono text-emerald-300">{resPreview.uri} ({resPreview.ms} ms)</span>
                  <CopyButton value={JSON.stringify(resPreview.data, null, 2)} />
                </div>
                <pre className="mono max-h-64 overflow-auto whitespace-pre-wrap text-[11px] text-slate-200">
                  {JSON.stringify(resPreview.data, null, 2)}
                </pre>
              </>
            ) : (
              <div className="flex h-full min-h-[160px] items-center justify-center text-xs text-slate-500">
                Chọn 1 Resource bên trái để xem dữ liệu JSON trực tiếp.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {catalog.data.prompts.map((p) => (
            <div key={p.name} className="flex flex-col justify-between gap-2 rounded-xl border border-slate-800 bg-ink-950/50 p-3.5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="mono text-xs font-bold text-purple-300">{p.name}</span>
                  <CopyButton value={`/${p.name}`} />
                </div>
                <p className="mt-1 text-xs text-slate-300">{p.description}</p>
              </div>
              <div className="text-[11px] text-slate-500">
                {p.arguments.length ? `Tham số: ${p.arguments.map((a) => a.name).join(', ')}` : 'Không cần tham số'}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

interface McpLog { id: string; at: string; token: string; tokenId?: string | null; ip: string; country?: string | null; client: string; method: string; tool: string | null; args: string | null; ok: boolean; error: string | null; ms: number }

export function McpLogs() {
  const logs = useApi<McpLog[]>('/api/mcp/logs?limit=300', 5000);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'all' | 'ok' | 'fail'>('all');
  const { run, confirm } = useFeedback();
  const list = (logs.data ?? []).filter((l) => (status === 'all' || (status === 'ok') === l.ok) && (!q || `${l.token} ${l.tool ?? ''} ${l.method} ${l.ip} ${l.client} ${l.args ?? ''} ${l.error ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <Card
      title="Nhật ký gọi MCP"
      icon={ScrollText}
      bodyClassName="p-0"
      actions={
        <Button
          size="xs"
          variant="ghost"
          icon={Trash2}
          disabled={!logs.data?.length}
          onClick={async () => {
            if (!(await confirm({ title: 'Xoá nhật ký MCP', message: 'Xoá toàn bộ lịch sử các lần AI gọi MCP?', danger: true, confirmLabel: 'Xoá' }))) return;
            await run(() => del('/api/mcp/logs'), 'Đã xoá nhật ký');
            await logs.reload();
          }}
        >
          Xoá log
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/80 p-3">
        <SearchInput value={q} onChange={setQ} placeholder="Lọc theo token, công cụ, IP, client..." className="w-72 max-w-full" />
        <Select className="h-9 w-40 py-0 text-xs" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">Mọi kết quả</option>
          <option value="ok">Thành công</option>
          <option value="fail">Thất bại</option>
        </Select>
        <span className="ml-auto text-xs text-slate-500">Tự làm mới mỗi 5 giây · giữ 500 lần gần nhất</span>
      </div>
      {logs.error ? (
        <div className="p-4"><ErrorBox message={logs.error} onRetry={logs.reload} /></div>
      ) : !logs.data ? (
        <Spinner />
      ) : list.length === 0 ? (
        <EmptyState icon={ScrollText} title="Chưa có lần gọi MCP nào" description="Khi AI (Antigravity, Claude, Cursor, Codex...) kết nối và gọi công cụ, từng lần gọi sẽ hiện ở đây." />
      ) : (
        <div className="max-h-[480px] overflow-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead><tr><th className={th}>Thời gian</th><th className={th}>Token / Client / IP</th><th className={th}>Yêu cầu</th><th className={th}>Kết quả</th><th className={cn(th, 'text-right')}>ms</th><th className={cn(th, 'text-right')}>Thu hồi</th></tr></thead>
            <tbody>
              {list.map((l) => {
                const isIpv6 = l.ip.includes(':');
                return (
                  <tr key={l.id} className={tr}>
                    <td className={cn(td, 'whitespace-nowrap text-xs text-slate-400')} data-tip={formatDate(l.at)}>{formatRelative(l.at)}</td>
                    <td className={td}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-100">{l.token}</span>
                        {l.client && (
                          <Badge tone="blue" className="max-w-[180px] truncate" >
                            <span data-tip={`Client gọi MCP: ${l.client}`}>{l.client}</span>
                          </Badge>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span className="mono">{l.ip}</span>
                        {isIpv6 && (
                          <span
                            className="rounded border border-slate-700 bg-slate-900 px-1 py-0 text-[10px] text-slate-400"
                            data-tip="Client đang kết nối bằng IPv6 (Cloudflare Tunnel và mạng ISP hỗ trợ dual-stack sẽ ưu tiên IPv6 — đây là địa chỉ IP thật của máy gọi)."
                          >
                            IPv6
                          </span>
                        )}
                        {l.country && <span className="text-[10px] text-slate-500">· {l.country}</span>}
                      </div>
                    </td>
                    <td className={td}>
                      <div className="mono text-xs text-slate-200">{l.tool ?? l.method}</div>
                      {l.tool && l.args && l.args !== '{}' && <div className="mono max-w-[300px] truncate text-[11px] text-slate-500" data-tip={l.args}>{l.args}</div>}
                    </td>
                    <td className={td}>
                      <Badge tone={l.ok ? 'green' : 'red'}>{l.ok ? 'OK' : 'Lỗi'}</Badge>
                      {l.error && <div className="mt-0.5 max-w-[260px] truncate text-[11px] text-rose-300" data-tip={l.error}>{l.error}</div>}
                    </td>
                    <td className={cn(td, 'mono text-right text-xs text-slate-400')}>{l.ms}</td>
                    <td className={cn(td, 'text-right')}>
                      {l.tokenId ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20"
                          data-tip={`Thu hồi ngay API token "${l.token}" — mọi client dùng token này sẽ bị chặn lập tức`}
                          onClick={async () => {
                            if (!(await confirm({ title: `Thu hồi quyền "${l.token}"`, message: 'Token này sẽ bị xoá vĩnh viễn và mọi AI client đang kết nối bằng token này sẽ bị ngắt quyền ngay lập tức.', danger: true, confirmLabel: 'Thu hồi ngay' }))) return;
                            await run(() => del(`/api/tokens/${l.tokenId}`), `Đã thu hồi token "${l.token}"`);
                            await logs.reload();
                          }}
                        >
                          <Ban className="size-3" /> Thu hồi
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-600">—</span>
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
  );
}
