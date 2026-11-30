// ZenPanel - API Tester (helpers)
import { X } from 'lucide-react';
import type { TestRunOutput } from './testRunner';
import type { KeyValue, RequestDef, Workspace } from './types';

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
export const METHOD_COLOR: Record<string, string> = {
  GET: 'text-emerald-400',
  POST: 'text-amber-400',
  PUT: 'text-blue-400',
  PATCH: 'text-violet-400',
  DELETE: 'text-red-400',
  HEAD: 'text-cyan-400',
  OPTIONS: 'text-pink-400',
};

export const uid = () => Math.random().toString(36).slice(2, 10);
export const blank = (): RequestDef => ({
  id: uid(),
  name: 'Request mới',
  method: 'GET',
  url: '',
  params: [],
  headers: [],
  auth: { type: 'none' },
  body: { mode: 'none', rawType: 'json', raw: '', form: [] },
});

/** Bóc tách lệnh cURL thành đối tượng RequestDef */
export function parseCurl(curlText: string): Partial<RequestDef> | null {
  const text = curlText.trim();
  if (!text.toLowerCase().startsWith('curl')) return null;

  let method = 'GET';
  let url = '';
  const headers: KeyValue[] = [];
  let rawBody = '';

  const tokens: string[] = [];
  const regex = /[^\s"']+|"([^"]*)"|'([^']*)'/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    tokens.push(match[1] ?? match[2] ?? match[0]);
  }

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === '-X' || token === '--request') {
      method = (tokens[++i] || 'GET').toUpperCase();
    } else if (token === '-H' || token === '--header') {
      const hStr = tokens[++i] || '';
      const colon = hStr.indexOf(':');
      if (colon > 0) {
        headers.push({ key: hStr.slice(0, colon).trim(), value: hStr.slice(colon + 1).trim(), enabled: true });
      }
    } else if (token === '-d' || token === '--data' || token === '--data-raw' || token === '--data-binary') {
      rawBody = tokens[++i] || '';
      if (method === 'GET') method = 'POST';
    } else if (!token.startsWith('-') && !url && (token.startsWith('http://') || token.startsWith('https://') || token.startsWith('{{'))) {
      url = token;
    }
  }

  const params: KeyValue[] = [];
  const qIdx = url.indexOf('?');
  if (qIdx > 0) {
    const qStr = url.slice(qIdx + 1);
    for (const pair of qStr.split('&')) {
      const [k, v] = pair.split('=');
      if (k) params.push({ key: decodeURIComponent(k), value: decodeURIComponent(v ?? ''), enabled: true });
    }
  }

  let bodyMode: RequestDef['body']['mode'] = 'none';
  let rawType: 'json' | 'text' | 'javascript' | 'html' | 'xml' = 'json';
  if (rawBody) {
    bodyMode = 'raw';
    const isJson = rawBody.trim().startsWith('{') || rawBody.trim().startsWith('[');
    rawType = isJson ? 'json' : 'text';
  }

  return {
    method,
    url,
    params,
    headers,
    body: {
      mode: bodyMode,
      rawType,
      raw: rawBody,
      form: [],
    },
  };
}

/** Tách query trong URL thành bảng Params */
export function parseParams(url: string, previous: KeyValue[]): KeyValue[] {
  const q = url.indexOf('?');
  const disabled = previous.filter((p) => !p.enabled);
  if (q < 0) return disabled;
  const parsed = url
    .slice(q + 1)
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const [k, ...v] = pair.split('=');
      const decode = (s: string) => {
        try {
          return decodeURIComponent(s.replace(/\+/g, ' '));
        } catch {
          return s;
        }
      };
      return { key: decode(k), value: decode(v.join('=')), enabled: true };
    });
  return [...parsed, ...disabled];
}

/** Ghép bảng Params (đang bật) vào URL; giữ nguyên {{biến}} không encode */
export function buildUrl(url: string, params: KeyValue[]): string {
  const base = url.split('?')[0];
  const enc = (s: string) => (/\{\{.*\}\}/.test(s) ? s : encodeURIComponent(s));
  const query = params
    .filter((p) => p.enabled && p.key)
    .map((p) => `${enc(p.key)}=${enc(p.value)}`)
    .join('&');
  return query ? `${base}?${query}` : base;
}

export function substitute(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (m, name: string) => vars[name] ?? m);
}

export function KeyValueEditor({ rows, onChange, keyPlaceholder = 'Key', valuePlaceholder = 'Value' }: { rows: KeyValue[]; onChange: (rows: KeyValue[]) => void; keyPlaceholder?: string; valuePlaceholder?: string }) {
  const list = [...rows, { key: '', value: '', enabled: true }];
  const update = (index: number, patch: Partial<KeyValue>) => {
    const next = list.map((r, i) => (i === index ? { ...r, ...patch } : r)).filter((r, i) => r.key || r.value || i < list.length - 1);
    onChange(next.filter((r) => r.key || r.value));
  };
  return (
    <div className="overflow-hidden rounded-xl border border-slate-700/50">
      <div className="grid grid-cols-[32px_1fr_1fr_32px] border-b border-slate-700/50 bg-ink-950/60 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        <span />
        <span className="px-2 py-1.5">{keyPlaceholder}</span>
        <span className="border-l border-slate-700/50 px-2 py-1.5">{valuePlaceholder}</span>
        <span />
      </div>
      {list.map((row, i) => (
        <div key={i} className="grid grid-cols-[32px_1fr_1fr_32px] items-center border-b border-slate-800 last:border-b-0">
          <span className="flex justify-center">
            {i < list.length - 1 && <input type="checkbox" className="accent-zen-blue" checked={row.enabled} onChange={(e) => update(i, { enabled: e.target.checked })} />}
          </span>
          <input className="mono min-w-0 bg-transparent px-2 py-1.5 text-xs text-slate-200 outline-none placeholder:text-slate-600" placeholder={keyPlaceholder} value={row.key} onChange={(e) => update(i, { key: e.target.value })} />
          <input className="mono min-w-0 border-l border-slate-800 bg-transparent px-2 py-1.5 text-xs text-slate-200 outline-none placeholder:text-slate-600" placeholder={valuePlaceholder} value={row.value} onChange={(e) => update(i, { value: e.target.value })} />
          <span className="flex justify-center">
            {i < list.length - 1 && (
              <button className="text-slate-600 hover:text-zen-red" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Xoá dòng">
                <X className="size-3.5" />
              </button>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Ghi biến do script Tests set/unset vào môi trường đang chọn (tự tạo môi trường nếu chưa có) */
export function applyEnvChanges(ws: Workspace, run: TestRunOutput): Workspace {
  let envs = ws.environments;
  let activeId = ws.activeEnv;
  if (!envs.some((e) => e.id === activeId)) {
    activeId = uid();
    envs = [...envs, { id: activeId, name: 'Biến từ Tests', vars: [] }];
  }
  envs = envs.map((e) => {
    if (e.id !== activeId) return e;
    let list = e.vars.filter((v) => !run.envUnsets.includes(v.key));
    for (const [key, value] of Object.entries(run.envChanges)) {
      list = list.some((v) => v.key === key) ? list.map((v) => (v.key === key ? { ...v, value, enabled: true } : v)) : [...list, { key, value, enabled: true }];
    }
    return { ...e, vars: list };
  });
  return { ...ws, environments: envs, activeEnv: activeId };
}

export function statusTone(status: number) {
  return status >= 200 && status < 300 ? 'text-emerald-400' : status >= 300 && status < 400 ? 'text-blue-400' : status >= 400 && status < 500 ? 'text-amber-400' : 'text-red-400';
}

export function curlOf(req: RequestDef, vars: Record<string, string>, headers: [string, string][]): string {
  const url = substitute(buildUrl(req.url, req.params), vars);
  const parts = [`curl -X ${req.method} '${url}'`];
  for (const [k, v] of headers) parts.push(`  -H '${k}: ${v.replace(/'/g, "'\\''")}'`);
  if (req.body.mode === 'json' || req.body.mode === 'text' || req.body.mode === 'raw') {
    if (req.body.raw) parts.push(`  -d '${substitute(req.body.raw, vars).replace(/'/g, "'\\''")}'`);
  }
  if (req.body.mode === 'urlencoded') for (const f of req.body.form.filter((f) => f.enabled)) parts.push(`  --data-urlencode '${f.key}=${substitute(f.value, vars)}'`);
  if (req.body.mode === 'form') for (const f of req.body.form.filter((f) => f.enabled)) parts.push(`  -F '${f.key}=${substitute(f.value, vars)}'`);
  return parts.join(' \\\n');
}

/** Sinh code đa ngôn ngữ chuẩn Postman */
export function generateCodeSnippet(req: RequestDef, lang: string, vars: Record<string, string>, headers: [string, string][]): string {
  const url = substitute(buildUrl(req.url, req.params), vars);
  const method = req.method;
  const bodyRaw = req.body.mode === 'raw' || req.body.mode === 'json' || req.body.mode === 'text'
    ? substitute(req.body.raw, vars)
    : '';

  switch (lang) {
    case 'js-fetch': {
      const headerObj = Object.fromEntries(headers);
      const opts: any = { method };
      if (headers.length > 0) opts.headers = headerObj;
      if (bodyRaw && method !== 'GET' && method !== 'HEAD') opts.body = bodyRaw;
      return `// JavaScript (Fetch API)\nconst response = await fetch('${url}', ${JSON.stringify(opts, null, 2)});\nconst data = await response.json();\nconsole.log(data);`;
    }

    case 'js-axios': {
      const headerObj = Object.fromEntries(headers);
      return `// JavaScript (Axios)\nimport axios from 'axios';\n\nconst config = {\n  method: '${method.toLowerCase()}',\n  url: '${url}',\n  headers: ${JSON.stringify(headerObj, null, 2)},\n  ${bodyRaw && method !== 'GET' ? `data: ${bodyRaw.startsWith('{') || bodyRaw.startsWith('[') ? bodyRaw : JSON.stringify(bodyRaw)}` : ''}\n};\n\nconst response = await axios(config);\nconsole.log(response.data);`;
    }

    case 'node-native': {
      const headerObj = Object.fromEntries(headers);
      return `// Node.js (v18+ Native Fetch)\nconst response = await fetch('${url}', {\n  method: '${method}',\n  headers: ${JSON.stringify(headerObj, null, 2)},\n  ${bodyRaw && method !== 'GET' ? `body: JSON.stringify(${bodyRaw})` : ''}\n});\nconst result = await response.json();\nconsole.log(result);`;
    }

    case 'python': {
      const headerObj = Object.fromEntries(headers);
      let py = `import requests\n\nurl = "${url}"\nheaders = ${JSON.stringify(headerObj, null, 4)}\n`;
      if (bodyRaw && method !== 'GET') {
        if (bodyRaw.startsWith('{') || bodyRaw.startsWith('[')) {
          py += `payload = ${bodyRaw}\nresponse = requests.${method.toLowerCase()}(url, headers=headers, json=payload)\n`;
        } else {
          py += `payload = """${bodyRaw}"""\nresponse = requests.${method.toLowerCase()}(url, headers=headers, data=payload)\n`;
        }
      } else {
        py += `response = requests.${method.toLowerCase()}(url, headers=headers)\n`;
      }
      py += `print(response.status_code)\nprint(response.text)\n`;
      return py;
    }

    case 'php': {
      let php = `<?php\n$curl = curl_init();\n\ncurl_setopt_array($curl, array(\n  CURLOPT_URL => '${url}',\n  CURLOPT_RETURNTRANSFER => true,\n  CURLOPT_CUSTOMREQUEST => '${method}',\n`;
      if (headers.length > 0) {
        php += `  CURLOPT_HTTPHEADER => array(\n`;
        headers.forEach(([k, v]) => {
          php += `    '${k}: ${v}',\n`;
        });
        php += `  ),\n`;
      }
      if (bodyRaw && method !== 'GET') {
        php += `  CURLOPT_POSTFIELDS => '${bodyRaw.replace(/'/g, "\\'")}',\n`;
      }
      php += `));\n\n$response = curl_exec($curl);\ncurl_close($curl);\necho $response;\n`;
      return php;
    }

    case 'go': {
      let go = `package main\n\nimport (\n\t"fmt"\n\t"io"\n\t"net/http"\n`;
      if (bodyRaw && method !== 'GET') go += `\t"strings"\n`;
      go += `)\n\nfunc main() {\n\turl := "${url}"\n`;
      if (bodyRaw && method !== 'GET') {
        go += `\tpayload := strings.NewReader(\`${bodyRaw}\`)\n\treq, err := http.NewRequest("${method}", url, payload)\n`;
      } else {
        go += `\treq, err := http.NewRequest("${method}", url, nil)\n`;
      }
      go += `\tif err != nil {\n\t\tpanic(err)\n\t}\n\n`;
      headers.forEach(([k, v]) => {
        go += `\treq.Header.Add("${k}", "${v}")\n`;
      });
      go += `\n\tres, err := http.DefaultClient.Do(req)\n\tif err != nil {\n\t\tpanic(err)\n\t}\n\tdefer res.Body.Close()\n\n\tbody, _ := io.ReadAll(res.Body)\n\tfmt.Println(string(body))\n}\n`;
      return go;
    }

    default:
      return curlOf(req, vars, headers);
  }
}
