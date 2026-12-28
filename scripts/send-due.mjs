/**
 * 시간 맞춰 보내는 알림. .github/workflows/push.yml이 저녁마다 실행한다.
 * GitHub의 예약은 몇 분에서 수십 분씩 늦을 수 있어서, 일찍 깨어나 보낼 것이 있을 때만 정각까지 기다린다.
 */
import { createHmac } from 'node:crypto';

/** 보내는 시각은 UTC. 한국은 9시간 빠르다. dayAfter는 한국 날짜가 이미 다음 날인지 */
const SLOTS = {
  eve: { hour: 11, dayAfter: 0, name: '데이트 전날 (저녁 8시)' },
  after: { hour: 14, dayAfter: 0, name: '다녀온 날 (밤 11시)' },
  anniversary: { hour: 15, dayAfter: 1, name: '기념일 (밤 12시)' },
};
const HOUR = 3_600_000;
const WHY = {
  unset: 'AI Studio의 Secrets에 PUSH_SECRET이 없거나 32글자보다 짧아요. 넣은 뒤 다시 배포해주세요.',
  signature: 'GitHub와 AI Studio의 PUSH_SECRET이 서로 달라요. 같은 값으로 맞춰주세요.',
  denied: '보안 규칙(firestore.rules)이 아직 배포되지 않았어요.',
};

const secret = (process.env.PUSH_SECRET ?? '').trim();
const app = (process.env.APP_URL ?? '').trim().replace(/\/+$/, '');
const slot = process.env.SLOT || 'check';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

async function call(name, date, dry) {
  for (let turn = 1; ; turn += 1) {
    const at = Math.floor(Date.now() / 1_000);
    const sig = createHmac('sha256', secret).update(`${name}|${date}|${at}`).digest('hex');
    let problem;
    try {
      const response = await fetch(`${app}/api/push/run`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slot: name, date, at, sig, dry }),
        signal: AbortSignal.timeout(60_000),
      });
      const body = await response.json().catch(() => null);
      if (response.ok && typeof body?.due === 'number') return body;
      problem = WHY[body?.error] ?? `앱이 ${response.status}로 답했어요. APP_URL이 앱 주소가 맞는지 확인해주세요.`;
      if (body?.why) problem += ` (${body.why})`;
      // 설정이 잘못된 것은 다시 해도 같다.
      if (WHY[body?.error] || response.status < 500) throw Object.assign(new Error(problem), { final: true });
    } catch (error) {
      if (error.final) throw error;
      problem ??= `앱에 연결하지 못했어요: ${error.message}`;
    }
    if (turn === 3) throw new Error(problem);
    await sleep(Number(process.env.RETRY_MS ?? 15_000));
  }
}

async function main() {
  if (!secret || !/^https?:\/\/\S+$/.test(app)) {
    console.log('::notice::아직 PUSH_SECRET이나 APP_URL을 넣지 않아서 보내지 않았어요.');
    return;
  }
  const now = Date.now();
  if (slot === 'test') {
    const { due, sent, why } = await call('test', dayOf(now + 9 * HOUR), false);
    if (due === 0) console.log('알림을 켠 휴대폰이 아직 없어요. 앱의 우리 탭에서 알림을 켜주세요.');
    else console.log(`휴대폰 ${due}대 중 ${sent}대에 시험 알림을 보냈어요.`);
    if (why) console.log(`::warning::보내지 못한 이유: ${why}`);
    return;
  }
  if (slot === 'check') {
    for (const [name, { hour, dayAfter, name: label }] of Object.entries(SLOTS)) {
      const next = Date.parse(`${dayOf(now)}T${String(hour).padStart(2, '0')}:00:00Z`);
      const { due } = await call(name, dayOf(next + dayAfter * 24 * HOUR), true);
      console.log(`${label}: 오늘 보낼 알림 ${due}개`);
    }
    return;
  }

  const { hour, dayAfter, name: label } = SLOTS[slot];
  const time = Date.parse(`${dayOf(now)}T${String(hour).padStart(2, '0')}:00:00Z`);
  const wait = time - now;
  if (wait > HOUR || wait < -3 * HOUR) {
    console.log(`::warning::GitHub가 너무 늦게 깨워서 ${label} 알림을 건너뛰었어요.`);
    return;
  }
  const date = dayOf(time + dayAfter * 24 * HOUR);
  const { due } = await call(slot, date, true);
  if (due === 0) {
    console.log(`${label}: 오늘은 보낼 알림이 없어요.`);
    return;
  }
  if (wait > 0) {
    console.log(`${label}: 보낼 알림 ${due}개. ${Math.ceil(wait / 60_000)}분 기다렸다가 보내요.`);
    await sleep(wait);
  }
  const { sent, already, why } = await call(slot, date, false);
  if (why) console.log(`::warning::보내지 못한 이유: ${why}`);
  console.log(already ? `${label}: 먼저 깨어난 실행이 이미 보냈어요.` : `${label}: ${sent}개를 보냈어요.`);
}

main().catch((error) => {
  console.error(`::error::${error.message}`);
  process.exitCode = 1;
});
