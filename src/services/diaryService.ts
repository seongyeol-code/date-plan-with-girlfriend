import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { DiaryEntry, DiaryFormDraft, RouletteItem } from '../types';
import { SEED_DIARY_ENTRIES } from '../data/seoulGyeonggiSpots';
import { validateDiaryDraft } from '../utils/diaryValidation';

const LOCAL_DIARY_KEY = 'oneuleodi_couple_diary_v1';
const LOCAL_ROULETTE_KEY = 'oneuleodi_custom_roulette_v1';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function loadLocalDiaryEntries(): DiaryEntry[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_DIARY_KEY);
    if (!raw) {
      window.localStorage.setItem(LOCAL_DIARY_KEY, JSON.stringify(SEED_DIARY_ENTRIES));
      return SEED_DIARY_ENTRIES;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as DiaryEntry[];
    }
    return SEED_DIARY_ENTRIES;
  } catch {
    return SEED_DIARY_ENTRIES;
  }
}

export function saveLocalDiaryEntries(entries: DiaryEntry[]): void {
  try {
    window.localStorage.setItem(LOCAL_DIARY_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors in restricted browser modes
  }
}

export function loadLocalCustomRoulette(): RouletteItem[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_ROULETTE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RouletteItem[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalCustomRoulette(items: RouletteItem[]): void {
  try {
    window.localStorage.setItem(LOCAL_ROULETTE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const existing = await getDoc(ref);
    const displayName = (user.displayName || '우리 커플').trim().slice(0, 80) || '우리 커플';
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const currentName = existing.data()?.displayName;
      if (currentName !== displayName) {
        await updateDoc(ref, {
          displayName,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (typeof val === 'number') {
    return val;
  }
  return Date.now();
}

export async function fetchCloudDiaryEntries(uid: string): Promise<DiaryEntry[]> {
  const path = `users/${uid}/diaryEntries`;
  try {
    const q = query(
      collection(db, 'users', uid, 'diaryEntries'),
      where('ownerId', '==', uid),
      orderBy('visitedDate', 'desc'),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        title: String(data.title ?? ''),
        visitedDate: String(data.visitedDate ?? ''),
        regionGroup: data.regionGroup === '경기' ? '경기' : '서울',
        areaName: String(data.areaName ?? ''),
        weather: data.weather ?? 'sunny',
        setting: data.setting ?? 'hybrid',
        places: Array.isArray(data.places) ? data.places.map(String) : [],
        rating: Number(data.rating ?? 5),
        memo: String(data.memo ?? ''),
        photoKey: data.photoKey ?? 'seongsu',
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
      } satisfies DiaryEntry;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudDiaryEntry(user: User, draft: DiaryFormDraft): Promise<DiaryEntry> {
  const validation = validateDiaryDraft(draft);
  if (!validation.valid || !validation.sanitized) {
    throw new Error('유효하지 않은 다이어리 입력입니다.');
  }

  await ensureUserProfile(user);
  const entryId = makeSafeId('diary');
  const path = `users/${user.uid}/diaryEntries/${entryId}`;
  const payload = validation.sanitized;

  try {
    await setDoc(doc(db, 'users', user.uid, 'diaryEntries', entryId), {
      ownerId: user.uid,
      title: payload.title,
      visitedDate: payload.visitedDate,
      regionGroup: payload.regionGroup,
      areaName: payload.areaName,
      weather: payload.weather,
      setting: payload.setting,
      places: payload.places,
      rating: payload.rating,
      memo: payload.memo,
      photoKey: payload.photoKey,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  const now = Date.now();
  return {
    id: entryId,
    ownerId: user.uid,
    ...payload,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export async function updateCloudDiaryEntry(
  uid: string,
  entryId: string,
  draft: DiaryFormDraft,
): Promise<DiaryEntry> {
  const validation = validateDiaryDraft(draft);
  if (!validation.valid || !validation.sanitized) {
    throw new Error('유효하지 않은 다이어리 입력입니다.');
  }

  const path = `users/${uid}/diaryEntries/${entryId}`;
  const payload = validation.sanitized;

  try {
    await updateDoc(doc(db, 'users', uid, 'diaryEntries', entryId), {
      title: payload.title,
      visitedDate: payload.visitedDate,
      regionGroup: payload.regionGroup,
      areaName: payload.areaName,
      weather: payload.weather,
      setting: payload.setting,
      places: payload.places,
      rating: payload.rating,
      memo: payload.memo,
      photoKey: payload.photoKey,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  const now = Date.now();
  return {
    id: entryId,
    ownerId: uid,
    ...payload,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export async function deleteCloudDiaryEntry(uid: string, entryId: string): Promise<void> {
  const path = `users/${uid}/diaryEntries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'diaryEntries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudRouletteItems(uid: string): Promise<RouletteItem[]> {
  const path = `users/${uid}/rouletteItems`;
  try {
    const q = query(
      collection(db, 'users', uid, 'rouletteItems'),
      where('ownerId', '==', uid),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        label: String(data.label ?? ''),
        regionGroup: data.regionGroup === '경기' ? '경기' : '서울',
        areaName: data.regionGroup === '경기' ? '경기' : '서울',
        setting: data.setting ?? 'hybrid',
        category: data.category ?? '복합코스',
        isCustom: true,
      } satisfies RouletteItem;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addCloudRouletteItem(
  user: User,
  item: Omit<RouletteItem, 'id' | 'isCustom'>,
): Promise<RouletteItem> {
  await ensureUserProfile(user);
  const itemId = makeSafeId('roulette');
  const path = `users/${user.uid}/rouletteItems/${itemId}`;
  const cleanLabel = item.label.trim().slice(0, 60);

  try {
    await setDoc(doc(db, 'users', user.uid, 'rouletteItems', itemId), {
      ownerId: user.uid,
      label: cleanLabel,
      regionGroup: item.regionGroup,
      setting: item.setting,
      category: item.category,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: itemId,
    label: cleanLabel,
    regionGroup: item.regionGroup,
    areaName: item.areaName,
    setting: item.setting,
    category: item.category,
    isCustom: true,
  };
}

export async function removeCloudRouletteItem(uid: string, itemId: string): Promise<void> {
  const path = `users/${uid}/rouletteItems/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'rouletteItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
