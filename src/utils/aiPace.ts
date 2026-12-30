/** 어림한 시간이 다 됐을 때의 퍼센트. 여기까지는 한결같은 빠르기로 올라간다. */
const ON_TIME = 95;
/** 답이 오기 전에는 여기를 넘지 않는다. */
const ALMOST = 99;
/** 어림한 시간이 지나면 95%에서 99%까지 이만큼에 걸쳐 천천히 간다. */
const LATE_MS = 20_000;

/** at에 percent였고, end에 95%가 되도록 고르게 올라간다. */
export interface Pace {
  at: number;
  percent: number;
  end: number;
}

const FIRST_GUESS_MS = 20_000;
export const KEPT_TIMES = 5;

/** 지난번들에 걸린 시간으로 이번에 걸릴 시간을 어림한다. 끝에서 멈춰 서지 않게 넉넉히 잡는다. */
export function expectedMs(times: unknown): number {
  const known = (Array.isArray(times) ? times : []).filter((t): t is number => typeof t === 'number' && t > 0).slice(-KEPT_TIMES);
  if (known.length === 0) return FIRST_GUESS_MS;
  const sorted = [...known].sort((a, b) => a - b);
  return Math.min(35_000, Math.max(6_000, sorted[Math.floor(sorted.length / 2)] * 1.4));
}

export const startPace = (now: number, expected: number): Pace => ({ at: now, percent: 0, end: now + expected });

const between = (from: number, to: number, share: number) => from + (to - from) * Math.min(1, Math.max(0, share));

export function percentAt({ at, percent, end }: Pace, now: number): number {
  if (now <= end) return between(percent, ON_TIME, (now - at) / Math.max(1, end - at));
  return between(Math.max(percent, ON_TIME), ALMOST, (now - end) / LATE_MS);
}

/** 아무리 빨라도 1%에 이만큼은 걸려서, 숫자가 건너뛰지 않는다. */
const FASTEST_MS = 40;

/** 한 곳을 정하는 데 걸리는 시간을 아직 모를 때 */
const ONE_STOP_MS = 2_000;

/**
 * 장소가 정해질 때마다 남은 시간을 다시 어림해서 빠르기만 바꾼다. 퍼센트가 껑충 뛰지는 않는다.
 * firstAt은 첫 장소가 정해진 때. 마지막 장소 다음에 제목과 설명을 쓰는 시간은 한 곳 남짓이다.
 */
export function onStops(pace: Pace, now: number, firstAt: number, stops: number, of: number): Pace {
  const each = stops > 1 ? (now - firstAt) / (stops - 1) : ONE_STOP_MS;
  const percent = percentAt(pace, now);
  const end = now + Math.max(each * (Math.max(0, of - stops) + 1.3), (ON_TIME - percent) * FASTEST_MS);
  return end < pace.end ? { at: now, percent, end } : pace;
}

/** 답이 오면 남은 만큼을 고르게 채운다. 많이 남았으면 조금 더 오래 걸린다. */
export const finishMs = (percent: number) => Math.min(1_500, Math.max(250, (100 - percent) * FASTEST_MS));

/** 시간이 다 됐는데 아직 답이 없으면 null */
export function secondsLeft(pace: Pace, now: number): number | null {
  return pace.end > now ? Math.ceil((pace.end - now) / 1_000) : null;
}

const WORDS: [until: number, words: string][] = [
  [15, '날씨부터 보는 중이두☁️'],
  [40, '맛집 뒤지는 중이두🍝'],
  [65, '카페 고르는 중이두☕'],
  [85, '둘이 놀 데 찾는 중이두🎡'],
  [100, '동선 짜는 중이두🗺️'],
];

export function wordsAt(percent: number, late: boolean): string {
  if (percent >= 100) return '다 됐두!';
  if (late) return 'AI가 고민이 많두🥹';
  return WORDS.find(([until]) => percent < until)?.[1] ?? WORDS[4][1];
}
