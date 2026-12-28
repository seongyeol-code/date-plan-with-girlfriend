import {
  arrayRemove,
  arrayUnion,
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
  updateDoc,
  type QuerySnapshot,
} from 'firebase/firestore';
import { db, logFirestoreError } from '../firebase';
import type { DiaryEntry, EntryComment, EntryReaction } from '../types';
import { makeId } from './diaryService';

type EntryRef = Pick<DiaryEntry, 'id' | 'ownerId'>;

/** 한 사람이 같은 이모지를 두 번 달지 못하도록 문서 이름을 정해 둔다. firestore.rules와 같아야 한다. */
const reactionRef = (coupleId: string, entryId: string, uid: string, emoji: string) =>
  doc(db, 'couples', coupleId, 'reactions', `${entryId}_${uid}_${emoji}`);
const commentRef = (coupleId: string, id: string) => doc(db, 'couples', coupleId, 'comments', id);

/** 방금 쓴 것은 서버 시각이 아직 없어서 이 기기의 시각으로 보여준다. */
const toMs = (value: unknown) => (value instanceof Timestamp ? value.toMillis() : Date.now());

/** 인터넷이 끊긴 채로 열면 빈 목록이 먼저 온다. 서버가 답한 것이 아니므로 믿지 않는다. */
const isGuess = (snap: QuerySnapshot) => snap.metadata.fromCache && snap.docs.length === 0;

function watch<T>(
  coupleId: string,
  name: 'reactions' | 'comments',
  read: (id: string, data: Record<string, unknown>) => T,
  onChange: (items: T[]) => void,
  onError: (denied: boolean) => void,
) {
  return onSnapshot(
    query(collection(db, 'couples', coupleId, name), orderBy('createdAt', 'desc'), limit(1000)),
    { includeMetadataChanges: true },
    (snap) => {
      if (isGuess(snap)) return;
      onChange(snap.docs.map((d) => read(d.id, d.data())));
    },
    (error) => {
      logFirestoreError(error, 'list', `couples/{couple}/${name}`);
      onError(error.code === 'permission-denied');
    },
  );
}

export function watchReactions(
  coupleId: string,
  onChange: (reactions: EntryReaction[]) => void,
  onError: (denied: boolean) => void,
) {
  return watch(
    coupleId,
    'reactions',
    (_, data) => ({
      entryId: String(data.entryId),
      authorId: String(data.authorId),
      emoji: String(data.emoji),
      createdAtMs: toMs(data.createdAt),
    }),
    onChange,
    onError,
  );
}

export function watchComments(coupleId: string, onChange: (comments: EntryComment[]) => void, onError: (denied: boolean) => void) {
  return watch(
    coupleId,
    'comments',
    (id, data) => ({
      id,
      entryId: String(data.entryId),
      authorId: String(data.authorId),
      text: String(data.text ?? ''),
      replyTo: typeof data.replyTo === 'string' ? data.replyTo : null,
      likedBy: Array.isArray(data.likedBy) ? data.likedBy.map(String) : [],
      createdAtMs: toMs(data.createdAt),
      sending: !(data.createdAt instanceof Timestamp),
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

/** 만든 문서의 이름을 돌려준다. */
export async function addReaction(coupleId: string, uid: string, entry: EntryRef, emoji: string): Promise<string> {
  await setDoc(reactionRef(coupleId, entry.id, uid, emoji), { ...onEntry(entry, uid), emoji });
  return `${entry.id}_${uid}_${emoji}`;
}

export async function removeReaction(coupleId: string, reaction: Omit<EntryReaction, 'createdAtMs'>): Promise<void> {
  await deleteDoc(reactionRef(coupleId, reaction.entryId, reaction.authorId, reaction.emoji));
}

export async function addComment(
  coupleId: string,
  uid: string,
  entry: EntryRef,
  text: string,
  replyTo: string | null,
): Promise<string> {
  const id = makeId('comment');
  await setDoc(commentRef(coupleId, id), { ...onEntry(entry, uid), text, ...(replyTo ? { replyTo } : {}) });
  return id;
}

export async function likeComment(coupleId: string, uid: string, id: string, on: boolean): Promise<void> {
  await updateDoc(commentRef(coupleId, id), { likedBy: on ? arrayUnion(uid) : arrayRemove(uid) });
}

export async function removeComment(coupleId: string, id: string): Promise<void> {
  await deleteDoc(commentRef(coupleId, id));
}
