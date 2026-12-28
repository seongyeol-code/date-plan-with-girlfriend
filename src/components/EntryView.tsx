import { useEffect, useState } from 'react';
import { Heart } from 'lucide-react';
import type { ReactionStatus } from '../hooks/useReactions';
import type { DiaryEntry } from '../types';
import { longDate } from '../utils/dates';
import { RATING_WORDS } from '../utils/diary';
import type { EntryReactions } from '../utils/reactions';
import { Comments } from './Comments';
import { EntryPhoto, type LoadPhoto } from './EntryPhoto';
import { BackButton, button } from './ui';

interface Props {
  entry: DiaryEntry;
  /** 내 기록이면 고칠 수 있고, 상대가 쓴 기록은 읽기만 한다. */
  onEdit: (() => void) | null;
  uid: string | null;
  partnerName: string;
  status: ReactionStatus;
  reactions: EntryReactions;
  onSeen: (entryId: string, atMs: number) => void;
  onLike: () => Promise<void>;
  onComment: (text: string) => Promise<void>;
  onDeleteComment: (id: string) => Promise<void>;
  onConnect: () => void;
  loadPhoto: LoadPhoto;
  photoVersion: number;
  onBack: () => void;
}

export function EntryView(props: Props) {
  const { entry, onEdit, uid, partnerName, status, reactions, onSeen, loadPhoto, photoVersion, onBack } = props;
  const places = entry.places.join(' → ');
  const { newsAtMs } = reactions;
  useEffect(() => {
    if (newsAtMs > 0) onSeen(entry.id, newsAtMs);
  }, [entry.id, newsAtMs, onSeen]);

  return (
    <article className="flex flex-col gap-5 max-w-[480px] mx-auto pb-6">
      <div className="relative -mx-5 -mt-5 md:mx-0 md:mt-0">
        <EntryPhoto
          entry={entry}
          version={photoVersion}
          loadPhoto={loadPhoto}
          className="block w-full h-[clamp(240px,44vh,420px)] md:rounded-3xl"
        />
        <BackButton onClick={onBack} className="absolute left-4 top-4 bg-white" />
        {onEdit && (
          <button type="button" onClick={onEdit} className={`${button.pill} absolute right-4 top-4`}>
            고치기
          </button>
        )}
      </div>
      <header className="flex flex-col gap-1.5">
        <h1 className="text-[28px] leading-9">{entry.title}</h1>
        <p className="text-base text-mocha">
          {longDate(entry.visitedDate)}
          {onEdit ? partnerName && ' · 내 기록' : ` · ${partnerName}의 기록`}
        </p>
      </header>
      <div className="flex items-center justify-between">
        <p className="text-[17px] font-semibold">{RATING_WORDS[entry.rating] ?? ''}</p>
        <div role="img" aria-label={`하트 ${entry.rating}개`} className="flex gap-1.5 text-rose">
          {[1, 2, 3, 4, 5].map((n) => (
            <Heart key={n} aria-hidden="true" className="size-6" strokeWidth={1.6} fill={n <= entry.rating ? 'currentColor' : 'none'} />
          ))}
        </div>
      </div>
      {entry.memo && <p className="p-[18px] rounded-3xl bg-white border border-line text-[17px] leading-7 whitespace-pre-wrap">{entry.memo}</p>}
      {places !== entry.title && <p className="text-[15px] leading-[23px] text-mocha">{places}</p>}

      <section aria-label="좋아요와 댓글" className="flex flex-col gap-4 pt-5 border-t border-line">
        {status === 'ready' && uid ? (
          <>
            <LikeRow uid={uid} partnerName={partnerName} reactions={reactions} onLike={props.onLike} />
            <Comments
              uid={uid}
              partnerName={partnerName}
              comments={reactions.comments}
              onSend={props.onComment}
              onDelete={props.onDeleteComment}
            />
          </>
        ) : status === 'off' ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-base leading-6">둘이 연결하면 서로의 기록에 좋아요와 댓글을 남길 수 있어요.</p>
            <button type="button" onClick={props.onConnect} className={button.pill}>
              둘이 연결하기
            </button>
          </div>
        ) : (
          <p role="status" className="text-[15px] leading-6 text-mocha">
            {status === 'denied'
              ? '아직 좋아요와 댓글을 쓸 수 없어요. 앱의 보안 규칙(firestore.rules)을 배포하고 앱을 다시 열면 바로 쓸 수 있어요.'
              : status === 'failed'
                ? '좋아요와 댓글을 불러오지 못했어요. 인터넷 연결을 확인하고 앱을 다시 열어주세요.'
                : '좋아요와 댓글을 불러오고 있어요'}
          </p>
        )}
      </section>
    </article>
  );
}

function LikeRow({
  uid,
  partnerName,
  reactions,
  onLike,
}: Pick<Props, 'partnerName' | 'reactions' | 'onLike'> & { uid: string }) {
  const [failed, setFailed] = useState(false);
  const mine = reactions.likes.some((l) => l.authorId === uid);
  const theirs = reactions.likes.some((l) => l.authorId !== uid);

  function press() {
    setFailed(false);
    onLike().catch(() => setFailed(true));
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-pressed={mine}
          onClick={press}
          className={`${button.pill} shrink-0 ${mine ? 'bg-blush! border-blush! text-rosewood!' : ''}`}
        >
          <Heart aria-hidden="true" className="size-5 text-rose" strokeWidth={2} fill={mine ? 'currentColor' : 'none'} />
          좋아요
        </button>
        {theirs && <p className="text-[15px] leading-6">{mine ? '둘 다 좋아하는 기록이에요' : `${partnerName}님이 좋아해요`}</p>}
      </div>
      {failed && (
        <p role="alert" className="text-[15px] text-rosewood">
          좋아요를 저장하지 못했어요. 다시 눌러주세요.
        </p>
      )}
    </div>
  );
}
