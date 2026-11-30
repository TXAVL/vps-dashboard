// ZenPanel - Script MCP Auto Setup (chạy trên máy người dùng bằng Node.js >= 18)
// Tự phát hiện các AI client đã cài và ghi cấu hình MCP "zenpanel" vào đúng file config (có backup).
// Script không chứa bí mật: URL + token được truyền qua tham số/biến môi trường khi chạy.

export const MCP_SETUP_SCRIPT = String.raw`#!/usr/bin/env node
// ZenPanel MCP Auto Setup
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const url = process.argv[2] || process.env.ZENPANEL_MCP_URL;
const token = process.argv[3] || process.env.ZENPANEL_MCP_TOKEN;
if (!url || !token) {
  console.error('Dùng: node zenpanel-mcp-setup.mjs <MCP_URL> <TOKEN>');
  process.exit(1);
}
const home = os.homedir();
const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
const plat = process.platform;
const auth = { Authorization: 'Bearer ' + token };

const claudeDesktopDir =
  plat === 'win32' ? path.join(appData, 'Claude')
  : plat === 'darwin' ? path.join(home, 'Library', 'Application Support', 'Claude')
  : path.join(home, '.config', 'Claude');

const targets = [
  { name: 'Claude Desktop', file: path.join(claudeDesktopDir, 'claude_desktop_config.json'),
    entry: { command: 'npx', args: ['-y', 'mcp-remote', url, '--header', 'Authorization:Bearer ' + token] } },
  { name: 'Cursor', file: path.join(home, '.cursor', 'mcp.json'), entry: { url, headers: auth } },
  { name: 'Windsurf', file: path.join(home, '.codeium', 'windsurf', 'mcp_config.json'), entry: { serverUrl: url, headers: auth } },
  { name: 'Gemini CLI', file: path.join(home, '.gemini', 'settings.json'), entry: { httpUrl: url, headers: auth } },
  { name: 'Antigravity', file: path.join(home, '.gemini', 'antigravity', 'mcp_config.json'), entry: { serverUrl: url, headers: auth } },
];

let done = 0;
for (const t of targets) {
  const dir = path.dirname(t.file);
  if (!fs.existsSync(dir)) { console.log('  - ' + t.name + ': chưa cài, bỏ qua'); continue; }
  try {
    let cfg = {};
    if (fs.existsSync(t.file)) {
      const raw = fs.readFileSync(t.file, 'utf8').trim();
      if (raw) cfg = JSON.parse(raw);
      fs.copyFileSync(t.file, t.file + '.zenpanel.bak');
    }
    cfg.mcpServers = { ...(cfg.mcpServers || {}), zenpanel: t.entry };
    fs.writeFileSync(t.file, JSON.stringify(cfg, null, 2));
    console.log('  ✔ ' + t.name + ': ' + t.file);
    done++;
  } catch (e) {
    console.log('  ✘ ' + t.name + ': ' + e.message + ' (file giữ nguyên)');
  }
}

// Claude Code: dùng CLI chính thức nếu có
try {
  const opts = { stdio: 'ignore', shell: plat === 'win32' };
  try { execFileSync('claude', ['mcp', 'remove', '--scope', 'user', 'zenpanel'], opts); } catch {}
  execFileSync('claude', ['mcp', 'add', '--transport', 'http', '--scope', 'user', 'zenpanel', url, '--header', 'Authorization: Bearer ' + token], opts);
  console.log('  ✔ Claude Code: claude mcp add (scope user)');
  done++;
} catch {
  console.log('  - Claude Code: không tìm thấy lệnh claude, bỏ qua');
}

console.log(done ? '\nXong! Đã cấu hình ' + done + ' client. Khởi động lại app AI để nạp MCP ZenPanel.' : '\nKhông tìm thấy AI client nào để cấu hình.');
`;
