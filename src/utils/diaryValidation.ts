import type { DiaryEntry, DiaryFormDraft, PhotoKey, RegionGroup, SettingType, WeatherCondition } from '../types';

// Blueprint-synchronized constants (verbatim with firebase-blueprint.json)
export const DIARY_CONSTRAINTS = {
  TITLE_MIN: 1,
  TITLE_MAX: 80,
  AREA_MIN: 1,
  AREA_MAX: 40,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  PLACES_MIN: 1,
  PLACES_MAX: 8,
  PLACE_ITEM_MAX: 60,
  RATING_MIN: 1,
  RATING_MAX: 5,
  MEMO_MAX: 1000,
  ALLOWED_REGIONS: ['서울', '경기'] as readonly RegionGroup[],
  ALLOWED_WEATHERS: ['sunny', 'rainy', 'cloudy', 'cold', 'hot'] as readonly WeatherCondition[],
  ALLOWED_SETTINGS: ['indoor', 'outdoor', 'hybrid'] as readonly SettingType[],
  ALLOWED_PHOTOS: ['seongsu', 'seochon', 'hangang', 'paju', 'suwon'] as readonly PhotoKey[],
};

export interface DiaryValidationResult {
  valid: boolean;
  errors: Partial<Record<'title' | 'visitedDate' | 'areaName' | 'placesText' | 'rating' | 'memo', string>>;
  sanitized?: {
    title: string;
    visitedDate: string;
    regionGroup: RegionGroup;
    areaName: string;
    weather: WeatherCondition;
    setting: SettingType;
    places: string[];
    rating: number;
    memo: string;
    photoKey: PhotoKey;
  };
}

export function parsePlacesInput(raw: string): string[] {
  return raw
    .split(/[,\n/·]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .slice(0, DIARY_CONSTRAINTS.PLACES_MAX)
    .map((item) => item.slice(0, DIARY_CONSTRAINTS.PLACE_ITEM_MAX));
}

export function validateDiaryDraft(draft: DiaryFormDraft): DiaryValidationResult {
  const errors: DiaryValidationResult['errors'] = {};

  const title = draft.title.trim();
  if (title.length < DIARY_CONSTRAINTS.TITLE_MIN) {
    errors.title = '데이트 제목을 입력해주세요.';
  } else if (title.length > DIARY_CONSTRAINTS.TITLE_MAX) {
    errors.title = `제목은 최대 ${DIARY_CONSTRAINTS.TITLE_MAX}자까지 입력할 수 있습니다.`;
  }

  const visitedDate = draft.visitedDate.trim();
  if (!DIARY_CONSTRAINTS.DATE_PATTERN.test(visitedDate)) {
    errors.visitedDate = '방문 날짜를 YYYY-MM-DD 형식으로 선택해주세요.';
  }

  const areaName = draft.areaName.trim();
  if (areaName.length < DIARY_CONSTRAINTS.AREA_MIN) {
    errors.areaName = '방문한 세부 지역을 입력해주세요 (예: 성수동, 행궁동).';
  } else if (areaName.length > DIARY_CONSTRAINTS.AREA_MAX) {
    errors.areaName = `세부 지역명은 최대 ${DIARY_CONSTRAINTS.AREA_MAX}자까지 입력할 수 있습니다.`;
  }

  const places = parsePlacesInput(draft.placesText);
  if (places.length < DIARY_CONSTRAINTS.PLACES_MIN) {
    errors.placesText = '다녀온 맛집이나 카페를 최소 1곳 이상 입력해주세요.';
  }

  const rating = Math.round(Number(draft.rating));
  if (!Number.isInteger(rating) || rating < DIARY_CONSTRAINTS.RATING_MIN || rating > DIARY_CONSTRAINTS.RATING_MAX) {
    errors.rating = '만족도는 1점부터 5점 사이로 선택해주세요.';
  }

  const memo = draft.memo.trim();
  if (memo.length > DIARY_CONSTRAINTS.MEMO_MAX) {
    errors.memo = `기록 메모는 최대 ${DIARY_CONSTRAINTS.MEMO_MAX}자까지 작성할 수 있습니다.`;
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  const regionGroup = DIARY_CONSTRAINTS.ALLOWED_REGIONS.includes(draft.regionGroup) ? draft.regionGroup : '서울';
  const weather = DIARY_CONSTRAINTS.ALLOWED_WEATHERS.includes(draft.weather) ? draft.weather : 'sunny';
  const setting = DIARY_CONSTRAINTS.ALLOWED_SETTINGS.includes(draft.setting) ? draft.setting : 'hybrid';
  const photoKey = DIARY_CONSTRAINTS.ALLOWED_PHOTOS.includes(draft.photoKey) ? draft.photoKey : 'seongsu';

  return {
    valid: true,
    errors: {},
    sanitized: {
      title,
      visitedDate,
      regionGroup,
      areaName,
      weather,
      setting,
      places,
      rating,
      memo,
      photoKey,
    },
  };
}

export interface DiaryStats {
  totalCount: number;
  averageRating: number;
  favoriteRegionLabel: string;
  indoorCount: number;
  outdoorCount: number;
  hybridCount: number;
}

export function computeDiaryStats(entries: DiaryEntry[]): DiaryStats {
  if (entries.length === 0) {
    return {
      totalCount: 0,
      averageRating: 0,
      favoriteRegionLabel: '기록 전',
      indoorCount: 0,
      outdoorCount: 0,
      hybridCount: 0,
    };
  }

  const totalRating = entries.reduce((sum, item) => sum + item.rating, 0);
  const averageRating = Math.round((totalRating / entries.length) * 10) / 10;

  const areaFreq = new Map<string, number>();
  let indoorCount = 0;
  let outdoorCount = 0;
  let hybridCount = 0;

  for (const entry of entries) {
    const key = `${entry.regionGroup} ${entry.areaName}`;
    areaFreq.set(key, (areaFreq.get(key) ?? 0) + 1);
    if (entry.setting === 'indoor') indoorCount += 1;
    else if (entry.setting === 'outdoor') outdoorCount += 1;
    else hybridCount += 1;
  }

  let favoriteRegionLabel = '서울';
  let topCount = -1;
  for (const [label, count] of areaFreq.entries()) {
    if (count > topCount) {
      topCount = count;
      favoriteRegionLabel = label;
    }
  }

  return {
    totalCount: entries.length,
    averageRating,
    favoriteRegionLabel,
    indoorCount,
    outdoorCount,
    hybridCount,
  };
}
