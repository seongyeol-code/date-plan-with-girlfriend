import type { CourseStop, DatePlan, PhotoKey, PlannerState, RegionGroup, SettingType } from '../types';
import { defaultDistricts } from '../data/courses';
import { isIsoDate } from './dates';

export const PLANNER_LIMITS = {
  SAVED: 60,
  PLANS: 20,
  TASTE: 200,
  ROULETTE_MIN: 2,
  ROULETTE_MAX: 14,
  DISTRICT: 20,
};

const PHOTO_KEYS: PhotoKey[] = ['seongsu', 'seochon', 'hangang', 'paju', 'suwon'];
const SETTINGS: SettingType[] = ['indoor', 'outdoor', 'hybrid'];

export function emptyPlanner(): PlannerState {
  return {
    savedCourseIds: [],
    plans: [],
    firstMetDate: '',
    taste: '',
    roulette: { 서울: defaultDistricts('서울'), 경기: defaultDistricts('경기') },
  };
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

export function toPlan(value: unknown): DatePlan | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const date = text(v.date, 10);
  const id = text(v.id, 80);
  const title = text(v.title, 80);
  if (!id || !title || !isIsoDate(date)) return null;
  const stops = (Array.isArray(v.stops) ? v.stops : []).slice(0, 6).flatMap((raw): CourseStop[] => {
    const s = (raw ?? {}) as Record<string, unknown>;
    const place = text(s.place, 60);
    if (!place) return [];
    return [{ place, note: text(s.note, 200), query: text(s.query, 80) || place, kind: s.kind === 'pick' ? 'pick' : 'place' }];
  });
  return {
    id,
    courseId: text(v.courseId, 80),
    date,
    title,
    regionGroup: v.regionGroup === '경기' ? '경기' : '서울',
    areaName: text(v.areaName, 40) || title.slice(0, 40),
    setting: SETTINGS.includes(v.setting as SettingType) ? (v.setting as SettingType) : 'hybrid',
    photoKey: PHOTO_KEYS.includes(v.photoKey as PhotoKey) ? (v.photoKey as PhotoKey) : 'seongsu',
    duration: text(v.duration, 40),
    tip: text(v.tip, 400),
    stops,
  };
}

function toDistricts(value: unknown, regionGroup: RegionGroup): string[] {
  const list = (Array.isArray(value) ? value : [])
    .map((x) => text(x, PLANNER_LIMITS.DISTRICT).trim())
    .filter(Boolean);
  const unique = [...new Set(list)].slice(0, PLANNER_LIMITS.ROULETTE_MAX);
  return unique.length >= PLANNER_LIMITS.ROULETTE_MIN ? unique : defaultDistricts(regionGroup);
}

/** 저장소에서 읽은 값은 모양을 믿지 않고 여기서 정리한다. */
export function sanitizePlanner(raw: unknown): PlannerState {
  if (!raw || typeof raw !== 'object') return emptyPlanner();
  const v = raw as Record<string, unknown>;
  const roulette = (v.roulette ?? {}) as Record<string, unknown>;
  const saved = (Array.isArray(v.savedCourseIds) ? v.savedCourseIds : []).filter(
    (x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 80,
  );
  return {
    savedCourseIds: [...new Set(saved)].slice(0, PLANNER_LIMITS.SAVED),
    plans: (Array.isArray(v.plans) ? v.plans : [])
      .map(toPlan)
      .filter((p): p is DatePlan => p !== null)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-PLANNER_LIMITS.PLANS),
    firstMetDate: isIsoDate(text(v.firstMetDate, 10)) ? text(v.firstMetDate, 10) : '',
    taste: text(v.taste, PLANNER_LIMITS.TASTE),
    roulette: { 서울: toDistricts(roulette.서울, '서울'), 경기: toDistricts(roulette.경기, '경기') },
  };
}

/** 로그인 전에 이 기기에서 만든 내용을 계정에 있던 내용과 합친다. 계정 쪽 값이 먼저다. */
export function mergePlanner(account: PlannerState, guest: PlannerState): PlannerState {
  const ids = new Set(account.plans.map((p) => p.id));
  return sanitizePlanner({
    savedCourseIds: [...account.savedCourseIds, ...guest.savedCourseIds],
    plans: [...account.plans, ...guest.plans.filter((p) => !ids.has(p.id))],
    firstMetDate: account.firstMetDate || guest.firstMetDate,
    taste: account.taste || guest.taste,
    roulette: account.roulette,
  });
}

/** 가득 차면 가장 오래된 일정부터 뺀다. */
export function addPlan(state: PlannerState, plan: DatePlan): PlannerState {
  return { ...state, plans: [...state.plans, plan].sort((a, b) => a.date.localeCompare(b.date)).slice(-PLANNER_LIMITS.PLANS) };
}

export function toggleSaved(state: PlannerState, courseId: string): PlannerState {
  const has = state.savedCourseIds.includes(courseId);
  return {
    ...state,
    savedCourseIds: has ? state.savedCourseIds.filter((id) => id !== courseId) : [...state.savedCourseIds, courseId],
  };
}
