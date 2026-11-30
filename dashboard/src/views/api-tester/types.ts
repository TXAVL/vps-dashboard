// ZenPanel - API Tester (types)
import type { TestRunOutput } from './testRunner';

export interface KeyValue {
  key: string;
  value: string;
  enabled: boolean;
}

export interface RequestDef {
  id: string;
  name: string;
  method: string;
  url: string;
  params: KeyValue[];
  headers: KeyValue[];
  auth: { type: 'none' | 'bearer' | 'basic' | 'apikey'; token?: string; username?: string; password?: string; key?: string; value?: string; in?: 'header' | 'query' };
  body: { mode: 'none' | 'raw' | 'json' | 'text' | 'urlencoded' | 'form' | 'binary'; rawType?: 'json' | 'text' | 'javascript' | 'html' | 'xml'; raw: string; form: KeyValue[] };
  /** Script Tests kiểu Postman, chạy sau khi nhận response */
  tests?: string;
}

export interface Workspace {
  collections: { id: string; name: string; requests: RequestDef[] }[];
  environments: { id: string; name: string; vars: KeyValue[] }[];
  activeEnv: string | null;
  history: (RequestDef & { at: string; status: number; ms: number })[];
}

export interface SendResult {
  status: number;
  statusText: string;
  ms: number;
  size: number;
  headers: [string, string][];
  body: string;
  encoding: 'text' | 'base64';
  truncated: boolean;
  url: string;
}

export interface OpenTab {
  key: string;
  request: RequestDef;
  /** Vị trí trong collection (để Lưu ghi đè) */
  source: { collectionId: string; requestId: string } | null;
  dirty: boolean;
  response: SendResult | null;
  error: string | null;
  sending: boolean;
  testRun?: TestRunOutput | null;
}
