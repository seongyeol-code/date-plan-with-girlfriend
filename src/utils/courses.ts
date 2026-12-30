import { ALL_COURSES } from '../data/courses';
import type {
  AiRecommendation,
  Course,
  DatePlan,
  PhotoKey,
  RegionGroup,
  SettingType,
  WeatherCondition,
} from '../types';
import { DEFAULT_HEADLINE, WEATHER_HEADLINES } from '../data/headlines';
import { daysBetween } from './dates';

export interface CourseFilter {
  region: RegionGroup | '';
  setting: 'indoor' | 'outdoor' | '';
  query: string;
  savedOnly: boolean;
}

/** 실내·야외(hybrid) 코스는 실내와 야외 양쪽 조건에 모두 걸린다. */
export function filterCourses(courses: Course[], filter: CourseFilter, savedIds: string[]): Course[] {
  const q = filter.query.trim().toLowerCase();
  return courses.filter((course) => {
    if (filter.region && course.regionGroup !== filter.region) return false;
    if (filter.setting === 'indoor' && course.setting === 'outdoor') return false;
    if (filter.setting === 'outdoor' && course.setting === 'indoor') return false;
    if (filter.savedOnly && !savedIds.includes(course.id)) return false;
    if (!q) return true;
    const text = [course.name, course.district, course.areaName, course.regionGroup, ...course.stops.map((s) => s.place)]
      .join(' ')
      .toLowerCase();
    return text.includes(q);
  });
}

interface Place {
  group: RegionGroup;
  district: string;
}

/** 고른 구나 시에서 날씨에 맞는 코스들. 맞는 코스가 없어도 다른 동네로 넘어가지 않는다. */
export function todayCourses(courses: Course[], place: Place, condition: WeatherCondition | null): Course[] {
  const here = courses.filter((c) => c.regionGroup === place.group && c.district === place.district);
  if (here.length === 0) return [courseForDistrict(courses, place.group, place.district)];
  const matched = condition ? here.filter((c) => c.bestWeather.includes(condition)) : here;
  return matched.length > 0 ? matched : here;
}

/** 같은 날에는 같은 코스가 나오도록 날짜로 고른다. turn은 "다른 코스"를 누른 횟수. */
export function pickTodayCourse(
  courses: Course[],
  place: Place,
  condition: WeatherCondition | null,
  dateIso: string,
  turn = 0,
): Course {
  const pool = todayCourses(courses, place, condition);
  return pool[(daysBetween('1970-01-01', dateIso) + turn) % pool.length];
}

/**
 * 아직 안 가본 동네의 코스 하나. 다이어리와 일정에 있는 동네, 자주 가는 동네, 지금 고른 동네는 뺀다.
 * 남은 동네가 없으면 null.
 */
export function pickNewPlace(
  courses: Course[],
  places: Place[],
  current: Place,
  usual: string[],
  been: { title: string; areaName: string }[],
  condition: WeatherCondition | null,
  dateIso: string,
): Course | null {
  const skip = new Set([current.district, ...usual]);
  for (const course of courses) {
    if (been.some((b) => b.title === course.name || b.areaName === course.areaName)) skip.add(course.district);
  }
  const pool = places.filter((p) => !skip.has(p.district)).flatMap((p) => todayCourses(courses, p, condition));
  return pool.length > 0 ? pool[daysBetween('1970-01-01', dateIso) % pool.length] : null;
}

/**
 * 오늘 화면의 큰 문구. 코스의 한 줄과 날씨 문구가 날마다, 코스마다 번갈아 나온다.
 * "다른 코스"로 넘겨볼 때는 같은 문구가 이어지지 않게 코스의 한 줄만 보여준다.
 */
export function todayHeadline(course: Course, condition: WeatherCondition | null, dateIso: string, turn = 0): string {
  const hook = course.hook ?? DEFAULT_HEADLINE;
  if (!condition || turn > 0) return hook;
  const order = daysBetween('1970-01-01', dateIso) + [...course.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  if (order % 2 === 0) return hook;
  const lines = WEATHER_HEADLINES[condition][course.setting];
  return lines[Math.floor(order / 2) % lines.length];
}

/** 룰렛에서 뽑힌 동네의 코스. 목록에 없는 동네면 지도에서 직접 고르는 코스를 만든다. */
export function courseForDistrict(courses: Course[], regionGroup: RegionGroup, label: string): Course {
  const name = label.trim();
  const found = courses.find((c) => c.regionGroup === regionGroup && c.district === name);
  if (found) return found;
  const area = `${regionGroup} ${name}`;
  return {
    id: `custom-${regionGroup}-${name}`,
    name: `${name} 동네 데이트`,
    regionGroup,
    district: name,
    areaName: name,
    setting: 'hybrid',
    bestWeather: ['sunny', 'cloudy'],
    photoKey: regionGroup === '서울' ? 'seongsu' : 'suwon',
    duration: '약 3시간',
    tip: '카카오맵에서 후기를 보고 마음에 드는 곳을 골라요.',
    stops: [
      { place: `${name} 맛집`, note: '먹고 싶은 걸 골라요', query: `${area} 맛집`, kind: 'pick' },
      { place: `${name} 카페`, note: '쉬기 좋은 자리를 찾아요', query: `${area} 카페`, kind: 'pick' },
      { place: `${name} 가볼만한곳`, note: '소화도 시킬 겸 둘러봐요', query: `${area} 가볼만한곳`, kind: 'pick' },
    ],
  };
}

export const AI_COURSE_ID = 'ai';

export function courseFromAi(rec: AiRecommendation, regionGroup: RegionGroup, district: string): Course {
  const photo: Record<SettingType, PhotoKey> = { indoor: 'seochon', outdoor: 'hangang', hybrid: 'seongsu' };
  const tip = [rec.weatherReason, rec.coupleTip].filter(Boolean).join(' ');
  return {
    id: AI_COURSE_ID,
    name: rec.courseTitle.slice(0, 80),
    regionGroup,
    district,
    areaName: district,
    setting: rec.settingType,
    bestWeather: [],
    photoKey: photo[rec.settingType] ?? 'seongsu',
    duration: rec.totalDuration,
    tip,
    stops: rec.stops.slice(0, 6).map((s) => ({
      place: s.name,
      note: s.description || s.signaturePick,
      query: s.name.includes(district) ? s.name : `${district} ${s.name}`,
      kind: s.landmark ? 'place' : 'pick',
    })),
  };
}

export function planFromCourse(course: Course, date: string, id: string): DatePlan {
  return {
    id,
    courseId: course.id,
    date,
    title: course.name,
    regionGroup: course.regionGroup,
    areaName: course.areaName,
    setting: course.setting,
    photoKey: course.photoKey,
    duration: course.duration,
    tip: course.tip,
    stops: course.stops,
  };
}

/** 일정에 저장해 둔 코스를 상세 화면에서 다시 볼 수 있게 되돌린다. */
export function courseFromPlan(plan: DatePlan): Course {
  return {
    id: plan.courseId,
    name: plan.title,
    regionGroup: plan.regionGroup,
    district: plan.areaName,
    areaName: plan.areaName,
    setting: plan.setting,
    bestWeather: [],
    photoKey: plan.photoKey,
    duration: plan.duration,
    tip: plan.tip,
    stops: plan.stops,
  };
}

/** 다이어리에는 코스 번호가 없어서, 제목을 그대로 둔 기록만 이름으로 코스를 찾는다. */
export function courseIdByName(name: string): string | undefined {
  return ALL_COURSES.find((c) => c.name === name)?.id;
}
