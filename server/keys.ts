import { createECDH, createHash, createHmac, scryptSync, timingSafeEqual } from 'node:crypto';

export interface PushKeys {
  /** 휴대폰이 알림을 보낸 곳을 확인하는 공개 열쇠 */
  publicKey: string;
  privateKey: string;
  /** 기기 목록과 일정을 두는 Firestore 주소의 한 부분. 서버 밖으로 내보내지 않는다. */
  room: string;
}

export const MIN_SECRET = 32;

/**
 * PUSH_SECRET 한 줄에서 필요한 열쇠를 모두 만든다. 같은 값이면 늘 같은 열쇠가 나온다.
 * 값을 바꾸면 휴대폰마다 앱을 한 번 열 때 새 열쇠로 다시 등록된다.
 */
export function keysFrom(secret: string): PushKeys {
  const room = scryptSync(secret, 'duvin-push-room-v1', 32).toString('hex');
  const ecdh = createECDH('prime256v1');
  for (let turn = 0; ; turn += 1) {
    try {
      ecdh.setPrivateKey(scryptSync(secret, `duvin-push-vapid-v1-${turn}`, 32));
      break;
    } catch {
      // 곡선의 범위를 벗어난 아주 드문 값이면 다음 값으로 만든다.
    }
  }
  return {
    publicKey: ecdh.getPublicKey().toString('base64url'),
    // 앞자리가 0이면 짧아지므로 32바이트로 맞춘다.
    privateKey: Buffer.concat([Buffer.alloc(32), ecdh.getPrivateKey()]).subarray(-32).toString('base64url'),
    room,
  };
}

/** 기기마다 하나뿐인 주소로 문서 이름을 만든다. 같은 휴대폰이 두 번 등록되지 않는다. */
export const deviceIdOf = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex').slice(0, 40);

/** 예약 실행이 진짜인지 확인하는 서명. scripts/send-due.mjs와 같아야 한다. */
export const signRun = (secret: string, slot: string, date: string, at: number) =>
  createHmac('sha256', secret).update(`${slot}|${date}|${at}`).digest('hex');

export function sameText(a: string, b: string): boolean {
  const [x, y] = [a, b].map((s) => createHash('sha256').update(s).digest());
  return timingSafeEqual(x, y);
}
