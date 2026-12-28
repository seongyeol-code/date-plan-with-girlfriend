import type { EntryComment, EntryLike } from '../types';
import { shortDate, toIso } from './dates';

/** firestore.rules의 댓글 길이 제한과 같은 값이어야 한다. */
export const COMMENT_MAX = 300;

export interface EntryReactions {
  likes: EntryLike[];
  /** 먼저 쓴 것부터 */
  comments: EntryComment[];
  /** 상대가 마지막으로 좋아요나 댓글을 남긴 시각. 없으면 0 */
  newsAtMs: number;
}

export const NO_REACTIONS: EntryReactions = { likes: [], comments: [], newsAtMs: 0 };

export function groupByEntry(likes: EntryLike[], comments: EntryComment[], uid: string | null): Map<string, EntryReactions> {
  const byEntry = new Map<string, EntryReactions>();
  const at = (entryId: string) => {
    const found = byEntry.get(entryId) ?? { likes: [], comments: [], newsAtMs: 0 };
    byEntry.set(entryId, found);
    return found;
  };
  for (const like of likes) at(like.entryId).likes.push(like);
  for (const comment of comments) at(comment.entryId).comments.push(comment);
  for (const item of byEntry.values()) {
    item.comments.sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));
    const theirs = [...item.likes, ...item.comments].filter((x) => x.authorId !== uid);
    item.newsAtMs = Math.max(0, ...theirs.map((x) => x.createdAtMs));
  }
  return byEntry;
}

/** 이 기기에서 어디까지 봤는지. since보다 오래된 것은 이미 본 것으로 친다. */
export interface Seen {
  since: number;
  entries: Record<string, number>;
}

export function parseSeen(raw: string | null, now: number): Seen {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<Seen> | null;
    if (value && typeof value.since === 'number' && value.entries && typeof value.entries === 'object') {
      return { since: value.since, entries: value.entries };
    }
  } catch {
    // 읽을 수 없으면 처음 쓰는 기기로 본다.
  }
  // 새 기기에서 예전 댓글이 모두 새 소식으로 뜨지 않게, 지난 일주일 치만 알린다.
  return { since: now - 7 * 86_400_000, entries: {} };
}

export function hasNews(reactions: EntryReactions, entryId: string, seen: Seen): boolean {
  return reactions.newsAtMs > (seen.entries[entryId] ?? seen.since);
}

/** 방금, 5분 전, 3시간 전. 하루가 지나면 날짜로 적는다. */
export function agoLabel(ms: number, now: number): string {
  const minutes = Math.floor((now - ms) / 60_000);
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}분 전`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}시간 전`;
  return shortDate(toIso(new Date(ms)), toIso(new Date(now)));
}
