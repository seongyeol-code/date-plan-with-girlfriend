import { addDays, daysTogether, isIsoDate, longDate } from './dates';
import { emojiOf } from './emoji';
import { withSubject } from './couple';

/** 알림 종류. 설정 화면의 스위치 하나와 같다. firestore.rules의 isValidPushDevice와 같아야 한다. */
export const PUSH_KINDS = ['comments', 'reactions', 'entries', 'plans', 'eve', 'after', 'anniversary'] as const;
export type PushKind = (typeof PUSH_KINDS)[number];

export type PushPrefs = Record<PushKind, boolean> & {
  /** 켜면 댓글 내용까지, 끄면 "댓글보셈"만 보여준다. */
  showText: boolean;
};

export const DEFAULT_PREFS: PushPrefs = {
  comments: true,
  reactions: true,
  entries: true,
  plans: true,
  eve: true,
  after: true,
  anniversary: true,
  showText: false,
};

export function toPrefs(raw: unknown): PushPrefs {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const next = { ...DEFAULT_PREFS };
  for (const key of Object.keys(next) as (keyof PushPrefs)[]) if (typeof v[key] === 'boolean') next[key] = v[key];
  return next;
}

/** 휴대폰에 보내는 알림 한 개 */
export interface PushMessage {
  title: string;
  body: string;
  /** 누르면 열리는 화면 */
  url: string;
  /** 같은 tag의 알림은 쌓이지 않고 새것으로 바뀐다. */
  tag: string;
}

/** 전날 알림에 쓸 날씨 지역을 처음 켤 때 정한다. 설정에서 바꿀 수 있다. */
export function defaultRegion(name: string): string {
  return name.includes('두빈') ? 'seongnam' : 'yeongdeungpo';
}

const entryUrl = (entryId: string) => `#/entry/${encodeURIComponent(entryId)}`;

export function commentMessage(from: string, entryId: string, commentId: string, text: string, reply: boolean, showText: boolean): PushMessage {
  const hidden = reply ? '답글보셈' : '댓글보셈';
  return {
    title: `${withSubject(from)} ${reply ? '답글 달앗두' : '댓글 남겻두'}`,
    body: showText ? text : hidden,
    url: `${entryUrl(entryId)}/comments`,
    tag: commentId,
  };
}

export function reactionMessage(from: string, entryId: string, emoji: string, entryTitle: string): PushMessage {
  return {
    title: `${withSubject(from)} ${emojiOf(emoji) ?? '❤️'} 달앗두`,
    body: entryTitle,
    url: entryUrl(entryId),
    tag: `reaction-${entryId}`,
  };
}

export function entryMessage(from: string, entryId: string, entryTitle: string): PushMessage {
  return { title: `${withSubject(from)} 새 기록 남겻두`, body: entryTitle, url: entryUrl(entryId), tag: entryId };
}

export function planMessage(from: string, planId: string, date: string, planTitle: string): PushMessage {
  return {
    title: `${withSubject(from)} 데이트 잡앗두 !`,
    body: `${longDate(date)}, ${planTitle}`,
    url: `#/plan/${encodeURIComponent(planId)}`,
    tag: planId,
  };
}

export function eveMessage(planId: string, date: string, weatherLine: string): PushMessage {
  return { title: '내일은 데이트 날이두⭐', body: weatherLine, url: `#/plan/${encodeURIComponent(planId)}`, tag: `eve-${date}` };
}

export function afterMessage(planId: string, date: string): PushMessage {
  return { title: '오늘 데이트 어땟두 !', body: '기록해두✏️', url: `#/record/${encodeURIComponent(planId)}`, tag: `after-${date}` };
}

/** 두 휴대폰에 똑같이 나온다. */
export function anniversaryMessage(howLong: string, date: string): PushMessage {
  return { title: `김덩열 육아 ${howLong} 째 💀`, body: '고생했다 나 자신', url: '#/us', tag: `anniversary-${date}` };
}

export function testMessage(): PushMessage {
  return { title: '알림 시험이두', body: '이게 보이면 성공이두🐻', url: '#/alerts', tag: 'test' };
}

/** 그날이 100일 단위나 주년이면 "500일", "2년"을, 아니면 null */
export function milestoneOn(firstMet: string, date: string): string | null {
  if (!isIsoDate(firstMet) || !isIsoDate(date) || date <= firstMet) return null;
  const years = Number(date.slice(0, 4)) - Number(firstMet.slice(0, 4));
  const sameDay = `${date.slice(0, 4)}${firstMet.slice(4)}`;
  // 2월 29일에 만났으면 평년에는 3월 1일을 기념일로 센다. 우리 탭의 기념일과 같다.
  if (years > 0 && (isIsoDate(sameDay) ? sameDay : `${date.slice(0, 4)}-03-01`) === date) return `${years}년`;
  const days = daysTogether(firstMet, date);
  return days % 100 === 0 ? `${days}일` : null;
}

/** 한 시간마다의 예보. 24칸이고, 모르는 값은 null이다. */
export interface HourlyForecast {
  temperature: (number | null)[];
  /** 비나 눈이 올 확률(%) */
  chance: (number | null)[];
  /** 비(mm) */
  rain: (number | null)[];
  /** 눈(cm) */
  snow: (number | null)[];
  /** 바람(m/s) */
  wind: (number | null)[];
  code: (number | null)[];
}

const known = (values: (number | null)[]) => values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
const isRainCode = (c: number) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;
const isSnowCode = (c: number) => (c >= 71 && c <= 77) || c === 85 || c === 86;

/**
 * 전날 알림의 아랫줄. 위에서부터 먼저 맞는 문구 하나를 고른다.
 * 비와 눈, 바람은 오전 10시부터 밤 10시까지, 기온은 그날 가장 높은 값을 본다.
 */
export function weatherLine(day: HourlyForecast | null): string {
  const temps = known(day?.temperature ?? []);
  if (!day || temps.length === 0) return '일찍 자고 내일 보삼😴';
  const out = <T>(values: T[]) => values.slice(10, 23);
  const high = Math.round(Math.max(...temps));
  const t = `${high}°`;

  const codes = known(out(day.code));
  const rainMm = known(out(day.rain)).reduce((a, b) => a + b, 0);
  const snowCm = known(out(day.snow)).reduce((a, b) => a + b, 0);
  const chances = known(out(day.chance));
  const anyRain = rainMm >= 0.1 || codes.some(isRainCode);
  const anySnow = snowCm >= 0.1 || codes.some(isSnowCode);
  // 확률을 못 받았으면 예보에 비나 눈이 있는지로 대신한다.
  const chance = chances.length > 0 ? Math.max(...chances) : anyRain || anySnow ? 100 : 0;
  const snowy = anySnow || (!anyRain && high <= 1);

  if (chance >= 50) {
    if (anyRain && anySnow) return `비랑 눈 온두🌨️ ${t}니까 우산 챙기삼`;
    if (!snowy && (rainMm >= 30 || codes.some((c) => c >= 95))) return '비 많이 온두⛈️ 실내 코스로 바꿔두';
    if (snowy) return `눈 온두☃️ ${t}니까 미끄럼 조심하삼`;
    return `비 온두☔ ${t}니까 우산 챙기삼`;
  }
  if (chance >= 30) return `${snowy ? '눈' : '비'} 올 수도 있두🌂 작은 우산 챙기삼`;

  if (high >= 33) return `${t}니까 양산 챙기두`;
  if (high <= -5) return `${t}니까 패딩에 목두리 고고🥶`;
  if (Math.max(0, ...known(out(day.wind))) >= 9) return `바람 세게 분두💨 ${t}니까 모자 조심하삼`;
  const evening = known(day.temperature.slice(18, 24));
  const low = evening.length > 0 ? Math.round(Math.min(...evening)) : high;
  if (high >= 12 && high <= 27 && high - low > 10) return `낮엔 ${t} 밤엔 ${low}°니까 겉옷 챙기두`;
  if (high >= 28) return `${t}니까 시원하게 입으삼☀️`;
  if (high >= 20) return `${t}니까 가볍게 입으삼😎`;
  if (high >= 12) return `${t}니까 겉옷 챙기삼🍂`;
  if (high >= 5) return `${t}니까 예쁘고 따뜻하게 입두🧥`;
  return `${t}니까 따뜻하게 입으삼`;
}

/** 시간 맞춰 보내는 알림에 필요한 만큼만 추린 일정 */
export interface PushSchedule {
  plans: { id: string; date: string }[];
  firstMetDate: string;
  /** 최근에 기록을 남긴 날짜 */
  recorded: string[];
}

const PLAN_ID = /^[\w-]{1,128}$/;

export function toSchedule(raw: unknown, today: string): PushSchedule {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const from = addDays(today, -2);
  const plans = (Array.isArray(v.plans) ? v.plans : []).flatMap((p) => {
    const { id, date } = (p ?? {}) as Record<string, unknown>;
    return typeof id === 'string' && PLAN_ID.test(id) && typeof date === 'string' && isIsoDate(date) && date >= from ? [{ id, date }] : [];
  });
  const recorded = (Array.isArray(v.recorded) ? v.recorded : []).filter(
    (d): d is string => typeof d === 'string' && isIsoDate(d) && d >= from,
  );
  return {
    plans: plans.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).slice(0, 40),
    firstMetDate: typeof v.firstMetDate === 'string' && isIsoDate(v.firstMetDate) ? v.firstMetDate : '',
    recorded: [...new Set(recorded)].sort().slice(0, 40),
  };
}
