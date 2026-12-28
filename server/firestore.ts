/**
 * Firestore REST API를 부르는 작은 도구. 관리자 권한을 쓰지 않는다.
 * 사용자가 보낸 로그인 토큰을 그대로 넘기므로, 무엇을 읽고 쓸 수 있는지는 firestore.rules가 정한다.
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
  constructor(readonly status: number) {
    super(`Firestore ${status}`);
  }
}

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

  async function call(url: string, token: string | null, init: RequestInit = {}): Promise<Response> {
    const response = await fetcher(url, {
      ...init,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok && response.status !== 404) throw new FirestoreError(response.status);
    return response;
  }

  return {
    async get(path: string, token: string | null): Promise<Fields | null> {
      const response = await call(at(path), token);
      return response.status === 404 ? null : read((await response.json()) as RawDoc).data;
    },

    async list(path: string, token: string | null): Promise<StoredDoc[]> {
      const found: StoredDoc[] = [];
      let page = '';
      do {
        const response = await call(`${at(path)}?pageSize=300${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`, token);
        if (response.status === 404) return found;
        const body = (await response.json()) as { documents?: RawDoc[]; nextPageToken?: string };
        found.push(...(body.documents ?? []).map(read));
        page = body.nextPageToken ?? '';
      } while (page);
      return found;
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
