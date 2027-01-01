import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, logFirestoreError } from '../firebase';
import type { DiaryDraft, DiaryEntry } from '../types';
import { cleanPhotoIds } from '../utils/diary';

const LOCAL_DIARY_KEY = 'oneuleodi_couple_diary_v1';
const LEGACY_ROULETTE_KEY = 'oneuleodi_custom_roulette_v1';

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/** 예전 버전이 자동으로 넣어 둔 예시 기록. 직접 고친 적이 있으면 진짜 기록으로 보고 남긴다. */
export function isUntouchedSample(entry: Pick<DiaryEntry, 'id' | 'createdAtMs' | 'updatedAtMs'>): boolean {
  return entry.id.startsWith('seed-') && entry.createdAtMs === entry.updatedAtMs;
}

export function byNewest(a: DiaryEntry, b: DiaryEntry): number {
  return b.visitedDate.localeCompare(a.visitedDate) || b.createdAtMs - a.createdAtMs;
}

export function loadLocalDiary(): DiaryEntry[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(LOCAL_DIARY_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return (parsed as DiaryEntry[]).filter((e) => e && typeof e.id === 'string' && !isUntouchedSample(e)).sort(byNewest);
  } catch {
    return [];
  }
}

/** 저장하지 못하면 예외를 던져서, 화면이 저장된 척하지 않게 한다. */
export function saveLocalDiary(entries: DiaryEntry[]): void {
  try {
    window.localStorage.setItem(LOCAL_DIARY_KEY, JSON.stringify(entries));
  } catch {
    throw new Error('이 브라우저에 저장할 수 없어요. 저장 공간이나 시크릿 모드를 확인해주세요.');
  }
}

/** 예전 버전에서 룰렛에 직접 넣은 동네 이름 */
export function loadLegacyRouletteLabels(): { label: string; regionGroup: string }[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(LEGACY_ROULETTE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function ensureUserProfile(user: User): Promise<void> {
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
    } else if (existing.data()?.displayName !== displayName) {
      await updateDoc(ref, { displayName, updatedAt: serverTimestamp() });
    }
  } catch (error) {
    logFirestoreError(error, 'write', `users/${user.uid}`);
    throw error;
  }
}

function toMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  return typeof value === 'number' ? value : Date.now();
}

function toDiaryEntry(uid: string, id: string, data: DocumentData): DiaryEntry {
  return {
    id,
    ownerId: uid,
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
    photoIds: cleanPhotoIds(data.photoIds),
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  };
}

/** 정렬까지 서버에 맡기면 별도 색인을 만들어야 해서, 순서는 화면에서 맞춘다. */
function diaryQuery(uid: string) {
  return query(collection(db, 'users', uid, 'diaryEntries'), where('ownerId', '==', uid), limit(1000));
}

/**
 * 한 사람의 기록을 지켜본다. 둘 중 누가 쓰거나 고쳐도 바로 알려준다.
 * 이 기기에서 방금 고친 것이 아직 서버에 닿지 않았으면 settled가 거짓이다.
 */
export function watchDiary(
  uid: string,
  onChange: (entries: DiaryEntry[], settled: boolean) => void,
  onError: () => void,
) {
  return onSnapshot(
    diaryQuery(uid),
    { includeMetadataChanges: true },
    (snap) => {
      // 인터넷이 끊기면 빈 목록이 올 수 있다. 서버에서 확인한 것만 보여준다.
      if (snap.metadata.fromCache) return;
      onChange(snap.docs.map((d) => toDiaryEntry(uid, d.id, d.data())), !snap.metadata.hasPendingWrites);
    },
    (error) => {
      logFirestoreError(error, 'list', `users/${uid}/diaryEntries`);
      onError();
    },
  );
}

export async function fetchCloudDiary(uid: string): Promise<DiaryEntry[]> {
  try {
    const snap = await getDocs(diaryQuery(uid));
    return snap.docs.map((d) => toDiaryEntry(uid, d.id, d.data()));
  } catch (error) {
    logFirestoreError(error, 'list', `users/${uid}/diaryEntries`);
    throw error;
  }
}

/** 규칙이 정해진 필드만 받으므로 필요한 것만 골라 보낸다. */
function payload(draft: DiaryDraft) {
  const { title, visitedDate, regionGroup, areaName, weather, setting, places, rating, memo, photoKey, photoIds } = draft;
  return {
    title, visitedDate, regionGroup, areaName, weather, setting, places, rating, memo, photoKey,
    ...(photoIds && { photoIds }),
  };
}

export async function createCloudDiary(uid: string, id: string, draft: DiaryDraft): Promise<void> {
  try {
    await setDoc(doc(db, 'users', uid, 'diaryEntries', id), {
      ownerId: uid,
      ...payload(draft),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    logFirestoreError(error, 'create', `users/${uid}/diaryEntries/${id}`);
    throw error;
  }
}

/** uid는 기록을 쓴 사람이다. 이어진 상대가 고칠 때도 쓴 사람의 기록에 저장한다. */
export async function updateCloudDiary(uid: string, id: string, changes: Partial<DiaryDraft>): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'diaryEntries', id), { ...changes, updatedAt: serverTimestamp() });
  } catch (error) {
    logFirestoreError(error, 'update', `users/${uid}/diaryEntries/${id}`);
    throw error;
  }
}

/** 내용은 그대로 두고 수정 시각만 새로 적는다. 보고 있던 상대 화면이 사진을 다시 읽게 된다. */
export async function touchCloudDiary(uid: string, id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'diaryEntries', id), { updatedAt: serverTimestamp() });
  } catch (error) {
    logFirestoreError(error, 'update', `users/${uid}/diaryEntries/${id}`);
  }
}

export async function deleteCloudDiary(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'diaryEntries', id));
  } catch (error) {
    logFirestoreError(error, 'delete', `users/${uid}/diaryEntries/${id}`);
    throw error;
  }
}
