import { useEffect, useState, type RefObject } from 'react';
import { Heart, X } from 'lucide-react';
import type { EntryComment } from '../types';
import { QUICK_EMOJIS } from '../utils/emoji';
import { agoLabel, COMMENT_MAX, threadsOf } from '../utils/reactions';
import { Avatar } from './ui';

interface Props {
  uid: string;
  myName: string;
  partnerName: string;
  /** 기록을 쓴 사람 */
  ownerId: string;
  comments: EntryComment[];
  input: RefObject<HTMLTextAreaElement | null>;
  onSend: (text: string, replyTo: string | null) => Promise<void>;
  onLike: (comment: EntryComment) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

/** "3분"이 열어 둔 동안에도 맞게 1분마다 다시 그린다. */
function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

const small = 'inline-flex items-center min-h-11 -my-1.5 pr-4 text-sm font-semibold';

export function Comments(props: Props) {
  const { uid, partnerName, ownerId, comments, input, onSend, onLike, onDelete } = props;
  const now = useNow();
  const [text, setText] = useState('');
  /** 답글을 달고 있는 댓글. id는 묶음의 첫 댓글, name은 눌렀던 댓글을 쓴 사람 */
  const [reply, setReply] = useState<{ id: string; name: string } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const clean = text.trim();
  const myName = props.myName || '나';
  const nameOf = (id: string) => (id === uid ? myName : partnerName);
  // 답글을 쓰는 사이에 원래 댓글이 지워졌으면 보통 댓글로 남긴다.
  const replying = reply && comments.some((c) => c.id === reply.id) ? reply : null;

  // 여러 줄을 쓰면 칸도 같이 늘어난다.
  useEffect(() => {
    const box = input.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight}px`;
  }, [text, input]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (!clean) return;
    setMessage(null);
    setText('');
    setReply(null);
    // 기다리지 않고 바로 비운다. 보내는 중인 댓글은 목록에 먼저 보이고, 거절되면 쓴 글을 돌려놓는다.
    onSend(clean, replying?.id ?? null).catch(() => {
      setText((typed) => typed || clean);
      setReply(replying);
      setMessage('댓글을 남기지 못했어요. 다시 눌러주세요.');
    });
  }

  function run(work: Promise<void>, failure: string) {
    setMessage(null);
    work.catch(() => setMessage(failure));
  }

  function row(comment: EntryComment, threadId: string) {
    const mine = comment.authorId === uid;
    const name = nameOf(comment.authorId);
    const liked = comment.likedBy.includes(uid);
    return (
      <div className="flex gap-3">
        <Avatar name={name} mine={mine} className={comment.id === threadId ? 'size-9 text-base' : 'size-7 text-sm'} />
        <div className="flex flex-col flex-1 min-w-0">
          <p className="flex items-baseline gap-1.5 text-sm">
            <b className="font-semibold truncate">{name}</b>
            <span className="shrink-0 text-mocha">
              {comment.sending ? '보내는 중' : agoLabel(comment.createdAtMs, now)}
              {comment.authorId === ownerId && ' · 작성자'}
            </span>
          </p>
          <p className="text-base leading-6 whitespace-pre-wrap">{comment.text}</p>
          {!comment.sending && (
            <div className="flex text-mocha">
              {asking === comment.id ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setAsking(null);
                      run(onDelete(comment.id), '댓글을 지우지 못했어요. 다시 해주세요.');
                    }}
                    className={`${small} text-rosewood`}
                  >
                    정말 지우기
                  </button>
                  <button type="button" onClick={() => setAsking(null)} className={small}>
                    그대로 두기
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setReply({ id: threadId, name });
                      input.current?.focus();
                    }}
                    className={small}
                  >
                    답글 달기
                  </button>
                  {mine && (
                    <button type="button" onClick={() => setAsking(comment.id)} className={small}>
                      지우기
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          aria-pressed={liked}
          aria-label={`${name}님 댓글 좋아요`}
          disabled={comment.sending}
          onClick={() => run(onLike(comment), '좋아요를 저장하지 못했어요. 다시 눌러주세요.')}
          className={`flex flex-col items-center justify-center self-start gap-0.5 size-11 -mr-3 shrink-0 text-xs ${liked ? 'text-rose' : 'text-mocha'}`}
        >
          <Heart aria-hidden="true" className="size-[17px]" strokeWidth={2} fill={liked ? 'currentColor' : 'none'} />
          {comment.likedBy.length > 0 && <span className="leading-none text-mocha">{comment.likedBy.length}</span>}
        </button>
      </div>
    );
  }

  return (
    <>
      <h2 className="text-[17px] font-semibold">댓글{comments.length > 0 && ` ${comments.length}`}</h2>
      {comments.length > 0 ? (
        <ul aria-label="댓글" className="flex flex-col gap-3.5">
          {threadsOf(comments).map(({ comment, replies }) => (
            <li key={comment.id}>
              {row(comment, comment.id)}
              {replies.length > 0 && (
                <ul aria-label="답글" className="flex flex-col gap-2.5 mt-1.5 pl-12">
                  {replies.map((r) => (
                    <li key={r.id}>{row(r, comment.id)}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-5 text-center text-[15px] text-mocha">아직 댓글이 없어요. 첫 댓글을 남겨보세요.</p>
      )}

      <form
        onSubmit={send}
        className="fixed inset-x-0 bottom-0 z-20 bg-white border-t border-line md:static md:bg-transparent md:border-0"
      >
        <div className="flex flex-col max-w-[480px] mx-auto px-5 pt-1 pb-[calc(10px+env(safe-area-inset-bottom))] md:px-0">
          {message && (
            <p role="alert" className="py-1.5 text-[15px] leading-6 text-rosewood">
              {message}
            </p>
          )}
          {replying && (
            <div className="flex items-center gap-2 -mr-2.5 text-sm text-mocha">
              <p className="flex-1 min-w-0 truncate">
                <b className="font-semibold">{replying.name}</b>님에게 답글 다는 중
              </p>
              <button type="button" aria-label="답글 그만두기" onClick={() => setReply(null)} className="grid place-items-center size-11">
                <X aria-hidden="true" className="size-[18px]" />
              </button>
            </div>
          )}
          <div className="flex justify-between -mx-1.5">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={`${emoji} 넣기`}
                // 눌러도 키보드가 내려가지 않게 글 쓰는 칸에 초점을 그대로 둔다.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setText((t) => (t.length + emoji.length <= COMMENT_MAX ? t + emoji : t))}
                className="grid place-items-center flex-1 h-11 text-2xl leading-none"
              >
                {emoji}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2.5">
            <Avatar name={myName} mine />
            <div className="flex items-end flex-1 min-w-0 rounded-[24px] border border-line bg-white focus-within:border-mocha">
              <textarea
                ref={input}
                rows={1}
                value={text}
                maxLength={COMMENT_MAX}
                aria-label="댓글 쓰기"
                onChange={(e) => setText(e.target.value)}
                placeholder={replying ? '답글 달기' : ownerId === uid ? '댓글 달기' : `${partnerName}님에게 댓글 달기`}
                className="flex-1 min-w-0 max-h-32 pl-4 py-2.5 resize-none bg-transparent text-base leading-6 outline-none!"
              />
              <button type="submit" disabled={!clean} className="min-h-11 px-4 text-base font-semibold text-rose disabled:opacity-40">
                게시
              </button>
            </div>
          </div>
        </div>
      </form>
    </>
  );
}
