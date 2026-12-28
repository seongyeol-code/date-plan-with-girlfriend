import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  type QuerySnapshot,
} from 'firebase/firestore';
import { db, logFirestoreError } from '../firebase';
import type { DiaryEntry, EntryComment, EntryLike } from '../types';
import { makeId } from './diaryService';

type EntryRef = Pick<DiaryEntry, 'id' | 'ownerId'>;

/** 한 사람이 기록 하나에 좋아요를 하나만 남기도록 문서 이름을 정해 둔다. firestore.rules와 같아야 한다. */
const likeRef = (coupleId: string, entryId: string, uid: string) => doc(db, 'couples', coupleId, 'likes', `${entryId}_${uid}`);
const commentRef = (coupleId: string, id: string) => doc(db, 'couples', coupleId, 'comments', id);

/** 방금 쓴 것은 서버 시각이 아직 없어서 이 기기의 시각으로 보여준다. */
const toMs = (value: unknown) => (value instanceof Timestamp ? value.toMillis() : Date.now());

/** 인터넷이 끊긴 채로 열면 빈 목록이 먼저 온다. 서버가 답한 것이 아니므로 믿지 않는다. */
const isGuess = (snap: QuerySnapshot) => snap.metadata.fromCache && snap.docs.length === 0;

function watch<T>(
  coupleId: string,
  name: 'likes' | 'comments',
  read: (id: string, data: Record<string, unknown>, sending: boolean) => T,
  onChange: (items: T[]) => void,
  onError: (denied: boolean) => void,
) {
  return onSnapshot(
    query(collection(db, 'couples', coupleId, name), orderBy('createdAt', 'desc'), limit(1000)),
    { includeMetadataChanges: true },
    (snap) => {
      if (isGuess(snap)) return;
      onChange(snap.docs.map((d) => read(d.id, d.data({ serverTimestamps: 'estimate' }), d.metadata.hasPendingWrites)));
    },
    (error) => {
      logFirestoreError(error, 'list', `couples/{couple}/${name}`);
      onError(error.code === 'permission-denied');
    },
  );
}

export function watchLikes(coupleId: string, onChange: (likes: EntryLike[]) => void, onError: (denied: boolean) => void) {
  return watch(
    coupleId,
    'likes',
    (_, data) => ({ entryId: String(data.entryId), authorId: String(data.authorId), createdAtMs: toMs(data.createdAt) }),
    onChange,
    onError,
  );
}

export function watchComments(coupleId: string, onChange: (comments: EntryComment[]) => void, onError: (denied: boolean) => void) {
  return watch(
    coupleId,
    'comments',
    (id, data, sending) => ({
      id,
      entryId: String(data.entryId),
      authorId: String(data.authorId),
      text: String(data.text ?? ''),
      createdAtMs: toMs(data.createdAt),
      sending,
    }),
    onChange,
    onError,
  );
}

const onEntry = (entry: EntryRef, uid: string) => ({
  entryId: entry.id,
  entryOwnerId: entry.ownerId,
  authorId: uid,
  createdAt: serverTimestamp(),
});

export async function addLike(coupleId: string, uid: string, entry: EntryRef): Promise<void> {
  await setDoc(likeRef(coupleId, entry.id, uid), onEntry(entry, uid));
}

export async function removeLike(coupleId: string, uid: string, entryId: string): Promise<void> {
  await deleteDoc(likeRef(coupleId, entryId, uid));
}

export async function addComment(coupleId: string, uid: string, entry: EntryRef, text: string): Promise<void> {
  await setDoc(commentRef(coupleId, makeId('comment')), { ...onEntry(entry, uid), text });
}

export async function removeComment(coupleId: string, id: string): Promise<void> {
  await deleteDoc(commentRef(coupleId, id));
}
