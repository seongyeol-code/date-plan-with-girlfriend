import { auth } from '../firebase';
import type { PushKind, PushPrefs, PushSchedule } from '../utils/push';

/** unset: 서버에 PUSH_SECRET이 없음, denied: 보안 규칙이 아직 배포되지 않음, failed: 인터넷이나 서버 문제 */
export type PushProblem = 'unset' | 'denied' | 'failed';

export class PushError extends Error {
  constructor(
    readonly problem: PushProblem,
    /** 서버가 알려준 이유. 고칠 사람이 볼 수 있게 화면에 작게 보여준다. */
    readonly why = '',
  ) {
    super(problem);
  }
}

async function post(path: string, body: object, signedIn = true): Promise<Record<string, unknown>> {
  try {
    const token = signedIn ? await auth.currentUser?.getIdToken() : null;
    const response = await fetch(`/api/push/${path}`, {
      method: 'POST',
      // 화면을 닫아도 보내던 것은 마저 보낸다.
      keepalive: true,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    if (response.ok) return (await response.json()) as Record<string, unknown>;
    const { error, why } = (await response.json().catch(() => ({}))) as { error?: string; why?: string };
    throw new PushError(error === 'unset' || error === 'denied' ? error : 'failed', [response.status, error, why].filter(Boolean).join(' '));
  } catch (error) {
    throw error instanceof PushError ? error : new PushError('failed', error instanceof Error ? error.message : '');
  }
}

export async function fetchPushKey(): Promise<string> {
  const response = await fetch('/api/push/key').catch(() => null);
  if (response?.status === 503) throw new PushError('unset');
  const { key } = ((await response?.json().catch(() => null)) ?? {}) as { key?: unknown };
  if (!response?.ok || typeof key !== 'string') throw new PushError('failed');
  return key;
}

export const saveDevice = (coupleId: string, subscription: PushSubscription, prefs: PushPrefs, region: string) =>
  post('device', { coupleId, subscription: subscription.toJSON(), prefs, region });

export const forgetDevice = (endpoint: string) => post('off', { endpoint }, false);
export const forgetCouple = (coupleId: string) => post('leave', { coupleId });
export const saveSchedule = (coupleId: string, schedule: PushSchedule) => post('schedule', { coupleId, ...schedule });
export const sendTest = (coupleId: string, endpoint: string) => post('test', { coupleId, endpoint });

/** 방금 남긴 것을 상대 휴대폰에 알린다. 글은 이미 저장됐으므로 알림이 실패해도 화면에 띄우지 않는다. */
export function announce(coupleId: string, kind: PushKind, id: string): void {
  post('notify', { coupleId, kind, id }).catch(() => undefined);
}
