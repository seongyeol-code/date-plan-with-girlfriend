export type RegionGroup = '서울' | '경기';
export type SpotCategory = '맛집' | '카페' | '복합코스';
export type SettingType = 'indoor' | 'outdoor' | 'hybrid';
export type WeatherCondition = 'sunny' | 'rainy' | 'cloudy' | 'cold' | 'hot';
export type PhotoKey = 'seongsu' | 'seochon' | 'hangang' | 'paju' | 'suwon';

export interface CuratedSpot {
  id: string;
  name: string;
  shortTitle: string;
  regionGroup: RegionGroup;
  district: string; // 서울 구 (예: 성동구) 또는 경기 시 (예: 수원시)
  areaName: string;
  category: SpotCategory;
  setting: SettingType;
  bestWeather: WeatherCondition[];
  photoKey: PhotoKey;
  summary: string;
  signatureMenu: string;
  estimatedBudget: string;
  duration: string;
  transitTip: string;
  courseStops: {
    step: string;
    place: string;
    detail: string;
  }[];
}

export interface RouletteItem {
  id: string;
  label: string;
  regionGroup: RegionGroup;
  district?: string;
  areaName: string;
  setting: SettingType;
  category: SpotCategory;
  sourceSpotId?: string;
  isCustom?: boolean;
}

export interface AiCourseStop {
  order: number;
  timeSlot: string;
  category: '맛집' | '카페' | '즐길거리';
  name: string;
  neighborhood: string;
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
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DiaryFormDraft {
  title: string;
  visitedDate: string;
  regionGroup: RegionGroup;
  areaName: string;
  weather: WeatherCondition;
  setting: SettingType;
  placesText: string;
  rating: number;
  memo: string;
  photoKey: PhotoKey;
}

export type ActiveTab = 'explore' | 'ai' | 'roulette' | 'diary';
