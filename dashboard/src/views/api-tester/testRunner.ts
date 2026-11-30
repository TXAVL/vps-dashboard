// ZenPanel - API Tester: chạy script Tests kiểu Postman (pm.test / pm.expect / pm.response / pm.environment)
// Script chạy trong trình duyệt của chính quản trị viên, chỉ đọc response đã nhận về.

export interface TestResponse {
  status: number;
  statusText: string;
  ms: number;
  size: number;
  headers: [string, string][];
  body: string;
  encoding: 'text' | 'base64';
}

export interface TestResult {
  name: string;
  passed: boolean;
  error: string | null;
}

export interface TestRunOutput {
  results: TestResult[];
  /** Biến môi trường script đã set (pm.environment.set) */
  envChanges: Record<string, string>;
  /** Biến môi trường script đã unset */
  envUnsets: string[];
  logs: string[];
  /** Lỗi cú pháp / lỗi ngoài pm.test */
  scriptError: string | null;
}

class AssertionError extends Error {}

const show = (v: unknown): string => {
  try {
    return typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
};

const deepEqual = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a as object);
  const kb = Object.keys(b as object);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
};

const typeOf = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

/** Bản rút gọn của chai expect: đủ cho các mẫu test Postman phổ biến */
function expect(actual: unknown) {
  let negate = false;
  const check = (ok: boolean, msg: string) => {
    if (ok === negate) throw new AssertionError(negate ? msg.replace('expected', 'expected NOT') : msg);
  };
  const api = {
    get to() { return api; },
    get be() { return api; },
    get been() { return api; },
    get is() { return api; },
    get that() { return api; },
    get and() { return api; },
    get have() { return api; },
    get has() { return api; },
    get deep() { return api; },
    get not() { negate = !negate; return api; },
    get ok() { check(Boolean(actual), `expected ${show(actual)} to be truthy`); return api; },
    get true() { check(actual === true, `expected ${show(actual)} to be true`); return api; },
    get false() { check(actual === false, `expected ${show(actual)} to be false`); return api; },
    get null() { check(actual === null, `expected ${show(actual)} to be null`); return api; },
    get undefined() { check(actual === undefined, `expected ${show(actual)} to be undefined`); return api; },
    get exist() { check(actual !== null && actual !== undefined, `expected value to exist`); return api; },
    get empty() {
      const len = typeof actual === 'string' || Array.isArray(actual) ? actual.length : actual && typeof actual === 'object' ? Object.keys(actual).length : 0;
      check(len === 0, `expected ${show(actual)} to be empty`);
      return api;
    },
    equal(v: unknown) { check(Object.is(actual, v), `expected ${show(actual)} to equal ${show(v)}`); return api; },
    equals(v: unknown) { return api.equal(v); },
    eq(v: unknown) { return api.equal(v); },
    eql(v: unknown) { check(deepEqual(actual, v), `expected ${show(actual)} to deeply equal ${show(v)}`); return api; },
    above(n: number) { check(Number(actual) > n, `expected ${show(actual)} to be above ${n}`); return api; },
    gt(n: number) { return api.above(n); },
    below(n: number) { check(Number(actual) < n, `expected ${show(actual)} to be below ${n}`); return api; },
    lt(n: number) { return api.below(n); },
    least(n: number) { check(Number(actual) >= n, `expected ${show(actual)} to be at least ${n}`); return api; },
    most(n: number) { check(Number(actual) <= n, `expected ${show(actual)} to be at most ${n}`); return api; },
    within(a: number, b: number) { const n = Number(actual); check(n >= a && n <= b, `expected ${show(actual)} to be within ${a}..${b}`); return api; },
    oneOf(list: unknown[]) { check(list.some((x) => deepEqual(x, actual)), `expected ${show(actual)} to be one of ${show(list)}`); return api; },
    a(type: string) { check(typeOf(actual) === type.toLowerCase(), `expected ${show(actual)} to be a ${type}`); return api; },
    an(type: string) { return api.a(type); },
    include(v: unknown) {
      const ok = typeof actual === 'string' ? actual.includes(String(v)) : Array.isArray(actual) ? actual.some((x) => deepEqual(x, v)) : false;
      check(ok, `expected ${show(actual)} to include ${show(v)}`);
      return api;
    },
    contain(v: unknown) { return api.include(v); },
    match(re: RegExp) { check(re.test(String(actual)), `expected ${show(actual)} to match ${re}`); return api; },
    property(name: string, value?: unknown) {
      const has = actual !== null && typeof actual === 'object' && name in (actual as object);
      check(has, `expected ${show(actual)} to have property "${name}"`);
      if (arguments.length > 1) check(deepEqual((actual as Record<string, unknown>)[name], value), `expected property "${name}" to equal ${show(value)}`);
      return api;
    },
    lengthOf(n: number) {
      const len = (actual as { length?: number } | null)?.length;
      check(len === n, `expected length ${len} to equal ${n}`);
      return api;
    },
    keys(...names: (string | string[])[]) {
      const flat = names.flat();
      const has = actual !== null && typeof actual === 'object' && flat.every((k) => k in (actual as object));
      check(has, `expected ${show(actual)} to have keys ${show(flat)}`);
      return api;
    },
    status(code: number) {
      const s = (actual as { code?: number } | null)?.code;
      check(s === code, `expected response status ${s} to be ${code}`);
      return api;
    },
    header(name: string, value?: string) {
      const h = (actual as { headers?: { get: (k: string) => string | undefined } } | null)?.headers?.get(name);
      check(h !== undefined && (value === undefined || h === value), `expected response to have header "${name}"${value !== undefined ? ` = ${show(value)}` : ''}`);
      return api;
    },
    jsonBody(path?: string) {
      let parsed: unknown;
      try { parsed = (actual as { json: () => unknown }).json(); } catch { parsed = undefined; }
      if (path) parsed = path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), parsed);
      check(parsed !== undefined, `expected response JSON${path ? ` at "${path}"` : ''} to exist`);
      return api;
    },
  };
  return api;
}

export function runTests(script: string, res: TestResponse, env: Record<string, string>): TestRunOutput {
  const out: TestRunOutput = { results: [], envChanges: {}, envUnsets: [], logs: [], scriptError: null };
  if (!script.trim()) return out;

  const text = res.encoding === 'base64' ? '' : res.body;
  let jsonCache: { v: unknown } | null = null;
  const headerMap = new Map(res.headers.map(([k, v]) => [k.toLowerCase(), v]));
  const vars = { ...env };

  const response = {
    code: res.status,
    status: res.statusText,
    responseTime: res.ms,
    responseSize: res.size,
    headers: {
      get: (k: string) => headerMap.get(k.toLowerCase()),
      has: (k: string) => headerMap.has(k.toLowerCase()),
      toObject: () => Object.fromEntries(headerMap),
    },
    text: () => text,
    json: () => {
      if (!jsonCache) jsonCache = { v: JSON.parse(text) };
      return jsonCache.v;
    },
  };
  Object.defineProperty(response, 'to', { get: () => expect(response).to });

  const environment = {
    get: (k: string) => vars[k],
    set: (k: string, v: unknown) => {
      vars[k] = String(v);
      out.envChanges[k] = String(v);
      out.envUnsets = out.envUnsets.filter((x) => x !== k);
    },
    unset: (k: string) => {
      delete vars[k];
      delete out.envChanges[k];
      if (!out.envUnsets.includes(k)) out.envUnsets.push(k);
    },
    has: (k: string) => k in vars,
  };

  const pm = {
    test: (name: string, fn: () => void) => {
      try {
        fn();
        out.results.push({ name: String(name), passed: true, error: null });
      } catch (err) {
        out.results.push({ name: String(name), passed: false, error: (err as Error)?.message ?? String(err) });
      }
    },
    expect,
    response,
    environment,
    variables: { get: environment.get, set: environment.set, has: environment.has },
    collectionVariables: environment,
  };
  const consoleProxy = {
    log: (...a: unknown[]) => out.logs.push(a.map((x) => (typeof x === 'string' ? x : show(x))).join(' ')),
  };

  try {
    const fn = new Function('pm', 'console', `"use strict";\n${script}`) as (p: typeof pm, c: typeof consoleProxy) => void;
    fn(pm, consoleProxy);
  } catch (err) {
    out.scriptError = (err as Error)?.message ?? String(err);
  }
  return out;
}

export const TEST_SNIPPETS: { label: string; code: string }[] = [
  { label: 'Status 200', code: `pm.test("Status là 200", () => {\n  pm.response.to.have.status(200);\n});` },
  { label: 'Thời gian < 1s', code: `pm.test("Phản hồi dưới 1000ms", () => {\n  pm.expect(pm.response.responseTime).to.be.below(1000);\n});` },
  { label: 'Body là JSON', code: `pm.test("Body là JSON hợp lệ", () => {\n  pm.expect(pm.response.json()).to.be.an("object");\n});` },
  { label: 'Có field', code: `pm.test("Có trường id", () => {\n  pm.expect(pm.response.json()).to.have.property("id");\n});` },
  { label: 'Body chứa chuỗi', code: `pm.test("Body chứa 'ok'", () => {\n  pm.expect(pm.response.text()).to.include("ok");\n});` },
  { label: 'Header Content-Type', code: `pm.test("Content-Type là JSON", () => {\n  pm.expect(pm.response.headers.get("content-type")).to.include("application/json");\n});` },
  { label: 'Lưu biến từ JSON', code: `// Lưu token từ response vào môi trường đang chọn\nconst data = pm.response.json();\npm.environment.set("token", data.token);` },
];
