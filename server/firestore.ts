/**
 * Firestore REST API를 부르는 작은 도구.
 * 사용자가 보낸 로그인 토큰을 그대로 넘기므로, 무엇을 읽고 쓸 수 있는지는 firestore.rules가 정한다.
 * 로그인한 사람이 없는 예약 실행만 토큰 자리에 null을 넣는다. 그때는 이 서버(Cloud Run)에 주어진 계정으로 읽는다.
 */
export type Plain = null | boolean | number | string | Plain[] | { [key: string]: Plain };
export type Fields = { [key: string]: Plain };
export interface StoredDoc {
  id: string;
  data: Fields;
}

type Value =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { timestampValue: string }
  | { arrayValue: { values?: Value[] } }
  | { mapValue: { fields?: Record<string, Value> } };

interface RawDoc {
  name: string;
  fields?: Record<string, Value>;
}

export class FirestoreError extends Error {
  constructor(
    readonly status: number,
    detail = '',
  ) {
    super(`Firestore ${status} ${detail}`.trim());
  }
}

const SERVER_TOKEN = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';

function encode(value: Plain): Value {
  if (value === null) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  return { mapValue: { fields: encodeAll(value) } };
}

const encodeAll = (data: Fields) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, encode(v)]));

/** 시각은 밀리초로 바꿔 준다. */
function decode(value: Value): Plain {
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('stringValue' in value) return value.stringValue;
  if ('timestampValue' in value) return Date.parse(value.timestampValue);
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(decode);
  if ('mapValue' in value) return decodeAll(value.mapValue.fields);
  return null;
}

const decodeAll = (fields: Record<string, Value> = {}): Fields =>
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decode(v)]));

const read = (doc: RawDoc): StoredDoc => ({ id: decodeURIComponent(doc.name.split('/').pop() ?? ''), data: decodeAll(doc.fields) });

export function firestore(projectId: string, databaseId: string, fetcher: typeof fetch = fetch) {
  const root = `projects/${projectId}/databases/${databaseId}/documents`;
  const base = 'https://firestore.googleapis.com/v1';
  const at = (path: string) => `${base}/${root}/${path.split('/').map(encodeURIComponent).join('/')}`;

  let server: { token: string; until: number } | null = null;
  /** Cloud Run이 이 서버에 준 계정의 토큰. 다른 곳에서 돌면 null */
  async function serverToken(): Promise<string | null> {
    if (server && server.until > Date.now()) return server.token;
    const response = await fetcher(SERVER_TOKEN, { headers: { 'metadata-flavor': 'Google' }, signal: AbortSignal.timeout(2_000) }).catch(() => null);
    const { access_token: token, expires_in: seconds } = ((await response?.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    if (!response?.ok || typeof token !== 'string') return null;
    server = { token, until: Date.now() + (Number(seconds) || 0) * 1_000 - 60_000 };
    return token;
  }

  async function call(url: string, token: string | null, init: RequestInit = {}): Promise<Response> {
    const bearer = token ?? (await serverToken());
    if (!bearer) throw new FirestoreError(403, 'no server account');
    const response = await fetcher(url, {
      ...init,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok || response.status === 404) return response;
    const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new FirestoreError(response.status, body?.error?.message);
  }

  return {
    async get(path: string, token: string | null): Promise<Fields | null> {
      const response = await call(at(path), token);
      return response.status === 404 ? null : read((await response.json()) as RawDoc).data;
    },

    /** 앱 화면이 쓰는 것과 같은 조회. where는 [항목, 값]이 같은 것만 고른다. */
    async list(path: string, token: string | null, where?: [string, Plain], limit = 300): Promise<StoredDoc[]> {
      const parts = path.split('/');
      const collectionId = parts.pop();
      const parent = [root, ...parts.map(encodeURIComponent)].join('/');
      const filter = where && { where: { fieldFilter: { field: { fieldPath: where[0] }, op: 'EQUAL', value: encode(where[1]) } } };
      const response = await call(`${base}/${parent}:runQuery`, token, {
        method: 'POST',
        body: JSON.stringify({ structuredQuery: { from: [{ collectionId }], ...filter, limit } }),
      });
      if (!response.ok) throw new FirestoreError(response.status);
      const rows = (await response.json()) as { document?: RawDoc }[];
      return rows.flatMap(({ document }) => (document ? [read(document)] : []));
    },

    /** 문서를 통째로 바꾸고 updatedAt에 서버 시각을 적는다. */
    async set(path: string, data: Fields, token: string | null): Promise<void> {
      const response = await call(`${base}/${root}:commit`, token, {
        method: 'POST',
        body: JSON.stringify({
          writes: [
            {
              update: { name: `${root}/${path}`, fields: encodeAll(data) },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
        }),
      });
      if (!response.ok) throw new FirestoreError(response.status);
    },

    async remove(path: string, token: string | null): Promise<void> {
      await call(at(path), token, { method: 'DELETE' });
    },
  };
}

export type Firestore = ReturnType<typeof firestore>;
