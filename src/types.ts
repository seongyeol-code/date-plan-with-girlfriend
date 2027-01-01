export type RegionGroup = '서울' | '경기';
export type SpotCategory = '맛집' | '카페' | '복합코스';
export type SettingType = 'indoor' | 'outdoor' | 'hybrid';
export type WeatherCondition = 'sunny' | 'rainy' | 'cloudy' | 'cold' | 'hot';
export type PhotoKey = 'seongsu' | 'seochon' | 'hangang' | 'paju' | 'suwon';

export interface CourseStop {
  place: string;
  note: string;
  /** 카카오맵에 넘길 검색어 */
  query: string;
  /** place: 정해진 장소 한 곳, pick: 지도에서 직접 고르는 맛집·카페 */
  kind: 'place' | 'pick';
}

export interface Course {
  id: string;
  name: string;
  /** 오늘 화면 맨 위에 크게 나오는 한 줄. 이 코스가 나올 수 있는 어떤 날씨에도 어울려야 한다. */
  hook?: string;
  regionGroup: RegionGroup;
  district: string; // 서울 ~구 또는 경기 ~시
  areaName: string;
  setting: SettingType;
  bestWeather: WeatherCondition[];
  photoKey: PhotoKey;
  duration: string;
  tip: string;
  stops: CourseStop[];
}

export interface AiCourseStop {
  order: number;
  timeSlot: string;
  category: '맛집' | '카페' | '즐길거리';
  /** 화면에 보이는 이름. landmark가 있으면 그 이름, 없으면 "인계동 디저트카페"처럼 동네와 종류 */
  name: string;
  /** 누구나 아는 곳의 정확한 이름. 가게를 지도에서 골라야 하면 비어 있다. */
  landmark: string;
  indoorOutdoor: '실내' | '야외' | '실내·테라스';
  signaturePick: string;
  description: string;
}

export interface AiRecommendation {
  courseTitle: string;
  regionLabel: string;
  settingType: SettingType;
  settingLabel: string;
  weatherReason: string;
  estimatedBudget: string;
  totalDuration: string;
  coupleTip: string;
  stops: AiCourseStop[];
}

export interface DiaryEntry {
  id: string;
  ownerId: string;
  title: string;
  visitedDate: string; // YYYY-MM-DD
  regionGroup: RegionGroup;
  areaName: string;
  weather: WeatherCondition;
  setting: SettingType;
  places: string[];
  rating: number;
  memo: string;
  photoKey: PhotoKey;
  /** 직접 올린 사진의 id. 맨 앞이 대표 사진이다. 사진을 한 장만 넣던 때의 기록에는 없다. */
  photoIds?: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

/** 기록을 쓰는 화면에서 고른 사진 한 장. 이미 저장한 사진이면 data가 비어 있다. */
export interface PickedPhoto {
  id: string;
  data: string | null;
}

/** 사진을 고친 내용. from은 고치기 시작할 때 기록에 있던 사진의 id다. */
export interface PhotoEdit {
  from: string[];
  photos: PickedPhoto[];
}

/** 다이어리 기록에 남긴 좋아요나 이모지. 한 사람이 같은 이모지는 기록마다 하나씩 남긴다. */
export interface EntryReaction {
  entryId: string;
  authorId: string;
  /** utils/emoji의 emojiKey로 바꾼 값 */
  emoji: string;
  createdAtMs: number;
}

export interface EntryComment {
  id: string;
  entryId: string;
  authorId: string;
  text: string;
  /** 답글이면 원래 댓글의 id */
  replyTo: string | null;
  /** 이 댓글에 좋아요를 누른 사람 */
  likedBy: string[];
  createdAtMs: number;
  /** 아직 서버에 저장되지 않음 */
  sending: boolean;
}

export type DiaryDraft = Omit<DiaryEntry, 'id' | 'ownerId' | 'createdAtMs' | 'updatedAtMs'>;

/** 가기로 정한 데이트 */
export interface DatePlan {
  id: string;
  courseId: string;
  date: string; // YYYY-MM-DD
  title: string;
  regionGroup: RegionGroup;
  areaName: string;
  setting: SettingType;
  photoKey: PhotoKey;
  duration: string;
  tip: string;
  stops: CourseStop[];
}

/** 찜, 일정, 기념일, 취향, 룰렛 후보를 한곳에 모은 상태 */
export interface PlannerState {
  savedCourseIds: string[];
  plans: DatePlan[];
  firstMetDate: string; // 비어 있으면 아직 안 적은 상태
  taste: string;
  roulette: Record<RegionGroup, string[]>;
}

export interface WeatherReport {
  region: string;
  temperatureC: number;
  humidity: number;
  condition: WeatherCondition;
}
