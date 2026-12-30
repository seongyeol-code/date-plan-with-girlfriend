import type { DiaryDraft, DiaryEntry, PhotoKey, RegionGroup, SettingType, WeatherCondition } from '../types';
import { isIsoDate } from './dates';

/** firestore.rules와 firebase-blueprint.json의 제한과 같은 값이어야 한다. */
export const DIARY_LIMITS = { TITLE: 80, AREA: 40, PLACES: 8, PLACE: 60, MEMO: 1000, PHOTOS: 5 };

const REGIONS: RegionGroup[] = ['서울', '경기'];
const WEATHERS: WeatherCondition[] = ['sunny', 'rainy', 'cloudy', 'cold', 'hot'];
const SETTINGS: SettingType[] = ['indoor', 'outdoor', 'hybrid'];
const PHOTOS: PhotoKey[] = ['seongsu', 'seochon', 'hangang', 'paju', 'suwon'];

export type DiaryErrors = Partial<Record<'title' | 'visitedDate', string>>;

/** 쉼표와 줄바꿈으로만 나눈다. "솥밥·가정식" 같은 이름이 쪼개지면 안 된다. */
export function splitPlaces(raw: string): string[] {
  return raw.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
}

export function cleanPhotoIds(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const ids = value.filter((id): id is string => typeof id === 'string' && /^[\w-]{1,128}$/.test(id));
  return [...new Set(ids)].slice(0, DIARY_LIMITS.PHOTOS);
}

/** 기록에 붙은 사진의 id. 사진을 한 장만 넣던 때의 기록은, 사진이 있다면 그 id가 기록의 id와 같다. */
export function photoIdsOf(entry: Pick<DiaryEntry, 'id' | 'photoIds'>): string[] {
  return entry.photoIds ?? [entry.id];
}

export function validateDiary(draft: DiaryDraft): { errors: DiaryErrors; clean: DiaryDraft | null } {
  const errors: DiaryErrors = {};
  const title = draft.title.trim().slice(0, DIARY_LIMITS.TITLE);
  if (!title) errors.title = '어디 다녀왔는지 적어주세요.';
  if (!isIsoDate(draft.visitedDate)) errors.visitedDate = '다녀온 날짜를 골라주세요.';
  if (errors.title || errors.visitedDate) return { errors, clean: null };

  const places = draft.places
    .map((p) => p.trim().slice(0, DIARY_LIMITS.PLACE))
    .filter(Boolean)
    .slice(0, DIARY_LIMITS.PLACES);
  const photoIds = cleanPhotoIds(draft.photoIds);
  const rating = Math.min(5, Math.max(1, Math.round(draft.rating) || 5));
  return {
    errors,
    clean: {
      title,
      visitedDate: draft.visitedDate,
      regionGroup: REGIONS.includes(draft.regionGroup) ? draft.regionGroup : '서울',
      areaName: (draft.areaName.trim() || title).slice(0, DIARY_LIMITS.AREA),
      weather: WEATHERS.includes(draft.weather) ? draft.weather : 'sunny',
      setting: SETTINGS.includes(draft.setting) ? draft.setting : 'hybrid',
      places: places.length > 0 ? places : [title.slice(0, DIARY_LIMITS.PLACE)],
      rating,
      memo: draft.memo.trim().slice(0, DIARY_LIMITS.MEMO),
      photoKey: PHOTOS.includes(draft.photoKey) ? draft.photoKey : 'seongsu',
      ...(photoIds && { photoIds }),
    },
  };
}

export const RATING_WORDS = ['', '아쉬웠어요', '그럭저럭이었어요', '괜찮았어요', '즐거웠어요', '최고였어요'];
