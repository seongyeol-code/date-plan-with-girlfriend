import type { EntryComment, EntryReaction } from '../types';
import { emojiOf } from './emoji';

/** firestore.rules의 댓글 길이 제한과 같은 값이어야 한다. */
export const COMMENT_MAX = 300;

export interface EntryFeedback {
  /** 좋아요와 이모지. 먼저 단 것부터 */
  reactions: EntryReaction[];
  /** 먼저 쓴 것부터 */
  comments: EntryComment[];
  /** 상대가 마지막으로 이모지나 댓글을 남긴 시각. 없으면 0 */
  newsAtMs: number;
}

export const NO_FEEDBACK: EntryFeedback = { reactions: [], comments: [], newsAtMs: 0 };

export function groupByEntry(
  reactions: EntryReaction[],
  comments: EntryComment[],
  uid: string | null,
): Map<string, EntryFeedback> {
  const byEntry = new Map<string, EntryFeedback>();
  const at = (entryId: string) => {
    const found = byEntry.get(entryId) ?? { reactions: [], comments: [], newsAtMs: 0 };
    byEntry.set(entryId, found);
    return found;
  };
  for (const reaction of reactions) if (emojiOf(reaction.emoji)) at(reaction.entryId).reactions.push(reaction);
  for (const comment of comments) at(comment.entryId).comments.push(comment);
  for (const item of byEntry.values()) {
    item.reactions.sort((a, b) => a.createdAtMs - b.createdAtMs || a.emoji.localeCompare(b.emoji));
    item.comments.sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));
    const theirs = [...item.reactions, ...item.comments].filter((x) => x.authorId !== uid);
    item.newsAtMs = Math.max(0, ...theirs.map((x) => x.createdAtMs));
  }
  return byEntry;
}

export interface EmojiTally {
  emoji: string;
  authorIds: string[];
}

/** 같은 이모지를 하나로 모은다. 먼저 달린 이모지가 앞에 온다. */
export function tally(reactions: EntryReaction[]): EmojiTally[] {
  const found = new Map<string, EmojiTally>();
  for (const { emoji, authorId } of reactions) {
    const item = found.get(emoji) ?? { emoji, authorIds: [] };
    item.authorIds.push(authorId);
    found.set(emoji, item);
  }
  return [...found.values()];
}

export interface CommentThread {
  comment: EntryComment;
  replies: EntryComment[];
}

/** 답글을 원래 댓글 아래로 모은다. 원래 댓글이 지워졌으면 답글이 사라지지 않게 보통 댓글로 보여준다. */
export function threadsOf(comments: EntryComment[]): CommentThread[] {
  const byId = new Map(comments.map((c) => [c.id, c]));
  const parentOf = (c: EntryComment) => (c.replyTo ? byId.get(c.replyTo) : undefined);
  const threads = new Map<string, CommentThread>();
  const replies: EntryComment[] = [];
  for (const comment of comments) {
    const parent = parentOf(comment);
    if (parent && !parentOf(parent)) replies.push(comment);
    else threads.set(comment.id, { comment, replies: [] });
  }
  for (const reply of replies) threads.get(reply.replyTo as string)?.replies.push(reply);
  return [...threads.values()];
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

export function hasNews(feedback: EntryFeedback, entryId: string, seen: Seen): boolean {
  return feedback.newsAtMs > (seen.entries[entryId] ?? seen.since);
}

/** 방금, 5분, 3시간, 2일, 4주 */
export function agoLabel(ms: number, now: number): string {
  const minutes = Math.floor((now - ms) / 60_000);
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}분`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}시간`;
  const days = Math.floor(minutes / (24 * 60));
  return days < 7 ? `${days}일` : `${Math.floor(days / 7)}주`;
}
