import { useEffect, useRef, useState } from 'react';
import type { EntryComment } from '../types';
import { agoLabel, COMMENT_MAX } from '../utils/reactions';
import { button } from './ui';

interface Props {
  uid: string;
  partnerName: string;
  comments: EntryComment[];
  onSend: (text: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

/** "3분 전"이 열어 둔 동안에도 맞게 1분마다 다시 그린다. */
function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function Comments({ uid, partnerName, comments, onSend, onDelete }: Props) {
  const now = useNow();
  const [text, setText] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const clean = text.trim();

  // 여러 줄을 쓰면 칸도 같이 늘어난다.
  useEffect(() => {
    const box = input.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight + 2}px`;
  }, [text]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (!clean) return;
    setMessage(null);
    setText('');
    // 기다리지 않고 바로 비운다. 보내는 중인 댓글은 목록에 먼저 보이고, 거절되면 쓴 글을 돌려놓는다.
    onSend(clean).catch(() => {
      setText((now) => now || clean);
      setMessage('댓글을 남기지 못했어요. 다시 보내주세요.');
    });
  }

  function remove(id: string) {
    setAsking(null);
    setMessage(null);
    onDelete(id).catch(() => setMessage('댓글을 지우지 못했어요. 다시 해주세요.'));
  }

  const small = 'inline-flex items-center min-h-11 px-2 -my-2 font-medium underline underline-offset-4';

  return (
    <>
      <h2 className="text-[17px] font-semibold">댓글{comments.length > 0 && ` ${comments.length}`}</h2>
      {comments.length > 0 && (
        <ul aria-label="댓글" className="flex flex-col gap-3.5">
          {comments.map((comment) => {
            const mine = comment.authorId === uid;
            return (
              <li key={comment.id} className={`flex flex-col gap-1 ${mine ? 'items-end' : 'items-start'}`}>
                <p
                  className={`max-w-[85%] px-4 py-2.5 rounded-[20px] text-base leading-6 whitespace-pre-wrap ${
                    mine ? 'bg-blush' : 'bg-white border border-line'
                  }`}
                >
                  {comment.text}
                </p>
                <div className="flex items-center gap-1 px-1.5 text-sm text-mocha">
                  <span>
                    {mine ? '나' : partnerName} · {comment.sending ? '보내는 중' : agoLabel(comment.createdAtMs, now)}
                  </span>
                  {mine &&
                    !comment.sending &&
                    (asking === comment.id ? (
                      <>
                        <button type="button" onClick={() => remove(comment.id)} className={`${small} text-rosewood`}>
                          정말 지우기
                        </button>
                        <button type="button" onClick={() => setAsking(null)} className={small}>
                          그대로 두기
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => setAsking(comment.id)} className={small}>
                        지우기
                      </button>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={send} className="flex items-end gap-2">
        <textarea
          ref={input}
          rows={1}
          value={text}
          maxLength={COMMENT_MAX}
          aria-label="댓글 쓰기"
          onChange={(e) => setText(e.target.value)}
          placeholder={comments.length > 0 ? '댓글 쓰기' : '첫 댓글을 남겨보세요'}
          className="flex-1 min-w-0 max-h-40 px-4 py-[11px] resize-none rounded-2xl border border-line bg-white text-base leading-6"
        />
        <button type="submit" disabled={!clean} className={`${button.primary} w-auto! shrink-0 min-h-12! px-5! rounded-2xl! text-base!`}>
          보내기
        </button>
      </form>
      {message && (
        <p role="alert" className="text-[15px] leading-6 text-rosewood">
          {message}
        </p>
      )}
    </>
  );
}
