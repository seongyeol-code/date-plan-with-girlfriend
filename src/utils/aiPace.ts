/** 다 됐다는 답이 오기 전에는 여기서 멈춰 기다린다. */
export const ALMOST = 99;

/** at에 percent였고, end에 99%가 되도록 고르게 올라간다. */
export interface Pace {
  at: number;
  percent: number;
  end: number;
}

const FIRST_GUESS_MS = 14_000;
export const KEPT_TIMES = 5;

/** 지난번들에 걸린 시간으로 이번에 걸릴 시간을 어림한다. 99%에서 오래 서 있지 않게 조금 넉넉히 잡는다. */
export function expectedMs(times: unknown): number {
  const known = (Array.isArray(times) ? times : []).filter((t): t is number => typeof t === 'number' && t > 0).slice(-KEPT_TIMES);
  if (known.length === 0) return FIRST_GUESS_MS;
  const sorted = [...known].sort((a, b) => a - b);
  return Math.min(45_000, Math.max(4_000, sorted[Math.floor(sorted.length / 2)] * 1.15));
}

export const startPace = (now: number, expected: number): Pace => ({ at: now, percent: 0, end: now + expected });

export function percentAt({ at, percent, end }: Pace, now: number): number {
  return percent + (ALMOST - percent) * Math.min(1, Math.max(0, now - at) / Math.max(1, end - at));
}

/** 장소가 실제로 정해지면 그만큼 앞으로 옮기고 남은 시간도 줄인다. 뒤로 가거나 시간이 늘어나지는 않는다. */
export function onStops(pace: Pace, now: number, expected: number, stops: number, of: number): Pace {
  const percent = 15 + 70 * Math.min(1, stops / Math.max(1, of));
  if (percentAt(pace, now) >= percent) return pace;
  return { at: now, percent, end: Math.min(pace.end, now + expected * ((ALMOST - percent) / ALMOST)) };
}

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
