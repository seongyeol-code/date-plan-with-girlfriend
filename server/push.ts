import { isIP } from 'node:net';
import { Router, type Request, type Response } from 'express';
import webpush from 'web-push';
import { addDays, isIsoDate } from '../src/utils/dates';
import {
  afterMessage,
  anniversaryMessage,
  commentMessage,
  entryMessage,
  eveMessage,
  milestoneOn,
  planMessage,
  reactionMessage,
  testMessage,
  toPrefs,
  weatherLine,
  type HourlyForecast,
  type PushKind,
  type PushMessage,
  type PushPrefs,
} from '../src/utils/push';
import { FirestoreError, type Fields, type Firestore } from './firestore';
import { deviceIdOf, keysFrom, MIN_SECRET, sameText, signRun } from './keys';

interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

interface Device extends Subscription {
  /** 문서가 있는 곳 */
  path: string;
  ownerId: string;
  prefs: PushPrefs;
  region: string;
}

/** gone: 앱을 지웠거나 알림을 꺼서 더는 쓸 수 없는 주소, 그 밖의 글은 보내지 못한 이유 */
export type SendResult = 'sent' | 'gone' | { failed: string };
export type Send = (to: Subscription, message: PushMessage, ttlSeconds: number) => Promise<SendResult>;

export interface PushOptions {
  secret: string | undefined;
  store: Firestore;
  /** 그 지역의 하루 예보. 못 불러오면 null */
  forecast: (region: string, date: string) => Promise<HourlyForecast | null>;
  isRegion: (key: string) => boolean;
  /** 시험할 때만 바꾼다. */
  send?: Send;
  now?: () => number;
}

const ID = /^[\w-]{1,128}$/;
const DAY = 86_400;
const HOUR = 3_600;
/** 이보다 오래된 글로는 알림을 보내지 않는다. 같은 글로 되풀이해서 보내는 것을 막는다. */
const FRESH_MS = 10 * 60_000;
const PER_MINUTE = 40;
/** 예약 실행의 종류: 전날 저녁, 데이트한 날 밤, 기념일 0시, 시험 */
const SLOTS = ['eve', 'after', 'anniversary', 'test'];

class Refused extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** 화면에 그대로 보여줄 이유 */
    readonly why?: string,
  ) {
    super(code);
  }
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** 알림 회사의 공개된 주소로만 보낸다. 서버 안쪽 주소를 넣어 두드려 보지 못하게 한다. */
export function isPushEndpoint(raw: string): boolean {
  if (raw.length > 1_000) return false;
  try {
    const { protocol, hostname, port, username } = new URL(raw);
    return (
      protocol === 'https:' &&
      port === '' &&
      username === '' &&
      !isIP(hostname.replace(/[[\]]/g, '')) &&
      /\.[a-z]{2,}$/.test(hostname) &&
      !/\.(internal|local|localhost|test)$/.test(hostname)
    );
  } catch {
    return false;
  }
}

function toSubscription(raw: unknown): Subscription {
  const v = (raw && typeof raw === 'object' ? raw : {}) as { endpoint?: unknown; keys?: Record<string, unknown> };
  const [endpoint, p256dh, auth] = [text(v.endpoint), text(v.keys?.p256dh), text(v.keys?.auth)];
  if (!isPushEndpoint(endpoint) || !/^[\w-]{80,100}=*$/.test(p256dh) || !/^[\w-]{16,32}=*$/.test(auth)) throw new Refused(400, 'subscription');
  return { endpoint, keys: { p256dh, auth } };
}

const devicesAt = (coupleId: string) => `couples/${coupleId}/pushDevices`;

function toDevice(path: string, data: Fields): Device | null {
  const endpoint = text(data.endpoint);
  if (!isPushEndpoint(endpoint)) return null;
  return {
    path,
    ownerId: text(data.ownerId),
    endpoint,
    keys: { p256dh: text(data.p256dh), auth: text(data.auth) },
    prefs: toPrefs(data.prefs),
    region: text(data.region),
  };
}

/** 인터넷 문제면 "fetch failed" 뒤에 진짜 이유가 숨어 있다. */
function reasonOf(error: unknown): string {
  const { message = String(error), cause } = error as Error & { cause?: { code?: string; message?: string } };
  return [message, cause?.code ?? cause?.message].filter(Boolean).join(' ');
}

export function webPushSender(publicKey: string, privateKey: string, fetcher: typeof fetch = fetch): Send {
  // 애플은 연락할 주소가 없으면 받지 않는다. 앱 주소가 이상하면 쓰지 않는다.
  let subject = 'https://ai.studio';
  try {
    const app = new URL(process.env.APP_URL ?? '');
    if (app.protocol === 'https:' && app.hostname.includes('.')) subject = app.origin;
  } catch {
    // 기본값을 쓴다.
  }
  return async (to, message, ttlSeconds) => {
    try {
      const { endpoint, method, headers, body } = webpush.generateRequestDetails(to, JSON.stringify(message), {
        vapidDetails: { subject, publicKey, privateKey },
        TTL: ttlSeconds,
        urgency: 'high',
      });
      // 날씨나 Firestore와 같은 방법으로 보낸다. 길이는 fetch가 알아서 적는다.
      const { 'Content-Length': _, ...rest } = headers as Record<string, string | number>;
      const response = await fetcher(endpoint, {
        method,
        headers: Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, String(v)])),
        body: new Uint8Array(body),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return 'sent';
      if (response.status === 404 || response.status === 410) return 'gone';
      throw new Error(`${response.status} ${(await response.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160)}`.trim());
    } catch (error) {
      const failed = `${new URL(to.endpoint).hostname} ${reasonOf(error)}`;
      console.error('[push] send failed', failed);
      return { failed };
    }
  };
}

/** 토큰에서 누구인지만 꺼낸다. 진짜인지는 이 토큰으로 Firestore를 읽을 때 구글이 확인한다. */
function uidIn(token: string): string {
  try {
    return text(JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).sub);
  } catch {
    return '';
  }
}

/**
 * 휴대폰 알림을 보내는 주소들. 누군가 눌러서 보내는 것은 모두 그 사람의 로그인으로 읽고 쓴다.
 * 아무도 로그인하지 않은 예약 실행(/run)만 이 서버의 계정으로 읽고, PUSH_SECRET 서명이 있어야 실행한다.
 */
export function pushRouter({ secret, store, forecast, isRegion, send, now = Date.now }: PushOptions): Router {
  const router = Router();
  const keys = secret && secret.length >= MIN_SECRET ? keysFrom(secret) : null;
  if (secret && !keys) console.error(`[push] PUSH_SECRET은 ${MIN_SECRET}글자보다 길어야 해요.`);
  const deliver = send ?? (keys ? webPushSender(keys.publicKey, keys.privateKey) : async () => ({ failed: 'no key' }));

  /** 이미 보낸 예약 실행. 같은 날 두 번 불려도 알림은 한 번만 간다. */
  const done = new Set<string>();
  const recent = new Map<string, { from: number; count: number }>();
  function countCall(uid: string): void {
    const at = now();
    if (recent.size > 1_000) recent.clear();
    const slot = recent.get(uid);
    if (!slot || at - slot.from > 60_000) recent.set(uid, { from: at, count: 1 });
    else if ((slot.count += 1) > PER_MINUTE) throw new Refused(429, 'too-many');
  }

  const route = (run: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
    try {
      if (!keys) throw new Refused(503, 'unset');
      res.json((await run(req, res)) ?? {});
    } catch (error) {
      if (error instanceof Refused) return void res.status(error.status).json({ error: error.code, why: error.why });
      const why = reasonOf(error).slice(0, 240);
      console.error('[push]', req.path, why);
      if (error instanceof FirestoreError) {
        const denied = error.status === 401 || error.status === 403;
        return void res.status(denied ? 403 : 502).json({ error: denied ? 'denied' : 'store', why });
      }
      res.status(500).json({ error: 'failed', why });
    }
  };

  /** 이어진 두 사람 중 한 명이 부른 것인지 확인한다. */
  async function member(req: Request) {
    const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(req.get('authorization') ?? '')?.[1] ?? '';
    const uid = uidIn(token);
    const coupleId = text(req.body?.coupleId);
    if (!uid) throw new Refused(401, 'signin');
    if (!ID.test(coupleId)) throw new Refused(400, 'couple');
    countCall(uid);
    const couple = await store.get(`couples/${coupleId}`, token);
    const members = Array.isArray(couple?.members) ? couple.members.map(text) : [];
    if (couple?.status !== 'active' || !members.includes(uid)) throw new Refused(403, 'couple');
    const names = (couple.names ?? {}) as Fields;
    return { token, uid, coupleId, partnerId: members.find((m) => m !== uid) ?? '', name: text(names[uid]) || '상대' };
  }

  async function devices(coupleId: string, token: string | null): Promise<Device[]> {
    const all = await store.list(devicesAt(coupleId), token);
    return all.flatMap(({ id, data }) => toDevice(`${devicesAt(coupleId)}/${id}`, data) ?? []);
  }

  /** 하나가 실패해도 나머지는 보낸다. 더는 쓸 수 없는 기기는 목록에서 지운다. */
  async function sendAll(jobs: { to: Device; message: PushMessage; ttl: number }[], token: string | null) {
    const results = await Promise.all(
      jobs.map(async ({ to, message, ttl }) => {
        const result = await deliver({ endpoint: to.endpoint, keys: to.keys }, message, ttl);
        if (result === 'gone') await store.remove(to.path, token).catch(() => undefined);
        return result;
      }),
    );
    const problems = results.flatMap((r) => (r === 'sent' ? [] : r === 'gone' ? ['등록이 만료된 휴대폰'] : [r.failed]));
    return { sent: results.length - problems.length, ...(problems.length > 0 ? { why: [...new Set(problems)].join(' / ') } : {}) };
  }

  router.get('/key', route(async () => ({ key: keys?.publicKey })));

  router.post(
    '/device',
    route(async (req) => {
      const { token, uid, coupleId } = await member(req);
      const { endpoint, keys: k } = toSubscription(req.body.subscription);
      const region = text(req.body.region);
      if (!isRegion(region)) throw new Refused(400, 'region');
      const data = { ownerId: uid, endpoint, p256dh: k.p256dh, auth: k.auth, prefs: toPrefs(req.body.prefs), region };
      await store.set(`${devicesAt(coupleId)}/${deviceIdOf(endpoint)}`, data, token);
    }),
  );

  router.post(
    '/off',
    route(async (req) => {
      const { token, coupleId } = await member(req);
      const endpoint = text(req.body.endpoint);
      if (!isPushEndpoint(endpoint)) throw new Refused(400, 'subscription');
      await store.remove(`${devicesAt(coupleId)}/${deviceIdOf(endpoint)}`, token);
    }),
  );

  router.post(
    '/test',
    route(async (req) => {
      const { token, uid, coupleId } = await member(req);
      const endpoint = text(req.body.endpoint);
      const mine = (await devices(coupleId, token)).filter((d) => d.ownerId === uid && d.endpoint === endpoint);
      if (mine.length === 0) throw new Refused(409, 'not-registered');
      const { sent, why } = await sendAll(mine.map((to) => ({ to, message: testMessage(), ttl: 10 * 60 })), token);
      if (sent === 0) throw new Refused(424, 'not-sent', why);
      // 시간 맞춰 오는 알림도 보낼 수 있는지 함께 알아본다. 되면 비어 있다.
      const timed = await store.list('couples', null, ['status', 'active'], 1).then(() => undefined, reasonOf);
      return { sent, timed };
    }),
  );

  /** 방금 남긴 댓글, 이모지, 기록, 일정을 상대에게 알린다. 문구는 저장된 내용을 읽어서 여기서 만든다. */
  router.post(
    '/notify',
    route(async (req) => {
      const { token, uid, coupleId, partnerId, name } = await member(req);
      const kind = text(req.body.kind) as PushKind;
      const id = text(req.body.id);
      if (!/^[\w-]{1,300}$/.test(id)) throw new Refused(400, 'id');
      const theirs = (await devices(coupleId, token)).filter((d) => d.ownerId === partnerId && d.prefs[kind]);
      if (theirs.length === 0) return { sent: 0 };

      const fresh = (data: Fields | null, by: string, at: string): Fields => {
        if (!data || data[by] !== uid || now() - Number(data[at]) > FRESH_MS) throw new Refused(409, 'stale');
        return data;
      };
      let write: (device: Device) => PushMessage;
      if (kind === 'comments') {
        const comment = fresh(await store.get(`couples/${coupleId}/comments/${id}`, token), 'authorId', 'createdAt');
        const parentId = text(comment.replyTo);
        const parent = parentId ? await store.get(`couples/${coupleId}/comments/${parentId}`, token) : null;
        const toMine = parent?.authorId === partnerId;
        write = (d) => commentMessage(name, text(comment.entryId), id, text(comment.text), toMine, d.prefs.showText);
      } else if (kind === 'reactions') {
        const reaction = fresh(await store.get(`couples/${coupleId}/reactions/${id}`, token), 'authorId', 'createdAt');
        // 자기 기록에 단 이모지는 알리지 않는다.
        if (reaction.entryOwnerId !== partnerId) return { sent: 0 };
        const entry = await store.get(`users/${partnerId}/diaryEntries/${text(reaction.entryId)}`, token);
        const message = reactionMessage(name, text(reaction.entryId), text(reaction.emoji), text(entry?.title));
        write = () => message;
      } else if (kind === 'entries') {
        const entry = fresh(await store.get(`users/${uid}/diaryEntries/${id}`, token), 'ownerId', 'createdAt');
        write = () => entryMessage(name, id, text(entry.title));
      } else if (kind === 'plans') {
        const plan = fresh(await store.get(`couples/${coupleId}/plans/${id}`, token), 'createdBy', 'updatedAt');
        if (!isIsoDate(text(plan.date))) throw new Refused(409, 'stale');
        write = () => planMessage(name, id, text(plan.date), text(plan.title));
      } else {
        throw new Refused(400, 'kind');
      }
      return { sent: (await sendAll(theirs.map((to) => ({ to, message: write(to), ttl: DAY })), token)).sent };
    }),
  );

  /** 예약 실행이 부르는 주소. dry면 보낼 것이 있는지만 알려준다. */
  router.post(
    '/run',
    route(async (req) => {
      const [slot, date, at] = [text(req.body?.slot), text(req.body?.date), Number(req.body?.at)];
      const fits = Math.abs(now() - at * 1_000) < 5 * 60_000 && sameText(text(req.body?.sig), signRun(secret as string, slot, date, at));
      if (!fits) throw new Refused(401, 'signature');
      if (!isIsoDate(date)) throw new Refused(400, 'date');
      if (!SLOTS.includes(slot)) throw new Refused(400, 'slot');

      const jobs: { to: Device; message: () => Promise<PushMessage>; ttl: number }[] = [];
      const lines = new Map<string, Promise<string>>();
      const lineFor = (region: string, day: string) => {
        const line = lines.get(region) ?? forecast(region, day).then(weatherLine, () => weatherLine(null));
        lines.set(region, line);
        return line;
      };
      /** 두 사람 가운데 누구라도 그날 기록을 남겼는지 */
      const recorded = async (members: string[]) => {
        const found = await Promise.all(members.map((m) => store.list(`users/${m}/diaryEntries`, null, ['visitedDate', date], 1)));
        return found.some((entries) => entries.length > 0);
      };
      const planOn = async (coupleId: string, day: string) => (await store.list(`couples/${coupleId}/plans`, null, ['date', day], 1))[0]?.id;

      const couples = await store.list('couples', null, ['status', 'active']);
      await Promise.all(
        couples.map(async ({ id: coupleId, data }) => {
          const all = await devices(coupleId, null);
          const add = (kind: PushKind | null, ttl: number, message: (d: Device) => Promise<PushMessage>) => {
            for (const to of all) if (!kind || to.prefs[kind]) jobs.push({ to, ttl, message: () => message(to) });
          };
          if (all.length === 0) return;
          if (slot === 'test') {
            add(null, 10 * 60, async () => testMessage());
          } else if (slot === 'eve') {
            const tomorrow = addDays(date, 1);
            const planId = await planOn(coupleId, tomorrow);
            if (planId) add('eve', 4 * HOUR, async (d) => eveMessage(planId, tomorrow, await lineFor(d.region, tomorrow)));
          } else if (slot === 'after') {
            const planId = await planOn(coupleId, date);
            const members = Array.isArray(data.members) ? data.members.map(text) : [];
            if (planId && !(await recorded(members))) add('after', 10 * HOUR, async () => afterMessage(planId, date));
          } else {
            const howLong = milestoneOn(text(data.firstMetDate), date);
            if (howLong) add('anniversary', 18 * HOUR, async () => anniversaryMessage(howLong, date));
          }
        }),
      );
      if (req.body.dry === true) return { due: jobs.length };
      const mark = `${slot}|${date}`;
      if (slot !== 'test') {
        if (done.has(mark)) return { due: jobs.length, sent: 0, already: true };
        if (done.size > 100) done.clear();
        done.add(mark);
      }
      const ready = await Promise.all(jobs.map(async ({ to, ttl, message }) => ({ to, ttl, message: await message() })));
      return { due: jobs.length, ...(await sendAll(ready, null)) };
    }),
  );

  return router;
}
