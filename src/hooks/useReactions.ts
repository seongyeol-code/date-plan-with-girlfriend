import { useCallback, useEffect, useMemo, useState } from 'react';
import { announce } from '../services/pushService';
import {
  addComment as sendComment,
  addReaction,
  likeComment as saveCommentLike,
  removeComment as deleteComment,
  removeReaction,
  watchComments,
  watchReactions,
} from '../services/reactionService';
import type { DiaryEntry, EntryComment, EntryReaction } from '../types';
import { groupByEntry, hasNews, NO_FEEDBACK, parseSeen, type Seen } from '../utils/reactions';
import type { CoupleStatus } from './useCouple';

/** off: 아직 연결되지 않음, denied: 보안 규칙이 아직 배포되지 않음, failed: 불러오지 못함 */
export type ReactionStatus = 'off' | 'loading' | 'ready' | 'denied' | 'failed';

const NONE: EntryReaction[] = [];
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

/** 이어진 두 사람이 다이어리 기록에 남긴 좋아요, 이모지, 댓글 */
export function useReactions({ uid, coupleStatus, coupleId }: Options) {
  const linkedId = coupleStatus === 'active' && uid ? coupleId : null;
  const [reactions, setReactions] = useState<EntryReaction[] | null>(null);
  const [comments, setComments] = useState<EntryComment[] | null>(null);
  const [problem, setProblem] = useState<'denied' | 'failed' | null>(null);
  const [seen, setSeen] = useState<Seen>(() => loadSeen(uid));

  useEffect(() => setSeen(loadSeen(uid)), [uid]);

  useEffect(() => {
    if (!linkedId) return;
    const onError = (denied: boolean) => setProblem(denied ? 'denied' : 'failed');
    const stopReactions = watchReactions(linkedId, setReactions, onError);
    const stopComments = watchComments(linkedId, setComments, onError);
    return () => {
      stopReactions();
      stopComments();
      setReactions(null);
      setComments(null);
      setProblem(null);
    };
  }, [linkedId]);

  const byEntry = useMemo(() => groupByEntry(reactions ?? NONE, comments ?? NO_COMMENTS, uid), [reactions, comments, uid]);

  let status: ReactionStatus = 'off';
  if (linkedId) status = problem ?? (reactions && comments ? 'ready' : 'loading');
  else if (coupleStatus === 'loading' || coupleStatus === 'denied' || coupleStatus === 'failed') status = coupleStatus;

  const of = (entryId: string) => byEntry.get(entryId) ?? NO_FEEDBACK;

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

  /** 이미 달았으면 떼고, 아니면 단다. */
  async function toggle(entry: DiaryEntry, emoji: string): Promise<void> {
    if (!linkedId || !uid) return;
    const mine = of(entry.id).reactions.find((r) => r.authorId === uid && r.emoji === emoji);
    if (mine) await removeReaction(linkedId, mine);
    else announce(linkedId, 'reactions', await addReaction(linkedId, uid, entry, emoji));
  }

  async function addComment(entry: DiaryEntry, text: string, replyTo: string | null): Promise<void> {
    if (linkedId && uid) announce(linkedId, 'comments', await sendComment(linkedId, uid, entry, text, replyTo));
  }

  async function likeComment(comment: EntryComment): Promise<void> {
    if (linkedId && uid) await saveCommentLike(linkedId, uid, comment.id, !comment.likedBy.includes(uid));
  }

  async function removeComment(id: string): Promise<void> {
    if (linkedId) await deleteComment(linkedId, id);
  }

  /** 지운 기록에 달려 있던 것을 함께 지운다. 남더라도 화면에는 나오지 않아서 실패해도 괜찮다. */
  async function clear(entryId: string): Promise<void> {
    if (!linkedId) return;
    const its = of(entryId);
    await Promise.allSettled([
      ...its.reactions.map((r) => removeReaction(linkedId, r)),
      ...its.comments.map((c) => deleteComment(linkedId, c.id)),
    ]);
  }

  return {
    status,
    of,
    isNew: (entryId: string) => hasNews(of(entryId), entryId, seen),
    markSeen,
    toggle,
    addComment,
    likeComment,
    removeComment,
    clear,
  };
}
