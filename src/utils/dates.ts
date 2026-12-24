const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const DAY_MS = 86_400_000;

export function toIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayIso(): string {
  return toIso(new Date());
}

/** 시간대와 서머타임의 영향을 받지 않게 날짜만 UTC로 계산한다. */
function utcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtcMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && fromUtcMs(utcMs(value)) === value;
}

export function addDays(iso: string, days: number): string {
  return fromUtcMs(utcMs(iso) + days * DAY_MS);
}

export function daysBetween(fromIso: string, toIsoDate: string): number {
  return Math.round((utcMs(toIsoDate) - utcMs(fromIso)) / DAY_MS);
}

export function weekday(iso: string): string {
  return WEEKDAYS[new Date(utcMs(iso)).getUTCDay()];
}

/** 12월 25일 금요일 */
export function longDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}월 ${d}일 ${weekday(iso)}요일`;
}

/** 오늘과 가까우면 "내일, 12월 25일 금요일"처럼 앞에 붙인다. */
export function planDateLabel(iso: string, today: string): string {
  const diff = daysBetween(today, iso);
  const prefix = diff === 0 ? '오늘, ' : diff === 1 ? '내일, ' : '';
  return `${prefix}${longDate(iso)}`;
}

/** 올해면 "12월 6일", 다른 해면 "2025년 12월 6일" */
export function shortDate(iso: string, today: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return today.startsWith(String(y)) ? `${m}월 ${d}일` : `${y}년 ${m}월 ${d}일`;
}

export interface QuickDay {
  iso: string;
  label: string;
  /** 버튼 문장에 쓰는 표현: "내일 가기로 해요" */
  phrase: string;
}

/** 오늘, 내일, 다가오는 토요일과 일요일. 겹치면 그다음 날로 채워 항상 4개를 만든다. */
export function quickDays(today: string): QuickDay[] {
  const dow = new Date(utcMs(today)).getUTCDay();
  const wanted = [0, 1, (6 - dow + 7) % 7, (7 - dow) % 7];
  const offsets = [...new Set(wanted)];
  for (let next = 2; offsets.length < 4; next += 1) {
    if (!offsets.includes(next)) offsets.push(next);
  }
  return offsets
    .sort((a, b) => a - b)
    .map((offset) => {
      const iso = addDays(today, offset);
      if (offset === 0) return { iso, label: '오늘', phrase: '오늘' };
      if (offset === 1) return { iso, label: '내일', phrase: '내일' };
      return { iso, label: `${weekday(iso)}요일`, phrase: `${weekday(iso)}요일에` };
    });
}

export interface Anniversary {
  label: string;
  iso: string;
  daysLeft: number;
}

const HOLIDAYS: { month: number; day: number; label: string }[] = [
  { month: 1, day: 1, label: '새해 첫날' },
  { month: 2, day: 14, label: '밸런타인' },
  { month: 3, day: 14, label: '화이트데이' },
  { month: 11, day: 11, label: '빼빼로데이' },
  { month: 12, day: 25, label: '크리스마스' },
];

/** 만난 첫날을 1일로 센다. */
export function daysTogether(firstMet: string, today: string): number {
  return daysBetween(firstMet, today) + 1;
}

/** 다가오는 기념일을 가까운 순서로 돌려준다. 처음 만난 날을 적었으면 100일 단위와 주년도 넣는다. */
export function upcomingAnniversaries(today: string, firstMet: string, count: number): Anniversary[] {
  const year = Number(today.slice(0, 4));
  const list: Anniversary[] = [];
  const push = (label: string, iso: string) => {
    const daysLeft = daysBetween(today, iso);
    if (daysLeft >= 0) list.push({ label, iso, daysLeft });
  };

  for (const y of [year, year + 1]) {
    for (const h of HOLIDAYS) {
      push(h.label, `${y}-${String(h.month).padStart(2, '0')}-${String(h.day).padStart(2, '0')}`);
    }
  }

  if (isIsoDate(firstMet) && daysBetween(firstMet, today) >= 0) {
    const nextHundred = Math.max(1, Math.ceil(daysTogether(firstMet, today) / 100)) * 100;
    push(`${nextHundred}일`, addDays(firstMet, nextHundred - 1));
    const metYear = Number(firstMet.slice(0, 4));
    for (const y of [year, year + 1]) {
      const iso = `${y}${firstMet.slice(4)}`;
      if (y > metYear) push(`${y - metYear}주년`, isIsoDate(iso) ? iso : `${y}-03-01`);
    }
  }

  return list.sort((a, b) => a.daysLeft - b.daysLeft).slice(0, count);
}

export function ddayLabel(daysLeft: number): string {
  return daysLeft === 0 ? 'D-DAY' : `D-${daysLeft}`;
}
