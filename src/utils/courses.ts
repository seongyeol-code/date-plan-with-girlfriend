import type {
  AiRecommendation,
  Course,
  DatePlan,
  PhotoKey,
  RegionGroup,
  SettingType,
  WeatherCondition,
} from '../types';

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

/** 같은 날에는 같은 코스가 나오도록 날짜로 고른다. 날씨를 모르면 날씨 조건 없이 고른다. */
export function pickTodayCourse(
  courses: Course[],
  regionGroup: RegionGroup,
  condition: WeatherCondition | null,
  dateIso: string,
): Course {
  const inRegion = courses.filter((c) => c.regionGroup === regionGroup);
  const matched = condition ? inRegion.filter((c) => c.bestWeather.includes(condition)) : inRegion;
  const pool = matched.length > 0 ? matched : inRegion;
  const seed = Number(dateIso.replaceAll('-', ''));
  return pool[seed % pool.length];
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
      kind: 'place',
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
