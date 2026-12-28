import { auth } from '../firebase';
import type { PushKind, PushPrefs } from '../utils/push';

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

async function post(path: string, body: object): Promise<Record<string, unknown>> {
  try {
    const token = await auth.currentUser?.getIdToken();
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

export const forgetDevice = (coupleId: string, endpoint: string) => post('off', { coupleId, endpoint });

/** 이 휴대폰에 시험 알림을 보낸다. 시간 맞춰 오는 알림을 아직 보낼 수 없으면 그 이유를 돌려준다. */
export async function sendTest(coupleId: string, endpoint: string): Promise<string> {
  const { timed } = await post('test', { coupleId, endpoint });
  return typeof timed === 'string' ? timed : '';
}

/** 방금 남긴 것을 상대 휴대폰에 알린다. 글은 이미 저장됐으므로 알림이 실패해도 화면에 띄우지 않는다. */
export function announce(coupleId: string, kind: PushKind, id: string): void {
  post('notify', { coupleId, kind, id }).catch(() => undefined);
}
