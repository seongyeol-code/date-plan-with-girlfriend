import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createPublicKey, randomBytes, verify } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import express from 'express';
import webpush from 'web-push';
import { FirestoreSimulator, PermissionDenied, SERVER_TIME, type Auth, type Doc, type Json } from '../rules-test/simulator';
import { DEFAULT_PREFS, type PushMessage } from '../src/utils/push';
import { firestore } from './firestore';
import { deviceIdOf, keysFrom } from './keys';
import { isPushEndpoint, pushRouter, webPushSender, type SendResult } from './push';

const rules = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const SECRET = 'test-secret-that-is-long-enough-0123456789';
const CRON_KEY = 'cron-key-that-is-long-enough-0123456789';
const who = (uid: string): Auth => ({ uid, token: { email_verified: true } });
const tokenOf = (uid: string) => ['x', Buffer.from(JSON.stringify({ sub: uid })).toString('base64url'), 'y'].join('.');

let db: FirestoreSimulator;
let sent: { endpoint: string; message: PushMessage; ttl: number }[] = [];
let answer: (endpoint: string) => SendResult = () => 'sent';
let asked: string[] = [];
let clock = Date.parse('2027-01-01T11:00:00Z');
/** 서버 계정: 규칙과 상관없이 읽는다. none은 Cloud Run 밖, denied는 계정은 있지만 권한이 없는 경우 */
let account: 'works' | 'none' | 'denied' = 'works';

/** Firestore REST를 규칙 시험용 해석기로 대신한다. 규칙이 막는 것은 여기서도 막힌다. */
const encode = (v: Json): unknown => {
  if (v === null) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return { integerValue: String(v) };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  if ('__ts' in v) return { timestampValue: new Date(v.__ts as number).toISOString() };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } };
};
const decode = (v: Record<string, never>): Json => {
  const [[kind, x]] = Object.entries(v) as [string, never][];
  if (kind === 'arrayValue') return ((x as { values?: never[] }).values ?? []).map(decode);
  if (kind === 'mapValue') return Object.fromEntries(Object.entries((x as { fields?: Record<string, never> }).fields ?? {}).map(([k, y]) => [k, decode(y)]));
  return kind === 'integerValue' ? Number(x) : x;
};
const fakeFetch = (async (input: string, init: RequestInit = {}) => {
  const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
  if (input.startsWith('http://metadata.google.internal/')) {
    if (account === 'none') throw new Error('not on Cloud Run');
    assert.equal(new Headers(init.headers).get('metadata-flavor'), 'Google');
    return reply(200, { access_token: 'server', expires_in: 0 });
  }
  const bearer = /^Bearer (.+)$/.exec(new Headers(init.headers).get('authorization') ?? '')?.[1];
  assert.ok(bearer, '로그인 없는 요청은 보내지 않는다');
  const admin = bearer === 'server';
  if (admin && account === 'denied') return reply(403, { error: { message: 'Missing or insufficient permissions.' } });
  const auth = admin ? null : who(JSON.parse(Buffer.from(bearer.split('.')[1], 'base64url').toString()).sub);
  const url = new URL(input);
  const path = decodeURIComponent(url.pathname.split('/documents')[1]).replace(/^\//, '');
  const raw = (id: string, data: Doc) => ({ name: `projects/p/databases/d/documents/x/${id}`, fields: (encode(data) as { mapValue: { fields: object } }).mapValue.fields });
  db.now = clock;
  try {
    if (path.endsWith(':runQuery')) {
      const { from, where, limit } = JSON.parse(String(init.body)).structuredQuery;
      const collection = [path.slice(0, -':runQuery'.length), from[0].collectionId].filter(Boolean).join('/');
      const filter: Doc = where ? { [where.fieldFilter.field.fieldPath]: decode(where.fieldFilter.value) } : {};
      const inside = [...db.docs].filter(([k]) => k.startsWith(`${collection}/`) && !k.slice(collection.length + 1).includes('/'));
      const docs = admin
        ? inside.map(([k, data]) => ({ id: k.split('/').pop() as string, data })).filter(({ data }) => Object.entries(filter).every(([k, v]) => data[k] === v))
        : db.list(auth, collection, filter);
      return reply(200, docs.length > 0 ? docs.slice(0, limit).map((d) => ({ document: raw(d.id, d.data), readTime: 'x' })) : [{ readTime: 'x' }]);
    }
    if (init.method === 'POST') {
      const [write] = JSON.parse(String(init.body)).writes;
      const data = decode({ mapValue: { fields: write.update.fields } } as never) as Doc;
      for (const t of write.updateTransforms) data[t.fieldPath] = SERVER_TIME;
      db.commit(auth, [{ type: 'set', path: write.update.name.split('/documents/')[1], data }]);
      return reply(200);
    }
    if (init.method === 'DELETE') {
      if (admin) db.docs.delete(path);
      else db.commit(auth, [{ type: 'delete', path }]);
      return reply(200);
    }
    const found = db.get(auth, path);
    return found ? reply(200, raw(path.split('/').pop() as string, found)) : reply(404);
  } catch (error) {
    if (error instanceof PermissionDenied) return reply(403);
    throw error;
  }
}) as unknown as typeof fetch;

async function start(secret: string | undefined, cronKey: string | undefined = CRON_KEY): Promise<string> {
  const app = express();
  app.use(express.json());
  app.use('/api/push', pushRouter({
    secret,
    cronKey,
    store: firestore('p', 'd', fakeFetch),
    isRegion: (key) => key === 'yeongdeungpo' || key === 'seongnam',
    forecast: async (region, date) => {
      asked.push(`${region} ${date}`);
      if (region !== 'seongnam') throw new Error('offline');
      return { temperature: Array(24).fill(2), chance: [], rain: [], snow: [], wind: [], code: [] };
    },
    send: async (to, message, ttl) => {
      sent.push({ endpoint: to.endpoint, message, ttl });
      return answer(to.endpoint);
    },
    now: () => clock,
  }));
  const server = http.createServer(app).listen(0);
  server.unref();
  await new Promise((resolve) => server.once('listening', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/push`;
}
const base = await start(SECRET);
const off = await start(undefined);
const noCron = await start(SECRET, 'too-short');

async function post(path: string, uid: string | null, body: object, root = base) {
  const headers = { 'content-type': 'application/json', connection: 'close', ...(uid ? { authorization: `Bearer ${tokenOf(uid)}` } : {}) };
  const response = await fetch(`${root}/${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: response.status, ...((await response.json()) as { sent?: number; due?: number; error?: string; why?: string; timed?: string }) };
}

const endpointOf = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}`;
const device = (name: string, more: object = {}) => ({
  coupleId: 'c1', region: 'yeongdeungpo', prefs: DEFAULT_PREFS,
  subscription: { endpoint: endpointOf(name), keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }, ...more,
});
/** cron-job.org처럼 부른다. at은 한국 시각 */
async function cron(slot: string, at?: string, { key = CRON_KEY, method = 'POST', root = base } = {}) {
  if (at) clock = Date.parse(`${at}+09:00`);
  const response = await fetch(`${root}/cron/${slot}`, { method, headers: { connection: 'close', ...(key ? { 'x-cron-key': key } : {}) } });
  return { status: response.status, ...((await response.json()) as { sent?: number; due?: number; error?: string; why?: string }) };
}
const put = (uid: string, path: string, data: Doc) => {
  db.now = clock;
  db.commit(who(uid), [{ type: 'set', path, data }]);
};
const comment = (uid: string, owner: string, more: Doc = {}): Doc => ({ entryId: 'd1', entryOwnerId: owner, authorId: uid, text: '또 가자', createdAt: SERVER_TIME, ...more });

beforeEach(() => {
  sent = [];
  asked = [];
  answer = () => 'sent';
  account = 'works';
  // 한 사람이 1분에 부를 수 있는 횟수에 걸리지 않게 시험마다 시간을 띄운다.
  clock += 10 * 60_000;
  db = new FirestoreSimulator(rules, clock);
  for (const uid of ['me', 'dubin', 'other']) {
    put(uid, `users/${uid}`, { ownerId: uid, displayName: uid, createdAt: SERVER_TIME, updatedAt: SERVER_TIME });
    put(uid, `users/${uid}/diaryEntries/d1`, {
      ownerId: uid, title: `${uid}의 서촌`, visitedDate: '2026-12-24', regionGroup: '서울', areaName: '서촌', weather: 'cold', setting: 'indoor',
      places: ['미술관'], rating: 5, memo: '', photoKey: 'seochon', createdAt: SERVER_TIME, updatedAt: SERVER_TIME,
    });
  }
  const couple = { members: ['me', 'dubin'], names: { me: '덩열', dubin: '두빈' }, status: 'active', inviteCode: 'ABCD2345', firstMetDate: '2025-08-20', createdAt: { __ts: 0 }, updatedAt: { __ts: 0 } };
  db.docs.set('couples/c1', couple);
  for (const uid of ['me', 'dubin']) db.docs.set(`users/${uid}/couple/main`, { ownerId: uid, coupleId: 'c1', updatedAt: { __ts: 0 } });
  db.docs.set('couples/old', { ...couple, status: 'ended', firstMetDate: '2025-08-20' });
  db.docs.set('couples/c2', { ...couple, members: ['other', 'x'], names: { other: '남', x: '남' } });
});

test('열쇠: 같은 비밀 값에서 늘 같은 열쇠가 나오고, 실제로 서명할 수 있다', () => {
  const a = keysFrom(SECRET);
  assert.deepEqual(a, keysFrom(SECRET));
  assert.notEqual(a.publicKey, keysFrom(`${SECRET}!`).publicKey);
  assert.equal(Buffer.from(a.publicKey, 'base64url').length, 65);
  assert.equal(Buffer.from(a.privateKey, 'base64url').length, 32);
  assert.ok(webpush.getVapidHeaders('https://fcm.googleapis.com', 'https://example.com', a.publicKey, a.privateKey, 'aes128gcm').Authorization);
});

test('PUSH_SECRET이 없으면 앱은 그대로이고 알림만 준비 중이라고 답한다', async () => {
  assert.equal((await fetch(`${off}/key`)).status, 503);
  assert.equal((await post('notify', 'me', { coupleId: 'c1', kind: 'comments', id: 'x' }, off)).error, 'unset');
  const { key } = (await (await fetch(`${base}/key`)).json()) as { key: string };
  assert.equal(key, keysFrom(SECRET).publicKey);
});

test('기기 등록: 이어진 두 사람만, 자기 이름으로만 한다', async () => {
  assert.equal((await post('device', 'me', device('a'))).status, 200);
  const saved = db.docs.get(`couples/c1/pushDevices/${deviceIdOf(endpointOf('a'))}`);
  assert.equal(saved?.ownerId, 'me');
  assert.equal((await post('device', null, device('b'))).status, 401);
  assert.equal((await post('device', 'other', device('b'))).status, 403);
  assert.equal((await post('device', 'me', device('b', { coupleId: 'c2' }))).status, 403);
  assert.equal((await post('device', 'me', device('b', { coupleId: '../x' }))).status, 400);
  assert.equal((await post('device', 'me', device('b', { region: 'busan' }))).status, 400);
  assert.equal((await post('device', 'me', { ...device('b'), subscription: { endpoint: 'https://10.0.0.1/x', keys: {} } })).status, 400);
  assert.equal([...db.docs.keys()].filter((k) => k.includes('/pushDevices/')).length, 1);
  db.docs.set('couples/c1', { ...(db.docs.get('couples/c1') as Doc), status: 'ended' });
  assert.equal((await post('device', 'me', device('b'))).status, 403);
});

test('서버 안쪽 주소로는 보내지 않는다', () => {
  for (const ok of ['https://fcm.googleapis.com/fcm/send/a:b', 'https://web.push.apple.com/QGuQyavXutnMH', 'https://updates.push.services.mozilla.com/wpush/v2/x']) assert.ok(isPushEndpoint(ok), ok);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/', 'https://[::1]/', 'https://localhost/', 'https://metadata.google.internal/', 'https://a.com:8080/', 'https://u:p@a.com/', 'https://2130706433/', '', `https://a.com/${'x'.repeat(1000)}`]) assert.ok(!isPushEndpoint(bad), bad);
});

test('댓글과 답글: 상대에게만, 고른 만큼만 보인다', async () => {
  await post('device', 'me', device('me'));
  await post('device', 'dubin', device('phone'));
  await post('device', 'dubin', device('tablet', { prefs: { ...DEFAULT_PREFS, showText: true } }));
  put('me', 'couples/c1/comments/m1', comment('me', 'dubin'));
  assert.equal((await post('notify', 'me', { coupleId: 'c1', kind: 'comments', id: 'm1' })).sent, 2);
  const by = Object.fromEntries(sent.map((s) => [s.endpoint, s.message]));
  assert.deepEqual([by[endpointOf('phone')].title, by[endpointOf('phone')].body], ['덩열이 댓글 남겻두', '댓글보셈']);
  assert.equal(by[endpointOf('tablet')].body, '또 가자');
  assert.equal(by[endpointOf('phone')].url, '#/entry/d1/comments');

  sent = [];
  put('dubin', 'couples/c1/comments/m2', comment('dubin', 'dubin', { replyTo: 'm1' }));
  await post('notify', 'dubin', { coupleId: 'c1', kind: 'comments', id: 'm2' });
  assert.deepEqual(sent.map((s) => [s.endpoint, s.message.title, s.message.body]), [[endpointOf('me'), '두빈이 답글 달앗두', '답글보셈']]);
});

test('알림은 방금 내가 남긴 것으로만 보낼 수 있다', async () => {
  await post('device', 'dubin', device('phone'));
  put('me', 'couples/c1/comments/m1', comment('me', 'dubin'));
  put('dubin', 'couples/c1/comments/m2', comment('dubin', 'dubin'));
  assert.equal((await post('notify', 'me', { coupleId: 'c1', kind: 'comments', id: 'm2' })).status, 409);
  assert.equal((await post('notify', 'me', { coupleId: 'c1', kind: 'comments', id: 'none' })).status, 409);
  assert.equal((await post('notify', 'other', { coupleId: 'c1', kind: 'comments', id: 'm1' })).status, 403);
  for (const kind of ['eve', 'after', 'showText', '__proto__', '']) {
    const r = await post('notify', 'me', { coupleId: 'c1', kind, id: 'm1' });
    assert.ok(r.status === 400 || r.sent === 0, kind);
  }
  clock += 11 * 60_000;
  assert.equal((await post('notify', 'me', { coupleId: 'c1', kind: 'comments', id: 'm1' })).status, 409);
  assert.equal(sent.length, 0);
});

test('이모지, 새 기록, 새 일정', async () => {
  await post('device', 'dubin', device('phone'));
  const mark = (owner: string, emoji: string): Doc => ({ entryId: 'd1', entryOwnerId: owner, authorId: 'me', emoji, createdAt: SERVER_TIME });
  put('me', 'couples/c1/reactions/d1_me_1f60d', mark('dubin', '1f60d'));
  await post('notify', 'me', { coupleId: 'c1', kind: 'reactions', id: 'd1_me_1f60d' });
  put('me', 'couples/c1/reactions/d1_me_1f525', mark('me', '1f525')); // 내 기록에 내가 단 것
  await post('notify', 'me', { coupleId: 'c1', kind: 'reactions', id: 'd1_me_1f525' });
  await post('notify', 'me', { coupleId: 'c1', kind: 'entries', id: 'd1' });
  put('me', 'couples/c1/plans/p1', {
    courseId: 'c', date: '2027-01-02', title: '서촌 전시', regionGroup: '서울', areaName: '서촌', setting: 'indoor', photoKey: 'seochon', duration: '', tip: '', stops: [], createdBy: 'me', updatedAt: SERVER_TIME,
  });
  await post('notify', 'me', { coupleId: 'c1', kind: 'plans', id: 'p1' });
  assert.deepEqual(sent.map((s) => [s.message.title, s.message.body]), [
    ['덩열이 😍 달앗두', 'dubin의 서촌'],
    ['덩열이 새 기록 남겻두', 'me의 서촌'],
    ['덩열이 데이트 잡앗두 !', '1월 2일 토요일, 서촌 전시'],
  ]);
});

test('끈 종류는 보내지 않고, 사라진 기기는 목록에서 뺀다', async () => {
  await post('device', 'dubin', device('quiet', { prefs: { ...DEFAULT_PREFS, comments: false } }));
  await post('device', 'dubin', device('gone'));
  answer = (e) => (e.endsWith('gone') ? 'gone' : 'sent');
  put('me', 'couples/c1/comments/m1', comment('me', 'dubin'));
  assert.equal((await post('notify', 'me', { coupleId: 'c1', kind: 'comments', id: 'm1' })).sent, 0);
  assert.deepEqual(sent.map((s) => s.endpoint), [endpointOf('gone')]);
  assert.deepEqual([...db.docs.values()].filter((d) => 'endpoint' in d).map((d) => d.endpoint), [endpointOf('quiet')]);
  assert.equal((await post('off', 'other', { coupleId: 'c1', endpoint: endpointOf('quiet') })).status, 403);
  await post('off', 'dubin', { coupleId: 'c1', endpoint: endpointOf('quiet') });
  assert.equal([...db.docs.keys()].filter((k) => k.includes('/pushDevices/')).length, 0);
});

const plan = (date: string): Doc => ({
  courseId: 'c', date, title: '서촌 전시', regionGroup: '서울', areaName: '서촌', setting: 'indoor', photoKey: 'seochon', duration: '', tip: '', stops: [], createdBy: 'me', updatedAt: SERVER_TIME,
});

test('시간 맞춰 오는 알림: 전날은 사는 곳 날씨로, 기록한 날은 건너뛴다', async () => {
  await post('device', 'me', device('me'));
  await post('device', 'dubin', device('phone', { region: 'seongnam' }));
  await post('device', 'dubin', device('tablet', { region: 'seongnam', prefs: { ...DEFAULT_PREFS, eve: false } }));
  put('me', 'couples/c1/plans/p1', plan('2027-02-06'));

  assert.equal((await cron('eve', '2027-02-04T20:00:00')).due, 0);
  assert.equal((await cron('eve', '2027-02-05T20:00:03')).sent, 2);
  assert.deepEqual(asked.sort(), ['seongnam 2027-02-06', 'yeongdeungpo 2027-02-06']);
  assert.deepEqual(sent.map((s) => [s.endpoint, s.message.body]).sort(), [[endpointOf('me'), '일찍 자고 내일 보삼😴'], [endpointOf('phone'), '2°니까 따뜻하게 입으삼']]);
  assert.ok(sent.every((s) => s.message.url === '#/plan/p1'));
  const again = await cron('eve', '2027-02-05T20:07:00'); // 두 번 불러도 한 번만 간다
  assert.deepEqual([again.sent, again.why], [0, '데이트 전날 알림은 이미 보냈어요.']);
  assert.equal(sent.length, 2);

  sent = [];
  assert.equal((await cron('after', '2027-02-06T23:00:00')).sent, 3);
  assert.ok(sent.every((s) => s.message.url.includes('p1')));
  put('me', 'couples/c1/plans/p2', { ...plan('2027-02-08'), courseId: 'c2' });
  const entry = db.docs.get('users/dubin/diaryEntries/d1') as Doc;
  db.docs.set('users/dubin/diaryEntries/d2', { ...entry, visitedDate: '2027-02-08' });
  assert.equal((await cron('after', '2027-02-08T23:00:00')).due, 0);
});

test('기념일은 밤 12시가 되는 날의 것을, 몇 초 먼저 불려도 한 번만 보낸다', async () => {
  await post('device', 'me', device('me'));
  // 2025-08-20부터 500일째는 2027-01-01
  assert.equal((await cron('anniversary', '2026-12-31T00:00:10')).due, 0);
  assert.equal((await cron('anniversary', '2026-12-31T23:59:57')).sent, 1);
  assert.deepEqual([sent[0].message.title, sent[0].message.body], ['김덩열 육아 500일 째 💀', '고생했다 나 자신']);
  assert.equal((await cron('anniversary', '2027-01-01T00:00:01')).sent, 0);
  assert.equal((await cron('anniversary', '2027-01-02T00:00:00')).due, 0);
  assert.equal(sent.length, 1);
});

test('정각보다 조금 먼저 불려도 그 시각의 알림이 가고, 많이 늦으면 보내지 않는다', async () => {
  await post('device', 'me', device('me'));
  for (const [slot, day, times] of [
    ['eve', '2027-03-05', [['19:54:00', 0], ['19:59:57', 1]]],
    ['eve', '2027-03-12', [['22:54:00', 1]]],
    ['eve', '2027-03-19', [['22:56:00', 0]]],
    ['after', '2027-03-06', [['22:54:00', 0], ['22:59:58', 1]]],
    ['after', '2027-03-13', [['23:54:00', 1]]],
  ] as [string, string, [string, number][]][]) {
    for (const d of ['2027-03-06', '2027-03-13', '2027-03-20']) db.docs.set(`couples/c1/plans/${d}`, plan(d));
    for (const [time, count] of times) assert.equal((await cron(slot, `${day}T${time}`)).sent, count, `${slot} ${day} ${time}`);
  }
});

test('낮에 시험 삼아 부르면 연결만 확인하고, 저녁 알림은 그대로 간다', async () => {
  await post('device', 'me', device('me'));
  await post('device', 'dubin', device('phone'));
  put('me', 'couples/c1/plans/p1', plan('2027-04-02'));
  const tried = await cron('eve', '2027-04-01T15:00:00');
  assert.deepEqual([tried.status, tried.sent, tried.due], [200, 0, 2]);
  assert.equal(tried.why, '연결됐어요. 알림을 켠 휴대폰은 2대예요. 지금은 보내지 않고 저녁 8시에 보내요. 지금까지 정해진 데이트 전날 알림은 2개예요.');
  assert.equal(sent.length + asked.length, 0);
  assert.equal((await cron('eve', '2027-04-01T20:00:00', { method: 'GET' })).sent, 2);
  // 기념일은 다가오는 밤 12시의 것을 알려준다: 2025-08-20부터 600일째는 2027-04-11
  assert.equal((await cron('anniversary', '2027-04-10T15:00:00')).due, 2);
  assert.equal((await cron('anniversary', '2027-04-11T15:00:00')).due, 0);
});

test('예약 실행은 열쇠가 맞아야 하고, 정해진 세 가지만 부를 수 있다', async () => {
  for (const key of ['', 'x', SECRET, `${CRON_KEY}x`]) assert.equal((await cron('eve', '2027-05-01T20:00:00', { key })).error, 'cron-key');
  for (const slot of ['test', 'constructor', '__proto__', 'EVE']) assert.equal((await cron(slot)).status, 404, slot);
  assert.equal((await fetch(`${base}/run`, { method: 'POST' })).status, 404);
  for (const key of ['', 'too-short', CRON_KEY]) {
    const unset = await cron('eve', undefined, { key, root: noCron });
    assert.deepEqual([unset.status, unset.why], [503, 'AI Studio의 Secrets에 CRON_KEY가 없거나 32글자보다 짧아요.']);
  }
  assert.equal((await cron('eve', undefined, { root: off })).error, 'unset');
});

test('연결을 끊으면 휴대폰이 목록에 남아 있어도 보내지 않는다', async () => {
  await post('device', 'me', device('me'));
  await post('device', 'dubin', device('phone'));
  put('me', 'couples/c1/plans/p1', plan('2027-03-02'));
  put('me', 'couples/c1/comments/m1', comment('me', 'dubin'));
  db.docs.set('couples/c1', { ...(db.docs.get('couples/c1') as Doc), status: 'ended' });
  assert.equal((await post('notify', 'me', { coupleId: 'c1', kind: 'comments', id: 'm1' })).status, 403);
  const tried = await cron('eve', '2027-03-01T20:00:00');
  assert.deepEqual([tried.status, tried.due], [200, 0]);
  assert.equal(sent.length, 0);
});

test('시험 알림은 내 기기 하나에만 간다', async () => {
  await post('device', 'me', device('me'));
  await post('device', 'dubin', device('phone'));
  assert.equal((await post('test', 'me', { coupleId: 'c1', endpoint: endpointOf('phone') })).error, 'not-registered');
  assert.equal((await post('test', 'me', { coupleId: 'c1', endpoint: endpointOf('me') })).sent, 1);
  assert.deepEqual(sent.map((s) => s.endpoint), [endpointOf('me')]);
});

test('보내지 못하면 이유를 알려주고, 서버만 아는 주소는 이유에서 지운다', async () => {
  await post('device', 'me', device('me'));
  answer = () => ({ failed: 'fcm.googleapis.com 403 wrong key' });
  const failed = await post('test', 'me', { coupleId: 'c1', endpoint: endpointOf('me') });
  assert.deepEqual([failed.error, failed.why], ['not-sent', 'fcm.googleapis.com 403 wrong key']);
  put('me', 'couples/c1/plans/p1', plan('2027-06-02'));
  const timed = await cron('eve', '2027-06-01T20:00:00');
  assert.deepEqual([timed.status, timed.why], [424, 'fcm.googleapis.com 403 wrong key']);
  account = 'denied';
  const denied = await cron('eve', '2027-06-01T15:00:00');
  assert.deepEqual([denied.status, denied.error, denied.why], [403, 'denied', 'Firestore 403 Missing or insufficient permissions.']);
});

test('서버 계정이 없어도 바로 오는 알림은 가고, 시험할 때 시간 맞춰 오는 알림의 상태를 알려준다', async () => {
  await post('device', 'me', device('me'));
  await post('device', 'dubin', device('phone'));
  const check = () => post('test', 'me', { coupleId: 'c1', endpoint: endpointOf('me') });
  assert.deepEqual(await check(), { status: 200, sent: 1 });
  account = 'denied';
  assert.deepEqual(await check(), { status: 200, sent: 1, timed: 'Firestore 403 Missing or insufficient permissions.' });
  assert.equal((await post('test', 'me', { coupleId: 'c1', endpoint: endpointOf('me') }, noCron)).timed, 'AI Studio의 Secrets에 CRON_KEY가 없거나 32글자보다 짧아요.');
  account = 'none';
  assert.deepEqual(await check(), { status: 200, sent: 1, timed: 'Firestore 403 no server account' });
  put('me', 'couples/c1/comments/m1', comment('me', 'dubin'));
  assert.equal((await post('notify', 'me', { coupleId: 'c1', kind: 'comments', id: 'm1' })).sent, 1);
});

test('실제로 보내는 내용을 휴대폰이 풀 수 있고, 서명이 맞다', async () => {
  const ece = createRequire(createRequire(import.meta.url).resolve('web-push'))('http_ece');
  const phone = createECDH('prime256v1');
  phone.generateKeys();
  const auth = randomBytes(16).toString('base64url');
  const keys = keysFrom(SECRET);
  let request: Request | null = null;
  let reply = new Response(null, { status: 201 });
  const sender = webPushSender(keys.publicKey, keys.privateKey, (async (url: string, init: RequestInit) => {
    request = new Request(url, init);
    return reply;
  }) as typeof fetch);
  const to = { endpoint: endpointOf('real'), keys: { p256dh: phone.getPublicKey('base64url'), auth } };
  const message = { title: '두빈이 댓글 남겻두', body: '댓글보셈', url: '#/us', tag: 'a' };

  assert.equal(await sender(to, message, 60), 'sent');
  const got = request as unknown as Request;
  assert.deepEqual([got.url, got.method, got.headers.get('ttl'), got.headers.get('urgency'), got.headers.get('content-encoding')], [to.endpoint, 'POST', '60', 'high', 'aes128gcm']);
  const plain = ece.decrypt(Buffer.from(await got.arrayBuffer()), { version: 'aes128gcm', privateKey: phone, authSecret: auth });
  assert.deepEqual(JSON.parse(plain.toString()), message);
  const [, jwt, k] = /t=([^,]+), ?k=(.+)/.exec(got.headers.get('authorization') ?? '') ?? [];
  assert.equal(k, keys.publicKey);
  const [head, claims, signature] = jwt.split('.');
  const point = Buffer.from(k, 'base64url');
  const key = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } });
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
  const { aud, sub, exp } = JSON.parse(Buffer.from(claims, 'base64url').toString());
  assert.equal(aud, 'https://fcm.googleapis.com');
  assert.match(sub, /^https:\/\/[^/]+$/);
  assert.ok(exp > Date.now() / 1_000 && exp < Date.now() / 1_000 + 86_400);

  reply = new Response('gone', { status: 410 });
  assert.equal(await sender(to, message, 60), 'gone');
  reply = new Response('the VAPID\n credentials do not match', { status: 403 });
  assert.deepEqual(await sender(to, message, 60), { failed: 'fcm.googleapis.com 403 the VAPID credentials do not match' });
});

test('한 사람이 1분에 너무 많이 부르면 잠깐 막는다', async () => {
  const results = [];
  for (let i = 0; i < 45; i += 1) results.push((await post('notify', 'me', { coupleId: 'c1', kind: 'comments', id: 'x' })).status);
  assert.equal(results.filter((s) => s === 429).length, 5);
});
