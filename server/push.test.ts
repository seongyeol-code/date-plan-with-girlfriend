import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import webpush from 'web-push';
import { FirestoreSimulator, PermissionDenied, SERVER_TIME, type Auth, type Doc, type Json } from '../rules-test/simulator';
import { DEFAULT_PREFS, type PushMessage } from '../src/utils/push';
import { firestore } from './firestore';
import { deviceIdOf, keysFrom, signRun } from './keys';
import { isPushEndpoint, pushRouter, type SendResult } from './push';

const rules = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const SECRET = 'test-secret-that-is-long-enough-0123456789';
const room = keysFrom(SECRET).room;
const who = (uid: string): Auth => ({ uid, token: { email_verified: true } });
const tokenOf = (uid: string) => ['x', Buffer.from(JSON.stringify({ sub: uid })).toString('base64url'), 'y'].join('.');

let db: FirestoreSimulator;
let sent: { endpoint: string; message: PushMessage; ttl: number }[] = [];
let answer: (endpoint: string) => SendResult = () => 'sent';
let asked: string[] = [];
let clock = Date.parse('2027-01-01T11:00:00Z');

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
  const bearer = /^Bearer (.+)$/.exec(new Headers(init.headers).get('authorization') ?? '')?.[1];
  const auth = bearer ? who(JSON.parse(Buffer.from(bearer.split('.')[1], 'base64url').toString()).sub) : null;
  const url = new URL(input);
  const path = decodeURIComponent(url.pathname.split('/documents')[1]).replace(/^\//, '');
  const raw = (id: string, data: Doc) => ({ name: `projects/p/databases/d/documents/x/${id}`, fields: (encode(data) as { mapValue: { fields: object } }).mapValue.fields });
  db.now = clock;
  try {
    if (init.method === 'POST') {
      const [write] = JSON.parse(String(init.body)).writes;
      const data = decode({ mapValue: { fields: write.update.fields } } as never) as Doc;
      for (const t of write.updateTransforms) data[t.fieldPath] = SERVER_TIME;
      db.commit(auth, [{ type: 'set', path: write.update.name.split('/documents/')[1], data }]);
      return reply(200);
    }
    if (init.method === 'DELETE') {
      db.commit(auth, [{ type: 'delete', path }]);
      return reply(200);
    }
    if (path.split('/').length % 2 === 1) return reply(200, { documents: db.list(auth, path).map((d) => raw(d.id, d.data)) });
    const found = db.get(auth, path);
    return found ? reply(200, raw(path.split('/').pop() as string, found)) : reply(404);
  } catch (error) {
    if (error instanceof PermissionDenied) return reply(403);
    throw error;
  }
}) as unknown as typeof fetch;

async function start(secret: string | undefined): Promise<string> {
  const app = express();
  app.use(express.json());
  app.use('/api/push', pushRouter({
    secret,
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

async function post(path: string, uid: string | null, body: object, root = base) {
  const headers = { 'content-type': 'application/json', connection: 'close', ...(uid ? { authorization: `Bearer ${tokenOf(uid)}` } : {}) };
  const response = await fetch(`${root}/${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: response.status, ...((await response.json()) as { sent?: number; due?: number; error?: string }) };
}

const endpointOf = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}`;
const device = (name: string, more: object = {}) => ({
  coupleId: 'c1', region: 'yeongdeungpo', prefs: DEFAULT_PREFS,
  subscription: { endpoint: endpointOf(name), keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }, ...more,
});
const run = (slot: string, date: string, more: object = {}) => {
  const at = Math.floor(clock / 1_000);
  return post('run', null, { slot, date, at, sig: signRun(SECRET, slot, date, at), ...more });
};
const put = (uid: string, path: string, data: Doc) => {
  db.now = clock;
  db.commit(who(uid), [{ type: 'set', path, data }]);
};
const comment = (uid: string, owner: string, more: Doc = {}): Doc => ({ entryId: 'd1', entryOwnerId: owner, authorId: uid, text: '또 가자', createdAt: SERVER_TIME, ...more });

beforeEach(() => {
  sent = [];
  asked = [];
  answer = () => 'sent';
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
  db.docs.set('couples/c2', { ...couple, members: ['other', 'x'], names: { other: '남', x: '남' } });
});

test('열쇠: 같은 비밀 값에서 늘 같은 열쇠가 나오고, 실제로 서명할 수 있다', () => {
  const a = keysFrom(SECRET);
  assert.deepEqual(a, keysFrom(SECRET));
  assert.notEqual(a.room, keysFrom(`${SECRET}!`).room);
  assert.match(a.room, /^[0-9a-f]{64}$/);
  assert.equal(Buffer.from(a.publicKey, 'base64url').length, 65);
  assert.equal(Buffer.from(a.privateKey, 'base64url').length, 32);
  assert.ok(webpush.getVapidHeaders('https://fcm.googleapis.com', 'https://example.com', a.publicKey, a.privateKey, 'aes128gcm').Authorization);
});

test('PUSH_SECRET이 없으면 앱은 그대로이고 알림만 준비 중이라고 답한다', async () => {
  assert.equal((await fetch(`${off}/key`)).status, 503);
  assert.equal((await post('notify', 'me', { coupleId: 'c1', kind: 'comments', id: 'x' }, off)).error, 'unset');
  const { key } = (await (await fetch(`${base}/key`)).json()) as { key: string };
  assert.equal(key, keysFrom(SECRET).publicKey);
  assert.ok(!key.includes(room));
});

test('기기 등록: 이어진 두 사람만, 자기 이름으로만 한다', async () => {
  assert.equal((await post('device', 'me', device('a'))).status, 200);
  const saved = db.docs.get(`pushRooms/${room}/devices/${deviceIdOf(endpointOf('a'))}`);
  assert.equal(saved?.ownerId, 'me');
  assert.equal((await post('device', null, device('b'))).status, 401);
  assert.equal((await post('device', 'other', device('b'))).status, 403);
  assert.equal((await post('device', 'me', device('b', { coupleId: 'c2' }))).status, 403);
  assert.equal((await post('device', 'me', device('b', { coupleId: '../x' }))).status, 400);
  assert.equal((await post('device', 'me', device('b', { region: 'busan' }))).status, 400);
  assert.equal((await post('device', 'me', { ...device('b'), subscription: { endpoint: 'https://10.0.0.1/x', keys: {} } })).status, 400);
  assert.equal([...db.docs.keys()].filter((k) => k.includes('/devices/')).length, 1);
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
  await post('off', null, { endpoint: endpointOf('quiet') });
  assert.equal([...db.docs.keys()].filter((k) => k.includes('/devices/')).length, 0);
});

test('시간 맞춰 오는 알림: 전날은 사는 곳 날씨로, 기록한 날은 건너뛴다', async () => {
  await post('device', 'me', device('me'));
  await post('device', 'dubin', device('phone', { region: 'seongnam' }));
  await post('device', 'dubin', device('tablet', { region: 'seongnam', prefs: { ...DEFAULT_PREFS, eve: false } }));
  await post('schedule', 'me', { coupleId: 'c1', plans: [{ id: 'p1', date: '2027-01-02' }], firstMetDate: '2025-08-20', recorded: [] });

  assert.equal((await run('eve', '2027-01-01', { dry: true })).due, 2);
  assert.equal(sent.length + asked.length, 0);
  assert.equal((await run('eve', '2027-01-01')).sent, 2);
  assert.deepEqual(asked.sort(), ['seongnam 2027-01-02', 'yeongdeungpo 2027-01-02']);
  assert.deepEqual(sent.map((s) => [s.endpoint, s.message.body]).sort(), [[endpointOf('me'), '일찍 자고 내일 보삼😴'], [endpointOf('phone'), '2°니까 따뜻하게 입으삼']]);
  assert.equal((await run('eve', '2027-01-01')).sent, 0); // 두 번 깨워도 한 번만 간다
  assert.equal(sent.length, 2);
  assert.equal((await run('eve', '2027-01-02')).due, 0);

  assert.equal((await run('after', '2027-01-02', { dry: true })).due, 3);
  await post('schedule', 'dubin', { coupleId: 'c1', plans: [{ id: 'p1', date: '2027-01-02' }], firstMetDate: '2025-08-20', recorded: ['2027-01-02'] });
  assert.equal((await run('after', '2027-01-02')).due, 0);

  sent = [];
  assert.equal((await run('anniversary', '2027-01-01')).sent, 3); // 2025-08-20부터 500일째
  assert.ok(sent.every((s) => s.message.title === '김덩열 육아 500일 째 💀' && s.message.body === '고생했다 나 자신'));
  assert.equal((await run('anniversary', '2027-01-02')).due, 0);
});

test('예약 실행은 서명이 맞아야 하고, 지난 서명은 다시 쓸 수 없다', async () => {
  const at = Math.floor(clock / 1_000);
  const sig = signRun(SECRET, 'eve', '2027-01-01', at);
  for (const body of [{}, { slot: 'eve', date: '2027-01-01', at, sig: 'x' }, { slot: 'after', date: '2027-01-01', at, sig }, { slot: 'eve', date: '2027-01-05', at, sig }, { slot: 'eve', date: '2027-01-01', at: at + 1, sig }]) {
    assert.equal((await post('run', null, body)).status, 401);
  }
  assert.equal((await post('run', null, { slot: 'eve', date: '2027-01-01', at, sig })).status, 200);
  assert.equal((await run('other', '2027-01-01')).status, 400);
  clock += 6 * 60_000;
  assert.equal((await post('run', null, { slot: 'eve', date: '2027-01-01', at, sig })).status, 401);
});

test('연결을 끊으면 두 휴대폰과 일정이 모두 빠진다', async () => {
  await post('device', 'me', device('me'));
  await post('device', 'dubin', device('phone'));
  await post('schedule', 'me', { coupleId: 'c1', plans: [], firstMetDate: '', recorded: [] });
  assert.equal((await post('leave', 'other', { coupleId: 'c1' })).status, 403);
  assert.equal((await post('leave', 'me', { coupleId: 'c1' })).status, 200);
  assert.equal([...db.docs.keys()].filter((k) => k.startsWith('pushRooms/')).length, 0);
});

test('시험 알림은 내 기기 하나에만 간다', async () => {
  await post('device', 'me', device('me'));
  await post('device', 'dubin', device('phone'));
  assert.equal((await post('test', 'me', { coupleId: 'c1', endpoint: endpointOf('phone') })).status, 502);
  assert.equal((await post('test', 'me', { coupleId: 'c1', endpoint: endpointOf('me') })).sent, 1);
  assert.deepEqual(sent.map((s) => s.endpoint), [endpointOf('me')]);
});

test('한 사람이 1분에 너무 많이 부르면 잠깐 막는다', async () => {
  const results = [];
  for (let i = 0; i < 45; i += 1) results.push((await post('notify', 'me', { coupleId: 'c1', kind: 'comments', id: 'x' })).status);
  assert.equal(results.filter((s) => s === 429).length, 5);
});
