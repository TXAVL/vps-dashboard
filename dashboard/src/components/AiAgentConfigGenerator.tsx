// ZenPanel - Trình tạo cấu hình đa nền tảng cho mọi AI Agent (Claude Code, Antigravity, Codex, Cursor, Cline...)
import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CodeXml,
  Cpu,
  Globe,
  KeyRound,
  Layers,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { Badge, Card, CopyButton, Select, cn } from './ui';

export type AgentId =
  | 'claude-code'
  | 'claude-desktop'
  | 'antigravity'
  | 'codex'
  | 'cursor'
  | 'cline'
  | 'roo-code'
  | 'continue'
  | 'aider'
  | 'openwebui'
  | 'dify'
  | 'n8n'
  | 'python-sdk'
  | 'curl';

export type OsId = 'windows' | 'macos' | 'linux';
export type ShellId = 'powershell' | 'cmd' | 'gitbash' | 'bash' | 'zsh' | 'wsl' | 'docker';

interface AgentMeta {
  id: AgentId;
  name: string;
  category: 'CLI' | 'IDE' | 'Desktop' | 'Web/App' | 'SDK';
  badge: string;
  protocol: 'Anthropic' | 'OpenAI' | 'MCP' | 'Mixed';
  desc: string;
  supportsDesktop?: boolean;
}

const AGENTS: AgentMeta[] = [
  { id: 'claude-code', name: 'Claude Code CLI', category: 'CLI', badge: 'Anthropic', protocol: 'Anthropic', desc: 'Autonomous coding agent qua terminal từ Anthropic.' },
  { id: 'claude-desktop', name: 'Claude Desktop', category: 'Desktop', badge: 'MCP Client', protocol: 'MCP', desc: 'Ứng dụng Claude Desktop UI (hỗ trợ công cụ quản trị VPS qua ZenPanel MCP Server).' },
  { id: 'antigravity', name: 'Antigravity CLI', category: 'CLI', badge: 'Universal Agent', protocol: 'Mixed', desc: 'Coding agent thông minh hỗ trợ kết nối cả chuẩn Anthropic và OpenAI API.' },
  { id: 'codex', name: 'OpenAI Codex CLI', category: 'CLI', badge: 'OpenAI', protocol: 'OpenAI', desc: 'Công cụ CLI & Pair programming chuẩn OpenAI API.' },
  { id: 'cursor', name: 'Cursor IDE', category: 'IDE', badge: 'OpenAI Comp.', protocol: 'OpenAI', desc: 'AI Code Editor phổ biến nhất thế giới, hỗ trợ override OpenAI Base URL.' },
  { id: 'cline', name: 'Cline (VS Code)', category: 'IDE', badge: 'Extension', protocol: 'Mixed', desc: 'Autonomous coding agent chạy trực tiếp trong Visual Studio Code.' },
  { id: 'roo-code', name: 'Roo Code (VS Code)', category: 'IDE', badge: 'Extension', protocol: 'Mixed', desc: 'Bản nâng cao hỗ trợ đa chế độ Coding/Architect/Ask trong VS Code.' },
  { id: 'continue', name: 'Continue', category: 'IDE', badge: 'VS Code & JetBrains', protocol: 'OpenAI', desc: 'Open-source AI code assistant cho VS Code và toàn bộ hệ sinh thái JetBrains.' },
  { id: 'aider', name: 'Aider', category: 'CLI', badge: 'Pair Programming', protocol: 'OpenAI', desc: 'Công cụ CLI pair programming tự động commit git cho từng thay đổi.' },
  { id: 'openwebui', name: 'Open WebUI', category: 'Web/App', badge: 'Web Interface', protocol: 'OpenAI', desc: 'Giao diện web ChatGPT self-hosted kết nối siêu tốc qua Docker.' },
  { id: 'dify', name: 'Dify & FastGPT', category: 'Web/App', badge: 'LLMOps', protocol: 'OpenAI', desc: 'Nền tảng xây dựng RAG workflows & AI agents cho doanh nghiệp.' },
  { id: 'n8n', name: 'n8n Workflow', category: 'Web/App', badge: 'Automation', protocol: 'OpenAI', desc: 'Tự động hóa luồng công việc AI với node OpenAI/Ollama kết nối nội bộ.' },
  { id: 'python-sdk', name: 'Python / Node.js SDK', category: 'SDK', badge: 'SDK', protocol: 'Mixed', desc: 'Gọi gateway trực tiếp từ thư viện chính thức của OpenAI hoặc Anthropic.' },
  { id: 'curl', name: 'cURL / REST API', category: 'CLI', badge: 'HTTP/SSE', protocol: 'Mixed', desc: 'Lệnh gọi HTTP chuẩn cho shell script hoặc kiểm tra kết nối gateway.' },
];

interface Props {
  base: string;
  directBase: string;
  tunnelBase?: string | null;
  dockerBase: string;
  customBase?: string;
  panelOrigin: string;
  keys: { id: string; name: string; masked: string; key?: string }[];
  activeApiKey: string;
  models: { id: string; name: string; provider?: string }[];
  tier1Model?: string | null;
  tier2Model?: string | null;
  tier3Model?: string | null;
  defaultModel?: string | null;
}

export function AiAgentConfigGenerator({
  base,
  directBase,
  tunnelBase,
  dockerBase,
  customBase,
  panelOrigin,
  keys,
  activeApiKey,
  models,
  tier1Model,
  tier2Model: _tier2Model,
  tier3Model: _tier3Model,
  defaultModel,
}: Props) {
  const [agentId, setAgentId] = useState<AgentId>('claude-code');
  const [os, setOs] = useState<OsId>('windows');
  const [shell, setShell] = useState<ShellId>('powershell');
  const [keyChoice, setKeyChoice] = useState<string>(activeApiKey || 'default');
  const [revealKey, setRevealKey] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>('auto');
  const [endpointMode, setEndpointMode] = useState<'current' | 'direct' | 'tunnel' | 'docker' | 'custom'>('current');

  // Lựa chọn Shell khả dụng theo OS
  const availableShells = useMemo(() => {
    if (os === 'windows') {
      return [
        { id: 'powershell', label: 'PowerShell (pwsh)' },
        { id: 'cmd', label: 'Command Prompt (CMD)' },
        { id: 'gitbash', label: 'Git Bash' },
        { id: 'wsl', label: 'WSL (Ubuntu/Debian)' },
      ];
    }
    if (os === 'macos') {
      return [
        { id: 'zsh', label: 'Zsh (Mặc định macOS)' },
        { id: 'bash', label: 'Bash' },
      ];
    }
    return [
      { id: 'bash', label: 'Bash (Mặc định Linux)' },
      { id: 'zsh', label: 'Zsh' },
      { id: 'docker', label: 'Docker Environment (-e)' },
    ];
  }, [os]);

  // Đồng bộ lại shell khi đổi OS nếu shell cũ không hợp lệ
  const activeShell = useMemo(() => {
    if (availableShells.some((s) => s.id === shell)) return shell;
    return availableShells[0].id as ShellId;
  }, [availableShells, shell]);

  // Xác định Base URL hiệu dụng
  const effectiveBaseUrl = useMemo(() => {
    if (endpointMode === 'direct') return directBase;
    if (endpointMode === 'tunnel' && tunnelBase) return tunnelBase;
    if (endpointMode === 'docker') return dockerBase;
    if (endpointMode === 'custom' && customBase) return customBase;
    return base;
  }, [endpointMode, base, directBase, tunnelBase, dockerBase, customBase]);

  // Lấy API Key thực tế để hiển thị
  const resolvedKey = useMemo(() => {
    if (keyChoice && keyChoice !== 'default') {
      const match = keys.find((k) => k.id === keyChoice);
      if (match?.key) return revealKey ? match.key : match.masked;
      if (match?.masked) return match.masked;
    }
    return revealKey ? activeApiKey : activeApiKey ? `${activeApiKey.slice(0, 10)}••••••••••••${activeApiKey.slice(-4)}` : 'tzp_live_xxxxxxxxxxxxxxxxxxxxxxxx';
  }, [keyChoice, keys, activeApiKey, revealKey]);

  const currentAgent = useMemo(() => AGENTS.find((a) => a.id === agentId) ?? AGENTS[0], [agentId]);

  // Sinh nội dung cấu hình & câu lệnh theo từng tổ hợp Agent + OS + Shell
  const generated = useMemo(() => {
    void currentAgent;
    const isWin = os === 'windows';
    const isPwsh = activeShell === 'powershell';
    const isCmd = activeShell === 'cmd';
    const isPosix = activeShell === 'bash' || activeShell === 'zsh' || activeShell === 'gitbash' || activeShell === 'wsl';
    void isPosix;

    // Model fallback text
    const modelToUse = selectedModel === 'auto' ? 'auto' : selectedModel;
    const tier1Name = tier1Model || defaultModel || 'auto';

    switch (agentId) {
      case 'claude-code': {
        const envSnippet = isPwsh
          ? `$env:ANTHROPIC_BASE_URL = "${effectiveBaseUrl}"\n$env:ANTHROPIC_API_KEY = "${resolvedKey}"`
          : isCmd
          ? `set "ANTHROPIC_BASE_URL=${effectiveBaseUrl}"\nset "ANTHROPIC_API_KEY=${resolvedKey}"`
          : `export ANTHROPIC_BASE_URL="${effectiveBaseUrl}"\nexport ANTHROPIC_API_KEY="${resolvedKey}"`;

        const runCmd =
          modelToUse === 'auto'
            ? 'claude'
            : `claude --model ${modelToUse}`;

        const testCmd = isPwsh
          ? `Invoke-RestMethod -Uri "${effectiveBaseUrl}/health" -Method Get`
          : isCmd
          ? `curl -s "${effectiveBaseUrl}/health"`
          : `curl -s "${effectiveBaseUrl}/health"`;

        return {
          title: 'Cấu hình Claude Code CLI',
          subtitle: `Dành cho ${isWin ? 'Windows' : os === 'macos' ? 'macOS' : 'Linux'} chạy trên ${activeShell.toUpperCase()}`,
          warning:
            'KHÔNG dùng tham số "--model tier1" vì Claude Code CLI sẽ báo model không hợp lệ. Hãy chạy "claude" mặc định hoặc dùng "claude --model auto" — ZenPanel sẽ tự động ánh xạ tới model tốt nhất trong hệ thống.',
          steps: [
            {
              step: '1. Thiết lập biến môi trường',
              desc: `Gán biến môi trường trong terminal ${activeShell}:`,
              code: envSnippet,
              copyLabel: 'Sao chép biến môi trường',
            },
            {
              step: '2. Khởi chạy Claude Code',
              desc: 'Chạy lệnh sau để bắt đầu phiên lập trình cùng ZenPanel AI Gateway:',
              code: runCmd,
              copyLabel: 'Sao chép lệnh chạy',
            },
            {
              step: '3. Kiểm tra kết nối tới Gateway',
              desc: 'Nếu cần kiểm tra Gateway trước khi chạy:',
              code: testCmd,
              copyLabel: 'Sao chép lệnh test',
            },
          ],
        };
      }

      case 'claude-desktop': {
        const configPath = isWin
          ? '%APPDATA%\\Claude\\claude_desktop_config.json'
          : os === 'macos'
          ? '~/Library/Application Support/Claude/claude_desktop_config.json'
          : '~/.config/Claude/claude_desktop_config.json';

        const jsonSnippet = JSON.stringify(
          {
            mcpServers: {
              zenpanel: {
                url: `${panelOrigin}/mcp`,
                headers: {
                  Authorization: `Bearer ${resolvedKey}`,
                },
              },
            },
          },
          null,
          2,
        );

        return {
          title: 'Cấu hình Claude Desktop (MCP Server)',
          subtitle: `Cấu hình MCP cho Claude Desktop trên ${isWin ? 'Windows' : os === 'macos' ? 'macOS' : 'Linux'}`,
          warning:
            'LƯU Ý QUAN TRỌNG: Ứng dụng Claude Desktop UI gọi trực tiếp API đám mây của Anthropic và KHÔNG hỗ trợ biến môi trường để đổi Base URL trò chuyện cốt lõi. Cấu hình bên dưới kết nối ZenPanel vào Claude Desktop dưới dạng MCP Server (cho phép Claude gọi 22 công cụ quản trị VPS, kiểm tra bots, Docker và AI Gateway). Để dùng ZenPanel làm LLM Gateway cho lập trình, hãy dùng Claude Code CLI, Cursor hoặc Cline.',
          steps: [
            {
              step: '1. Vị trí file cấu hình Claude Desktop',
              desc: `Mở hoặc tạo file cấu hình tại đường dẫn:`,
              code: configPath,
              copyLabel: 'Sao chép đường dẫn file',
            },
            {
              step: '2. Nội dung cấu hình claude_desktop_config.json',
              desc: 'Dán đoạn JSON sau vào file cấu hình rồi khởi động lại Claude Desktop:',
              code: jsonSnippet,
              copyLabel: 'Sao chép JSON cấu hình',
            },
          ],
        };
      }

      case 'antigravity': {
        const envSnippet = isPwsh
          ? `$env:OPENAI_BASE_URL = "${effectiveBaseUrl}"\n$env:OPENAI_API_KEY = "${resolvedKey}"`
          : isCmd
          ? `set "OPENAI_BASE_URL=${effectiveBaseUrl}"\nset "OPENAI_API_KEY=${resolvedKey}"`
          : `export OPENAI_BASE_URL="${effectiveBaseUrl}"\nexport OPENAI_API_KEY="${resolvedKey}"`;

        return {
          title: 'Cấu hình Antigravity CLI',
          subtitle: `Kết nối Antigravity Coding Agent trên ${isWin ? 'Windows' : os === 'macos' ? 'macOS' : 'Linux'} (${activeShell})`,
          steps: [
            {
              step: '1. Cấu hình biến môi trường',
              desc: `Thiết lập biến môi trường chuẩn OpenAI để Antigravity định tuyến qua ZenPanel:`,
              code: envSnippet,
              copyLabel: 'Sao chép biến môi trường',
            },
            {
              step: '2. Khởi chạy Antigravity',
              desc: 'Chạy Antigravity CLI trong terminal:',
              code: 'agy',
              copyLabel: 'Sao chép lệnh agy',
            },
          ],
        };
      }

      case 'codex': {
        const envSnippet = isPwsh
          ? `$env:OPENAI_BASE_URL = "${effectiveBaseUrl}"\n$env:OPENAI_API_KEY = "${resolvedKey}"`
          : isCmd
          ? `set "OPENAI_BASE_URL=${effectiveBaseUrl}"\nset "OPENAI_API_KEY=${resolvedKey}"`
          : `export OPENAI_BASE_URL="${effectiveBaseUrl}"\nexport OPENAI_API_KEY="${resolvedKey}"`;

        return {
          title: 'Cấu hình OpenAI Codex CLI / Pair Programming',
          subtitle: `Dành cho Codex CLI trên ${isWin ? 'Windows' : os === 'macos' ? 'macOS' : 'Linux'}`,
          steps: [
            {
              step: '1. Thiết lập biến môi trường',
              desc: `Gán biến môi trường trong ${activeShell}:`,
              code: envSnippet,
              copyLabel: 'Sao chép biến môi trường',
            },
            {
              step: '2. Khởi chạy Codex',
              desc: 'Chạy codex với model đã chọn:',
              code: `codex --model "${modelToUse}"`,
              copyLabel: 'Sao chép lệnh chạy',
            },
          ],
        };
      }

      case 'cursor': {
        const cursorGuide = `// Trong Cursor Settings -> Models:
1. Gạt bật mục "OpenAI API Key"
2. OpenAI API Key: ${resolvedKey}
3. Bật "Override OpenAI Base URL": ${effectiveBaseUrl}
4. Nhấn "Add Model" và thêm các tên model sau:
   - auto          (Định tuyến thông minh 3 tầng Smart 3-Tier)
   - tier1         (Model chính cao cấp: ${tier1Name})
   - ${selectedModel !== 'auto' ? selectedModel : 'gpt-4o'}
   - deepseek-chat
   - claude-3-7-sonnet-20250219`;

        return {
          title: 'Cấu hình Cursor IDE',
          subtitle: 'Tương thích 100% chuẩn OpenAI API và nén token RTK',
          steps: [
            {
              step: 'Cài đặt trong Cursor Settings',
              desc: 'Vào Settings -> Models -> điền thông tin sau:',
              code: cursorGuide,
              copyLabel: 'Sao chép cấu hình Cursor',
            },
          ],
        };
      }

      case 'cline':
      case 'roo-code': {
        const name = agentId === 'cline' ? 'Cline' : 'Roo Code';
        const guide = `// Trong ${name} Settings (Visual Studio Code):
1. API Provider: OpenAI Compatible
2. Base URL: ${effectiveBaseUrl}
3. API Key: ${resolvedKey}
4. Model ID: ${modelToUse} (hoặc: auto / gpt-4o / claude-3-7-sonnet-20250219 / deepseek-chat)
5. Hỗ trợ đầy đủ Streaming SSE & Tool Calling Function!`;

        return {
          title: `Cấu hình ${name} (VS Code Extension)`,
          subtitle: 'Autonomous coding agent trong Visual Studio Code',
          steps: [
            {
              step: `Cài đặt ${name}`,
              desc: `Mở cài đặt extension ${name} và điền thông số:`,
              code: guide,
              copyLabel: `Sao chép cấu hình ${name}`,
            },
          ],
        };
      }

      case 'continue': {
        const jsonConfig = JSON.stringify(
          {
            models: [
              {
                title: `ZenPanel AI Gateway (${modelToUse})`,
                provider: 'openai',
                model: modelToUse,
                apiBase: effectiveBaseUrl,
                apiKey: resolvedKey,
              },
            ],
          },
          null,
          2,
        );

        return {
          title: 'Cấu hình Continue (VS Code & JetBrains)',
          subtitle: 'File cấu hình ~/.continue/config.json',
          steps: [
            {
              step: 'Thêm vào file ~/.continue/config.json',
              desc: 'Dán cấu hình model vào danh sách "models":',
              code: jsonConfig,
              copyLabel: 'Sao chép JSON Continue',
            },
          ],
        };
      }

      case 'aider': {
        const runCmd = isPwsh
          ? `aider --openai-api-base "${effectiveBaseUrl}" --openai-api-key "${resolvedKey}" --model "openai/${modelToUse}"`
          : isCmd
          ? `aider --openai-api-base "${effectiveBaseUrl}" --openai-api-key "${resolvedKey}" --model "openai/${modelToUse}"`
          : `aider \\\n  --openai-api-base "${effectiveBaseUrl}" \\\n  --openai-api-key "${resolvedKey}" \\\n  --model "openai/${modelToUse}"`;

        return {
          title: 'Cấu hình Aider CLI Pair Programming',
          subtitle: `Chạy Aider trên ${isWin ? 'Windows' : os === 'macos' ? 'macOS' : 'Linux'}`,
          steps: [
            {
              step: 'Lệnh chạy Aider',
              desc: `Chạy trực tiếp trong ${activeShell}:`,
              code: runCmd,
              copyLabel: 'Sao chép lệnh Aider',
            },
          ],
        };
      }

      case 'openwebui': {
        const dockerCmd = `docker run -d -p 3000:8080 \\
  -e OPENAI_API_BASE_URL="${dockerBase}" \\
  -e OPENAI_API_KEY="${resolvedKey}" \\
  -v open-webui:/app/backend/data \\
  --name open-webui \\
  --restart always \\
  ghcr.io/open-webui/open-webui:main`;

        return {
          title: 'Cấu hình Open WebUI (Docker)',
          subtitle: 'Giao diện web chat ChatGPT self-hosted',
          steps: [
            {
              step: 'Chạy Open WebUI qua Docker',
              desc: 'Chạy container kết nối nội bộ tới ZenPanel AI Gateway:',
              code: dockerCmd,
              copyLabel: 'Sao chép lệnh Docker',
            },
          ],
        };
      }

      case 'dify': {
        const difyText = `=== CẤU HÌNH TRONG DIFY (Settings -> Model Provider -> OpenAI-API-compatible) ===

1. Provider: OpenAI-API-compatible
2. Model Name: ${modelToUse} (hoặc: auto, tier1, tier2, tier3)
3. Server URL (Base URL):
   ${dockerBase}  (Nếu Dify chạy cùng máy chủ VPS qua Docker)
   ${effectiveBaseUrl}  (Nếu Dify kết nối từ bên ngoài internet)
4. API Key:
   ${resolvedKey}`;

        return {
          title: 'Cấu hình Dify & FastGPT',
          subtitle: 'Nền tảng AI App & RAG Workflow',
          steps: [
            {
              step: 'Thông số điền vào Dify Model Provider',
              desc: 'Chọn OpenAI-API-compatible và điền:',
              code: difyText,
              copyLabel: 'Sao chép thông số Dify',
            },
          ],
        };
      }

      case 'n8n': {
        const n8nText = `=== CẤU HÌNH NODE OPENAI TRONG N8N WORKFLOW ===

1. Base URL (Credential OpenAI):
   ${dockerBase}  (Khuyên dùng nội bộ: dưới 1ms độ trễ)
   (Hoặc từ xa: ${effectiveBaseUrl})

2. API Key:
   ${resolvedKey}

3. Model Name:
   - ${modelToUse}
   - auto (ZenPanel tự động phân luồng)
   - tier1 (Model cao cấp)
   - tier2 (Model tiết kiệm)`;

        return {
          title: 'Cấu hình n8n Workflow',
          subtitle: 'Tự động hóa luồng xử lý AI',
          steps: [
            {
              step: 'Thông số cấu hình n8n OpenAI Credential',
              desc: 'Tạo credential OpenAI mới trong n8n:',
              code: n8nText,
              copyLabel: 'Sao chép thông số n8n',
            },
          ],
        };
      }

      case 'python-sdk': {
        const pySnippet = `from openai import OpenAI

# Kết nối ZenPanel AI Gateway qua Python OpenAI SDK
client = OpenAI(
    base_url="${effectiveBaseUrl}",
    api_key="${resolvedKey}",
)

# Gọi chat stream với model ${modelToUse}
response = client.chat.completions.create(
    model="${modelToUse}",
    messages=[{"role": "user", "content": "Xin chào ZenPanel Gateway!"}],
    stream=True,
)

for chunk in response:
    if chunk.choices and chunk.choices[0].delta.content:
        print(chunk.choices[0].delta.content, end="", flush=True)
print()`;

        return {
          title: 'Python OpenAI SDK',
          subtitle: 'Gọi Gateway qua thư viện chính thức',
          steps: [
            {
              step: 'Mã nguồn Python mẫu',
              desc: 'Chạy với pip install openai:',
              code: pySnippet,
              copyLabel: 'Sao chép mã Python',
            },
          ],
        };
      }

      case 'curl':
      default: {
        const curlCmd = isPwsh
          ? `curl.exe -X POST "${effectiveBaseUrl}/chat/completions" \`
  -H "Authorization: Bearer ${resolvedKey}" \`
  -H "Content-Type: application/json" \`
  -d '{"model":"${modelToUse}","messages":[{"role":"user","content":"Xin chào AI Gateway!"}],"stream":false}'`
          : isCmd
          ? `curl -X POST "${effectiveBaseUrl}/chat/completions" ^
  -H "Authorization: Bearer ${resolvedKey}" ^
  -H "Content-Type: application/json" ^
  -d "{\"model\":\"${modelToUse}\",\"messages\":[{\"role\":\"user\",\"content\":\"Xin chào AI Gateway!\"}],\"stream\":false}"`
          : `curl -X POST "${effectiveBaseUrl}/chat/completions" \\
  -H "Authorization: Bearer ${resolvedKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"${modelToUse}","messages":[{"role":"user","content":"Xin chào AI Gateway!"}],"stream":false}'`;

        return {
          title: 'Lệnh cURL / REST API Test',
          subtitle: `Cú pháp chuẩn cho ${activeShell.toUpperCase()}`,
          steps: [
            {
              step: 'Lệnh gọi chat/completions',
              desc: 'Chạy trong terminal để kiểm tra phản hồi từ Gateway:',
              code: curlCmd,
              copyLabel: 'Sao chép lệnh cURL',
            },
          ],
        };
      }
    }
  }, [
    agentId,
    os,
    activeShell,
    effectiveBaseUrl,
    resolvedKey,
    selectedModel,
    tier1Model,
    defaultModel,
    panelOrigin,
    dockerBase,
  ]);

  return (
    <div className="space-y-4">
      {/* THANH ĐIỀU HƯỚNG TỔNG HỢP: AGENT / HỆ ĐIỀU HÀNH / SHELL / MODEL */}
      <Card
        title="Universal AI Agent Configurator · Tự sinh cấu hình đa nền tảng"
        icon={Sparkles}
        actions={
          <Badge tone="blue">
            <Globe className="mr-1 inline size-3" />
            Cross-Platform 100%
          </Badge>
        }
      >
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {/* 1. Chọn Agent */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
              <Bot className="size-3.5 text-indigo-400" />
              1. Chọn AI Agent / Client
            </label>
            <Select
              className="h-9 w-full text-xs font-semibold"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value as AgentId)}
            >
              {AGENTS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.badge})
                </option>
              ))}
            </Select>
          </div>

          {/* 2. Chọn Hệ điều hành */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
              <Cpu className="size-3.5 text-sky-400" />
              2. Hệ điều hành
            </label>
            <div className="grid grid-cols-3 gap-1">
              {[
                { id: 'windows', label: 'Windows' },
                { id: 'macos', label: 'macOS' },
                { id: 'linux', label: 'Linux' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setOs(item.id as OsId)}
                  className={cn(
                    'rounded-lg border px-2 py-1.5 text-xs font-semibold transition',
                    os === item.id
                      ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                      : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Chọn Terminal / Shell */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
              <Terminal className="size-3.5 text-emerald-400" />
              3. Terminal / Shell
            </label>
            <Select
              className="h-9 w-full text-xs font-semibold"
              value={activeShell}
              onChange={(e) => setShell(e.target.value as ShellId)}
            >
              {availableShells.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>

          {/* 4. Chọn Model muốn dùng */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
              <Layers className="size-3.5 text-purple-400" />
              4. Model yêu cầu
            </label>
            <Select
              className="h-9 w-full text-xs font-semibold"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
            >
              <option value="auto">auto (Smart 3-Tier Routing)</option>
              <option value="tier1">tier1 (Primary High-Performance)</option>
              <option value="tier2">tier2 (Fast & Low-Cost)</option>
              <option value="tier3">tier3 (Free Safety Net)</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* TUỲ CHỌN NÂNG CAO: API KEY & ĐỊA CHỈ GATEWAY */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 text-slate-400">
              <KeyRound className="size-3 text-amber-400" />
              Khóa API:
            </span>
            <Select
              className="h-8 text-xs py-0 w-48"
              value={keyChoice}
              onChange={(e) => setKeyChoice(e.target.value)}
            >
              <option value="default">Khóa mặc định (Default Key)</option>
              {keys.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name} ({k.masked})
                </option>
              ))}
            </Select>
            <button
              type="button"
              onClick={() => setRevealKey(!revealKey)}
              className="rounded px-2 py-1 text-[11px] font-semibold text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              {revealKey ? 'Ẩn khóa' : 'Hiện khóa thật'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-400">Địa chỉ Gateway:</span>
            {[
              { id: 'current', label: 'Tự động' },
              { id: 'direct', label: 'VPS IP' },
              ...(tunnelBase ? [{ id: 'tunnel', label: 'Tunnel' }] : []),
              { id: 'docker', label: 'Docker' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setEndpointMode(m.id as typeof endpointMode)}
                className={cn(
                  'rounded px-2 py-0.5 text-[11px] font-semibold transition',
                  endpointMode === m.id
                    ? 'bg-zen-blue text-white'
                    : 'bg-slate-800 text-slate-400 hover:text-white',
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* CẢNH BÁO NẾU CÓ (VD CLAUDE DESKTOP / CLAUDE CODE MODEL TIER1) */}
      {generated.warning && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-950/25 p-4 text-xs leading-relaxed text-amber-200">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-400" />
          <div>{generated.warning}</div>
        </div>
      )}

      {/* DANH SÁCH BƯỚC CẤU HÌNH ĐÃ SINH TỰ ĐỘNG */}
      <div className="space-y-3">
        {generated.steps.map((st, idx) => (
          <Card key={idx} title={st.step} icon={CodeXml}>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{st.desc}</span>
                <CopyButton value={st.code} label={st.copyLabel} />
              </div>
              <pre className="mono max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-slate-800/80 bg-[#0a0e17] p-3.5 text-xs text-emerald-200 shadow-inner">
                {st.code}
              </pre>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
