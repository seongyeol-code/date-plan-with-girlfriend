import { useState } from 'react';
import { Heart, MessageCircle, SmilePlus } from 'lucide-react';
import type { EntryReaction } from '../types';
import { EMOJI_CHOICES, emojiKey, emojiOf, HEART, lastEmoji } from '../utils/emoji';
import { tally } from '../utils/reactions';
import { Sheet } from './ui';

interface Props {
  uid: string;
  partnerName: string;
  reactions: EntryReaction[];
  onReact: (emoji: string) => Promise<void>;
  onWrite: () => void;
}

/** 게시물 아래의 하트, 댓글, 이모지 버튼과 달린 이모지 */
export function ReactionBar({ uid, partnerName, reactions, onReact, onWrite }: Props) {
  const [picking, setPicking] = useState(false);
  const [failed, setFailed] = useState(false);
  const all = tally(reactions);
  const likes = all.find((t) => t.emoji === HEART)?.authorIds ?? [];
  const emojis = all.filter((t) => t.emoji !== HEART);
  const liked = likes.includes(uid);
  const likedByPartner = likes.some((id) => id !== uid);

  function react(emoji: string) {
    setFailed(false);
    onReact(emoji).catch(() => setFailed(true));
  }

  function pick(emoji: string) {
    setPicking(false);
    react(emojiKey(emoji));
  }

  const icon = 'grid place-items-center size-11 rounded-full hover:bg-soft transition-colors';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex -ml-2.5">
        <button type="button" aria-pressed={liked} aria-label="좋아요" onClick={() => react(HEART)} className={`${icon} ${liked ? 'text-rose' : ''}`}>
          <Heart aria-hidden="true" className="size-[27px]" strokeWidth={1.8} fill={liked ? 'currentColor' : 'none'} />
        </button>
        <button type="button" aria-label="댓글 달기" onClick={onWrite} className={icon}>
          <MessageCircle aria-hidden="true" className="size-[26px] -scale-x-100" strokeWidth={1.8} />
        </button>
        <button type="button" aria-label="이모지 달기" onClick={() => setPicking(true)} className={icon}>
          <SmilePlus aria-hidden="true" className="size-[26px]" strokeWidth={1.8} />
        </button>
      </div>

      {likedByPartner && (
        <p className="text-[15px] leading-6">
          <b className="font-semibold">{partnerName}</b>
          {liked ? '님과 내가 좋아해요' : '님이 좋아해요'}
        </p>
      )}

      {emojis.length > 0 && (
        <ul aria-label="달린 이모지" className="flex flex-wrap gap-2">
          {emojis.map(({ emoji, authorIds }) => {
            const mine = authorIds.includes(uid);
            const who = authorIds.length > 1 ? '둘 다' : mine ? '나' : partnerName;
            return (
              <li key={emoji} className="max-w-full">
                <button
                  type="button"
                  aria-pressed={mine}
                  onClick={() => react(emoji)}
                  className={`flex items-center gap-1.5 max-w-full min-h-11 px-3.5 rounded-full border text-sm font-semibold transition-colors ${
                    mine ? 'bg-blush border-rose text-rosewood' : 'bg-white border-line hover:bg-soft'
                  }`}
                >
                  <span className="text-xl leading-none">{emojiOf(emoji)}</span>
                  <span className="truncate">{who}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {failed && (
        <p role="alert" className="text-[15px] leading-6 text-rosewood">
          저장하지 못했어요. 다시 눌러주세요.
        </p>
      )}

      <Sheet open={picking} title="이모지 달기" onClose={() => setPicking(false)}>
        <div className="grid grid-cols-7 gap-1">
          {EMOJI_CHOICES.map((emoji) => {
            const mine = emojis.some((t) => t.emoji === emojiKey(emoji) && t.authorIds.includes(uid));
            return (
              <button
                key={emoji}
                type="button"
                aria-pressed={mine}
                onClick={() => pick(emoji)}
                className={`grid place-items-center h-12 rounded-2xl text-[28px] leading-none transition-colors ${
                  mine ? 'bg-blush' : 'hover:bg-soft'
                }`}
              >
                {emoji}
              </button>
            );
          })}
        </div>
        <label className="flex flex-col gap-2 text-[15px] font-semibold">
          다른 이모지
          <input
            value=""
            onChange={(e) => {
              const typed = lastEmoji(e.target.value);
              if (typed) pick(typed);
            }}
            placeholder="키보드에서 이모지를 눌러보세요"
            className="w-full h-12 px-4 rounded-2xl border border-line bg-white text-base font-normal"
          />
        </label>
      </Sheet>
    </div>
  );
}
