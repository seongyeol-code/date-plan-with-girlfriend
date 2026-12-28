import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchPushKey,
  forgetCouple,
  forgetDevice,
  PushError,
  saveDevice,
  saveSchedule,
  sendTest,
  type PushProblem,
} from '../services/pushService';
import type { DatePlan, DiaryEntry } from '../types';
import { withTimeout } from '../utils/async';
import { defaultRegion, toPrefs, toSchedule, type PushPrefs } from '../utils/push';
import { detectInstallPlatform, isStandaloneDisplay } from '../utils/pwa';
import type { CoupleStatus } from './useCouple';

/**
 * alone: 아직 연결되지 않음, install: 아이폰인데 홈 화면 앱으로 열지 않음, unsupported: 알림을 못 쓰는 브라우저,
 * blocked: 휴대폰 설정에서 알림이 막힘, 나머지는 PushProblem과 같다.
 */
export type PushStatus = 'alone' | 'loading' | 'install' | 'unsupported' | 'blocked' | 'off' | 'on' | PushProblem;

/** 이 기기에만 저장하는 선택 */
interface Saved {
  on: boolean;
  prefs: PushPrefs;
  region: string;
  /** 우리 탭의 알림 켜기 안내를 "나중에"로 닫았는지 */
  later: boolean;
}

const savedKey = (uid: string) => `duvin_push_${uid}`;
const SCHEDULE_KEY = 'duvin_push_schedule';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 저장이 막힌 브라우저에서는 열 때마다 처음 상태로 시작한다.
  }
}

function loadSaved(uid: string | null, name: string): Saved {
  let raw: Partial<Saved> = {};
  try {
    raw = (JSON.parse((uid && read(savedKey(uid))) || '{}') ?? {}) as Partial<Saved>;
  } catch {
    // 읽을 수 없으면 처음 쓰는 기기로 본다.
  }
  return {
    on: raw.on === true,
    prefs: toPrefs(raw.prefs),
    region: typeof raw.region === 'string' && raw.region ? raw.region : defaultRegion(name),
    later: raw.later === true,
  };
}

/** 이 기기에서 알림을 쓸 수 있는지 */
function deviceSupport(): 'ok' | 'install' | 'unsupported' {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const standalone = isStandaloneDisplay(window.matchMedia('(display-mode: standalone)').matches, nav.standalone);
  if (detectInstallPlatform(nav.userAgent, nav.maxTouchPoints) === 'ios' && !standalone) return 'install';
  return 'serviceWorker' in nav && 'PushManager' in window && 'Notification' in window ? 'ok' : 'unsupported';
}

function bytesOf(key: string): Uint8Array<ArrayBuffer> {
  const raw = window.atob(key.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((byte, i) => byte === b[i]);
}

async function subscribe(key: string): Promise<PushSubscription> {
  const { pushManager } = await withTimeout(navigator.serviceWorker.ready);
  const wanted = bytesOf(key);
  const now = await pushManager.getSubscription();
  // 서버의 열쇠가 바뀌었으면 예전 등록으로는 받을 수 없어서 새로 만든다.
  if (now && sameKey(now.options.applicationServerKey, wanted)) return now;
  await now?.unsubscribe();
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** 이 기기를 알림 목록에서 뺀다. 서버에 닿지 못해도 등록이 사라져서 더는 오지 않는다. */
async function unsubscribe(): Promise<void> {
  const now = await currentSubscription().catch(() => null);
  if (!now) return;
  const { endpoint } = now;
  await now.unsubscribe().catch(() => false);
  await forgetDevice(endpoint).catch(() => undefined);
}

const problemOf = (error: unknown): PushProblem => (error instanceof PushError ? error.problem : 'failed');

interface Options {
  uid: string | null;
  authReady: boolean;
  myName: string;
  coupleStatus: CoupleStatus;
  coupleId: string | null;
  today: string;
  /** 일정과 기록을 모두 불러왔는지. 덜 불러온 채로 올리면 알림이 빠진다. */
  ready: boolean;
  plans: DatePlan[];
  entries: DiaryEntry[];
  firstMetDate: string;
}

/** 이 휴대폰의 알림 */
export function usePush({ uid, authReady, myName, coupleStatus, coupleId, today, ready, plans, entries, firstMetDate }: Options) {
  const linkedId = coupleStatus === 'active' && uid ? coupleId : null;
  const [support] = useState(deviceSupport);
  const [permission, setPermission] = useState(() => ('Notification' in window ? Notification.permission : 'denied'));
  const [saved, setSaved] = useState<Saved>(() => loadSaved(uid, myName));
  const [key, setKey] = useState<string | null>(null);
  const [problem, setProblem] = useState<PushProblem | null>(null);
  /** 서버에 이 기기가 등록된 것을 확인했는지 */
  const [registered, setRegistered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    setSaved(loadSaved(uid, myName));
    setRegistered(false);
    // 이름만 바뀐 것으로 이미 고른 지역이 바뀌지 않게, 연결을 확인했을 때 한 번만 읽는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, linkedId]);

  const keep = useCallback(
    (next: Saved) => {
      setSaved(next);
      if (uid) write(savedKey(uid), JSON.stringify(next));
    },
    [uid],
  );

  // 열쇠는 미리 받아 둔다. 아이폰은 버튼을 누른 바로 그 순간에만 허락 창을 띄울 수 있다.
  useEffect(() => {
    if (!linkedId) return;
    let alive = true;
    setProblem(null);
    fetchPushKey().then(
      (next) => alive && setKey(next),
      (error) => alive && setProblem(problemOf(error)),
    );
    return () => {
      alive = false;
    };
  }, [linkedId, turn]);

  // 휴대폰 설정에서 알림을 막거나 푼 뒤 돌아왔을 때 맞춘다.
  useEffect(() => {
    if (!('Notification' in window)) return;
    const refresh = () => setPermission(Notification.permission);
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);

  // 앱을 열 때마다 등록을 새로 확인한다. 휴대폰이 주소를 바꾸는 일이 있다.
  useEffect(() => {
    if (!linkedId || !key || !saved.on || registered || busy || permission !== 'granted') return;
    let alive = true;
    subscribe(key)
      .then((subscription) => saveDevice(linkedId, subscription, saved.prefs, saved.region))
      .then(
        () => alive && setRegistered(true),
        (error) => alive && setProblem(problemOf(error)),
      );
    return () => {
      alive = false;
    };
  }, [linkedId, key, saved, registered, busy, permission, turn]);

  // 로그아웃하거나 연결을 끊은 휴대폰에는 더 보내지 않는다. 다시 이어지면 켜 둔 대로 돌아온다.
  const gone = authReady && (uid === null || coupleStatus === 'none');
  useEffect(() => {
    if (!gone) return;
    setRegistered(false);
    void unsubscribe();
  }, [gone]);

  // 전날, 다녀온 날, 기념일 알림에 쓸 날짜를 올린다. 두 사람 중 누가 바꿔도 맞게 유지된다.
  const schedule = useMemo(
    () =>
      JSON.stringify(
        toSchedule({ plans: plans.map(({ id, date }) => ({ id, date })), firstMetDate, recorded: entries.map((e) => e.visitedDate) }, today),
      ),
    [plans, firstMetDate, entries, today],
  );
  useEffect(() => {
    if (!linkedId || !key || !ready) return;
    const mark = `${linkedId}|${today}|${schedule}`;
    if (read(SCHEDULE_KEY) === mark) return;
    const timer = window.setTimeout(() => {
      saveSchedule(linkedId, JSON.parse(schedule)).then(
        () => write(SCHEDULE_KEY, mark),
        () => undefined,
      );
    }, 400);
    return () => window.clearTimeout(timer);
  }, [linkedId, key, ready, today, schedule]);

  let status: PushStatus;
  if (coupleStatus === 'loading' && uid) status = 'loading';
  else if (!linkedId) status = 'alone';
  else if (support !== 'ok') status = support;
  else if (problem) status = problem;
  else if (!key) status = 'loading';
  else if (permission === 'denied') status = 'blocked';
  else status = saved.on && permission === 'granted' ? 'on' : 'off';

  async function turnOn(): Promise<void> {
    if (!linkedId || !key || busy) return;
    setBusy(true);
    try {
      const answer = await Notification.requestPermission();
      setPermission(answer);
      if (answer !== 'granted') return;
      await saveDevice(linkedId, await subscribe(key), saved.prefs, saved.region);
      setRegistered(true);
      keep({ ...saved, on: true });
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }

  async function turnOff(): Promise<void> {
    setBusy(true);
    keep({ ...saved, on: false });
    setRegistered(false);
    await unsubscribe();
    setBusy(false);
  }

  /** 고른 것을 서버에도 저장한다. 저장하지 못하면 원래대로 돌린다. */
  async function change(next: Partial<Pick<Saved, 'prefs' | 'region'>>): Promise<void> {
    if (!linkedId || !key) return;
    const before = saved;
    const after = { ...saved, ...next };
    keep(after);
    try {
      await saveDevice(linkedId, await subscribe(key), after.prefs, after.region);
    } catch {
      keep(before);
      throw new Error('바꾸지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.');
    }
  }

  async function test(): Promise<void> {
    const subscription = await currentSubscription();
    if (!linkedId || !subscription) throw new PushError('failed', 'no-subscription');
    await sendTest(linkedId, subscription.endpoint);
  }

  return {
    status,
    busy,
    prefs: saved.prefs,
    region: saved.region,
    /** 우리 탭에 알림 켜기 안내를 보여줄지 */
    inviting: status === 'off' && !saved.later,
    turnOn,
    turnOff,
    change,
    test,
    later: () => keep({ ...saved, later: true }),
    retry: () => setTurn((n) => n + 1),
    /** 연결을 끊기 직전에 두 휴대폰을 알림 목록에서 뺀다. */
    leave: async () => {
      if (linkedId && key) await forgetCouple(linkedId).catch(() => undefined);
    },
  };
}

export type Push = ReturnType<typeof usePush>;
