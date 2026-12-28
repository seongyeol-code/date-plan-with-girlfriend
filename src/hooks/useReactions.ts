import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addComment as sendComment,
  addLike,
  removeComment as deleteComment,
  removeLike,
  watchComments,
  watchLikes,
} from '../services/reactionService';
import type { DiaryEntry, EntryComment, EntryLike } from '../types';
import { groupByEntry, hasNews, NO_REACTIONS, parseSeen, type Seen } from '../utils/reactions';
import type { CoupleStatus } from './useCouple';

/** off: 아직 연결되지 않음, denied: 보안 규칙이 아직 배포되지 않음, failed: 불러오지 못함 */
export type ReactionStatus = 'off' | 'loading' | 'ready' | 'denied' | 'failed';

const NO_LIKES: EntryLike[] = [];
const NO_COMMENTS: EntryComment[] = [];

const seenKey = (uid: string) => `duvin_seen_reactions_${uid}`;

function loadSeen(uid: string | null): Seen {
  try {
    return parseSeen(uid && window.localStorage.getItem(seenKey(uid)), Date.now());
  } catch {
    return parseSeen(null, Date.now());
  }
}

function saveSeen(uid: string, seen: Seen): void {
  try {
    window.localStorage.setItem(seenKey(uid), JSON.stringify(seen));
  } catch {
    // 저장이 막힌 브라우저에서는 다음에 열 때 새 소식으로 한 번 더 보인다.
  }
}

interface Options {
  uid: string | null;
  coupleStatus: CoupleStatus;
  coupleId: string | null;
}

/** 이어진 두 사람이 다이어리 기록에 남긴 좋아요와 댓글 */
export function useReactions({ uid, coupleStatus, coupleId }: Options) {
  const linkedId = coupleStatus === 'active' && uid ? coupleId : null;
  const [likes, setLikes] = useState<EntryLike[] | null>(null);
  const [comments, setComments] = useState<EntryComment[] | null>(null);
  const [problem, setProblem] = useState<'denied' | 'failed' | null>(null);
  const [seen, setSeen] = useState<Seen>(() => loadSeen(uid));

  useEffect(() => setSeen(loadSeen(uid)), [uid]);

  useEffect(() => {
    if (!linkedId) return;
    const onError = (denied: boolean) => setProblem(denied ? 'denied' : 'failed');
    const stopLikes = watchLikes(linkedId, setLikes, onError);
    const stopComments = watchComments(linkedId, setComments, onError);
    return () => {
      stopLikes();
      stopComments();
      setLikes(null);
      setComments(null);
      setProblem(null);
    };
  }, [linkedId]);

  const byEntry = useMemo(() => groupByEntry(likes ?? NO_LIKES, comments ?? NO_COMMENTS, uid), [likes, comments, uid]);

  let status: ReactionStatus = 'off';
  if (linkedId) status = problem ?? (likes && comments ? 'ready' : 'loading');
  else if (coupleStatus === 'loading' || coupleStatus === 'denied' || coupleStatus === 'failed') status = coupleStatus;

  const of = (entryId: string) => byEntry.get(entryId) ?? NO_REACTIONS;

  const markSeen = useCallback(
    (entryId: string, atMs: number) => {
      if (!uid) return;
      setSeen((prev) => {
        if ((prev.entries[entryId] ?? 0) >= atMs) return prev;
        const next = { ...prev, entries: { ...prev.entries, [entryId]: atMs } };
        saveSeen(uid, next);
        return next;
      });
    },
    [uid],
  );

  async function toggleLike(entry: DiaryEntry): Promise<void> {
    if (!linkedId || !uid) return;
    if (of(entry.id).likes.some((l) => l.authorId === uid)) await removeLike(linkedId, uid, entry.id);
    else await addLike(linkedId, uid, entry);
  }

  async function addComment(entry: DiaryEntry, text: string): Promise<void> {
    if (linkedId && uid) await sendComment(linkedId, uid, entry, text);
  }

  async function removeComment(id: string): Promise<void> {
    if (linkedId) await deleteComment(linkedId, id);
  }

  /** 지운 기록에 달려 있던 것을 함께 지운다. 남더라도 화면에는 나오지 않아서 실패해도 괜찮다. */
  async function clear(entryId: string): Promise<void> {
    if (!linkedId) return;
    const { likes: itsLikes, comments: itsComments } = of(entryId);
    await Promise.allSettled([
      ...itsLikes.map((l) => removeLike(linkedId, l.authorId, entryId)),
      ...itsComments.map((c) => deleteComment(linkedId, c.id)),
    ]);
  }

  return {
    status,
    of,
    isNew: (entryId: string) => hasNews(of(entryId), entryId, seen),
    markSeen,
    toggleLike,
    addComment,
    removeComment,
    clear,
  };
}
