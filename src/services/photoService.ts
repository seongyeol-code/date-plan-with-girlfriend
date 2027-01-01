import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, logFirestoreError } from '../firebase';
import type { DiaryEntry } from '../types';
import { withTimeout } from '../utils/async';
import { WHOLE } from '../utils/crop';
import { photoIdsOf } from '../utils/diary';
import { readJson, write } from '../utils/storage';
import { touchCloudDiary } from './diaryService';

/** Firestore 문서 하나는 1MiB까지라서 그보다 작게 줄인다. firestore.rules의 제한과 맞춘 값이다. */
export const MAX_PHOTO_CHARS = 900_000;
const DB_NAME = 'duvin-photos';
const STORE = 'photos';

function isPhoto(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('data:image/');
}

function loadImage(photo: Blob | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = typeof photo === 'string' ? photo : URL.createObjectURL(photo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('이 사진은 열 수 없어요. JPG나 PNG 사진으로 다시 골라주세요.'));
    };
    img.src = url;
  });
}

/**
 * 사진을 화면에 충분한 크기로 줄여 JPEG 문자열로 만든다. 위치 정보 같은 원본 메타데이터는 남지 않는다.
 * crop을 주면 그 부분만 남긴다.
 */
export async function shrinkPhoto(photo: Blob | string, crop = WHOLE): Promise<string> {
  const img = await loadImage(photo);
  const width = img.naturalWidth * crop.width;
  const height = img.naturalHeight * crop.height;
  for (const [maxSide, quality] of [[1280, 0.82], [1280, 0.65], [960, 0.65], [720, 0.6]] as const) {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) break;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, img.naturalWidth * crop.x, img.naturalHeight * crop.y, width, height, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', quality);
    if (data.length <= MAX_PHOTO_CHARS) return data;
  }
  throw new Error('사진이 너무 커서 줄이지 못했어요. 다른 사진으로 골라주세요.');
}

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = database.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    database.close();
  }
}

export async function loadLocalPhoto(photoId: string): Promise<string | null> {
  try {
    const value = await withStore<unknown>('readonly', (s) => s.get(photoId));
    return isPhoto(value) ? value : null;
  } catch {
    return null;
  }
}

export async function saveLocalPhoto(photoId: string, data: string): Promise<void> {
  await withStore('readwrite', (s) => s.put(data, photoId));
}

export async function deleteLocalPhoto(photoId: string): Promise<void> {
  try {
    await withStore('readwrite', (s) => s.delete(photoId));
  } catch {
    // 남은 사진은 화면에 나오지 않으므로 무시한다.
  }
}

function photoRef(uid: string, photoId: string) {
  return doc(db, 'users', uid, 'diaryPhotos', photoId);
}

/** 사진이 없으면 null, 인터넷이 끊겨 확인하지 못했으면 undefined */
export async function loadCloudPhoto(uid: string, photoId: string): Promise<string | null | undefined> {
  try {
    const snap = await getDoc(photoRef(uid, photoId));
    const image: unknown = snap.data()?.image;
    return isPhoto(image) ? image : null;
  } catch (error) {
    logFirestoreError(error, 'get', `users/${uid}/diaryPhotos/${photoId}`);
    return undefined;
  }
}

export async function saveCloudPhoto(uid: string, photoId: string, data: string): Promise<void> {
  try {
    await setDoc(photoRef(uid, photoId), { ownerId: uid, image: data, updatedAt: serverTimestamp() });
  } catch (error) {
    logFirestoreError(error, 'write', `users/${uid}/diaryPhotos/${photoId}`);
    throw error;
  }
}

export async function deleteCloudPhoto(uid: string, photoId: string): Promise<void> {
  try {
    await deleteDoc(photoRef(uid, photoId));
  } catch (error) {
    logFirestoreError(error, 'delete', `users/${uid}/diaryPhotos/${photoId}`);
  }
}

const unsentKey = (uid: string) => `duvin-unsent-photos-${uid}`;

/** uid의 기록에 넣었지만 계정에 올라갔는지 아직 확인하지 못한 사진. 다음에 앱을 열 때 마저 올리거나 치운다. */
export function unsentPhotos(uid: string): string[] {
  const list = readJson(() => window.localStorage, unsentKey(uid));
  return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
}

export function markUnsent(uid: string, photoIds: string[], unsent: boolean): void {
  const before = unsentPhotos(uid);
  const rest = before.filter((id) => !photoIds.includes(id));
  if (!unsent && rest.length === before.length) return;
  write(() => window.localStorage, unsentKey(uid), JSON.stringify(unsent ? [...rest, ...photoIds] : rest));
}

export async function removePhotos(uid: string | null, photoIds: string[]): Promise<void> {
  if (uid) {
    markUnsent(uid, photoIds, false);
    for (const id of photoIds) void deleteCloudPhoto(uid, id);
  }
  await Promise.all(photoIds.map(deleteLocalPhoto));
}

/**
 * 새로 고른 사진을 이 기기와 계정에 저장한다. 계정에 못 올려서 이 기기에만 있는 사진은 late,
 * 어디에도 저장하지 못한 사진은 lost로 돌려준다. onUpload에는 몇 번째 사진을 올리는지 알려준다.
 */
export async function storePhotos(
  uid: string | null,
  photos: [id: string, data: string][],
  onUpload: (now: number, of: number) => void,
): Promise<{ late: string[]; lost: string[] }> {
  const onDevice = new Set<string>();
  for (const [id, data] of photos) {
    await saveLocalPhoto(id, data).then(() => onDevice.add(id), () => undefined);
  }
  let sent = 0;
  if (uid) {
    try {
      for (const [id, data] of photos) {
        onUpload(sent + 1, photos.length);
        await withTimeout(saveCloudPhoto(uid, id, data));
        sent += 1;
      }
    } catch {
      // 한 장이 막히면 나머지도 막히므로 기다리지 않고 다음에 열 때로 미룬다.
    }
  }
  if (uid) markUnsent(uid, photos.slice(0, sent).map(([id]) => id), false);
  const left = photos.slice(sent).map(([id]) => id);
  const late = left.filter((id) => onDevice.has(id));
  if (uid && late.length > 0) markUnsent(uid, late, true);
  return { late, lost: left.filter((id) => !onDevice.has(id)) };
}

/**
 * uid의 기록에 지난번에 못 올린 사진을 마저 올리고, 이제 어떤 기록에도 없는 사진은 치운다.
 * 상대의 기록에 넣은 사진이면(mine이 거짓) 올린 뒤 이 기기에 남기지 않는다.
 */
export async function sendUnsentPhotos(
  uid: string,
  mine: boolean,
  inCloud: DiaryEntry[],
  onDevice: DiaryEntry[] = [],
): Promise<void> {
  const has = (id: string) => (entry: DiaryEntry) => photoIdsOf(entry).includes(id);
  for (const id of unsentPhotos(uid)) {
    const entry = inCloud.find(has(id));
    if (!entry) {
      if (!onDevice.some(has(id))) await removePhotos(uid, [id]);
      continue;
    }
    const data = await loadLocalPhoto(id);
    if (data) {
      await withTimeout(saveCloudPhoto(uid, id, data));
      void touchCloudDiary(uid, entry.id);
      if (!mine) await deleteLocalPhoto(id);
    }
    markUnsent(uid, [id], false);
  }
}
