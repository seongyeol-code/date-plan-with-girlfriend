import { useState } from 'react';
import { Bell, ChevronRight, Copy, Heart, MessageCircle, Plus } from 'lucide-react';
import type { CoupleStatus } from '../hooks/useCouple';
import type { Push } from '../hooks/usePush';
import type { Route } from '../hooks/useRoute';
import type { DatePlan, DiaryEntry } from '../types';
import { ddayLabel, daysTogether, isIsoDate, planDateLabel, shortDate, upcomingAnniversaries } from '../utils/dates';
import { withAnd } from '../utils/couple';
import { emojiOf, HEART } from '../utils/emoji';
import { tally, type EntryFeedback } from '../utils/reactions';
import { EntryPhoto, type LoadPhoto } from './EntryPhoto';
import { PWAInstallButton } from './PWAInstallButton';
import { button, CoursePhoto, Mascot, Sheet } from './ui';

interface Props {
  today: string;
  uid: string | null;
  coupleStatus: CoupleStatus;
  partnerId: string | null;
  partnerName: string;
  loading: boolean;
  plans: DatePlan[];
  entries: DiaryEntry[];
  firstMetDate: string;
  onFirstMetDate: (date: string) => void;
  onAuth: () => void;
  loadPhoto: LoadPhoto;
  feedbackOf: (entryId: string) => EntryFeedback;
  /** 상대가 새로 남긴 이모지나 댓글이 있는지 */
  isNew: (entryId: string) => boolean;
  push: Push;
  go: (route: Route) => void;
}

const CONNECT_LABEL: Record<CoupleStatus, string> = {
  loading: '둘이 연결하기',
  none: '둘이 연결하기',
  waiting: '초대 보냄',
  active: '연결됨',
  failed: '둘이 연결하기',
  denied: '둘이 연결하기',
};

export function UsView(props: Props) {
  const { today, uid, coupleStatus, partnerId, partnerName, loading, plans, entries, firstMetDate, onFirstMetDate, onAuth, loadPhoto, feedbackOf, isNew, push, go } = props;
  const [editingMet, setEditingMet] = useState(false);
  const [met, setMet] = useState(firstMetDate);
  const [next, ...later] = plans;
  const anniversaries = upcomingAnniversaries(today, firstMetDate, 2);
  const editMet = () => {
    setMet(firstMetDate);
    setEditingMet(true);
  };
  const box = 'flex flex-col gap-0.5 px-3.5 py-3 rounded-[18px] border border-line bg-white text-left';

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 text-[32px] leading-10 wrap-anywhere">{withAnd(partnerName || '두빈')} 나</h1>
        <div className="flex items-center gap-2 shrink-0">
          {coupleStatus === 'active' && (
            <button
              type="button"
              onClick={() => go({ view: 'alerts' })}
              aria-label="알림 설정"
              className="grid place-items-center size-11 rounded-full border border-line bg-white hover:bg-soft transition-colors"
            >
              <Bell aria-hidden="true" className="size-6" strokeWidth={1.8} />
            </button>
          )}
          <button type="button" onClick={uid ? () => go({ view: 'connect', id: 'start' }) : onAuth} className={button.pill}>
            {uid ? CONNECT_LABEL[coupleStatus] : 'Google 로그인'}
          </button>
        </div>
      </header>

      {push.inviting && (
        <section aria-labelledby="alerts-title" className="flex flex-col gap-3.5 p-[18px] rounded-3xl border border-line bg-white">
          <div className="flex items-center gap-3.5">
            <img src="/pwa-192x192.png" alt="" className="size-15 rounded-2xl shrink-0" />
            <div className="flex flex-col gap-1">
              <h2 id="alerts-title" className="font-title text-[21px] leading-7">
                {partnerName} 소식, 바로 알려줄까요?
              </h2>
              <p className="text-[15px] leading-[23px] text-mocha">댓글이 달리거나 데이트 전날이면 앱을 닫아 둬도 알려줘요.</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" disabled={push.busy} onClick={push.later} className={button.soft}>
              나중에
            </button>
            <button type="button" disabled={push.busy} onClick={push.turnOn} className={`${button.primary} min-h-12! rounded-2xl! text-base!`}>
              {push.busy ? '켜는 중' : '알림 켜기'}
            </button>
          </div>
        </section>
      )}

      <div className="grid gap-6 md:grid-cols-2 md:items-start">
        {next ? (
          <section aria-label="다음 데이트" className="flex flex-col gap-4 p-[18px] rounded-3xl bg-blush">
            <div className="flex items-center gap-3.5">
              <div className="flex flex-col flex-1 gap-1 min-w-0">
                <p className="text-[15px] font-semibold text-rosewood">{planDateLabel(next.date, today)}</p>
                <h2 className="font-title text-[23px] leading-[30px]">{next.title}</h2>
              </div>
              <CoursePhoto
                photoKey={next.photoKey}
                courseId={next.courseId}
                decorative
                className="size-18 rounded-[18px] shrink-0"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" onClick={() => go({ view: 'plan', id: next.id })} className={`${button.soft} bg-white!`}>
                코스 보기
              </button>
              <button
                type="button"
                onClick={() => go({ view: 'record', id: next.id })}
                className={`${button.primary} min-h-12! rounded-2xl! text-base!`}
              >
                다녀왔어요
              </button>
            </div>
            {later.length > 0 && (
              <ul className="flex flex-col">
                {later.map((plan) => (
                  <li key={plan.id}>
                    <button
                      type="button"
                      onClick={() => go({ view: 'plan', id: plan.id })}
                      className="flex items-center justify-between gap-2 w-full min-h-11 text-left text-[15px]"
                    >
                      <span className="truncate">
                        <span className="font-semibold">{shortDate(plan.date, today)}</span> {plan.title}
                      </span>
                      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-mocha" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <section aria-label="다음 데이트" className="flex items-center gap-4 p-[18px] rounded-3xl bg-blush">
            <Mascot variant="date" className="size-20 rounded-[20px]!" />
            <div className="flex flex-col items-start gap-2">
              <p className="text-base leading-6">아직 잡은 데이트가 없어요.</p>
              <button type="button" onClick={() => go({ view: 'courses' })} className={button.pill}>
                코스 고르러 가기
              </button>
            </div>
          </section>
        )}

        <section aria-label="기념일" className="grid grid-cols-3 gap-2.5">
          {anniversaries.map((a) => (
            <div key={a.label} className={box}>
              <p className="text-sm text-mocha truncate">{a.label}</p>
              <p className="font-title text-[22px] leading-7">{ddayLabel(a.daysLeft)}</p>
            </div>
          ))}
          {firstMetDate ? (
            <button type="button" onClick={editMet} className={box}>
              <span className="text-sm text-mocha">우리 만난 지</span>
              <span className="font-title text-[22px] leading-7">{daysTogether(firstMetDate, today)}일</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={editMet}
              className="px-2 py-3 rounded-[18px] border-[1.5px] border-dashed border-mocha text-[15px] leading-[21px] font-medium"
            >
              처음 만난 날
              <br />
              적기
            </button>
          )}
        </section>
      </div>

      <section aria-label="다녀온 데이트" className="flex flex-col gap-3.5">
        <div className="flex items-center justify-between">
          <h2 className="font-title text-[23px] leading-[30px]">다녀온 데이트</h2>
          <button
            type="button"
            onClick={() => go({ view: 'record', id: 'new' })}
            className="inline-flex items-center gap-1 min-h-11 text-base font-semibold text-rose"
          >
            <Plus aria-hidden="true" className="size-[18px]" strokeWidth={2.6} />
            기록
          </button>
        </div>
        {loading ? (
          <p role="status" className="py-10 text-center text-base text-mocha">
            기록을 불러오고 있어요
          </p>
        ) : entries.length > 0 ? (
          <ul className="grid grid-cols-2 md:grid-cols-4 gap-x-3.5 gap-y-[18px]">
            {entries.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => go({ view: 'entry', id: entry.id })}
                  className="flex flex-col gap-2.5 w-full text-left group"
                >
                  <span className="relative">
                    <EntryPhoto entry={entry} loadPhoto={loadPhoto} className="block w-full h-52 rounded-[20px]" />
                    {isNew(entry.id) && (
                      <span className="absolute left-2.5 top-2.5 px-2.5 py-0.5 rounded-full bg-rose text-white text-sm font-semibold">
                        새 소식
                      </span>
                    )}
                    {(entry.photoIds?.length ?? 0) > 1 && (
                      <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 h-6 px-2 rounded-full bg-ink/78 text-white text-sm font-semibold">
                        <Copy aria-hidden="true" className="size-3.5" strokeWidth={2.2} />
                        <span className="sr-only">사진</span>
                        {entry.photoIds?.length}
                        <span className="sr-only">장</span>
                      </span>
                    )}
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <span className="text-base leading-[23px] font-semibold line-clamp-2 group-hover:text-rose">{entry.title}</span>
                    <span className="text-sm text-mocha">
                      {shortDate(entry.visitedDate, today)}
                      {partnerId === entry.ownerId && ` · ${partnerName}`}
                    </span>
                    <FeedbackCounts {...feedbackOf(entry.id)} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <Mascot variant="diary" className="size-32" />
            <p className="text-base leading-6">첫 데이트를 남겨볼까요?</p>
          </div>
        )}
        {!uid && entries.length > 0 && (
          <p className="text-[15px] leading-6 text-mocha">
            지금은 이 기기에만 저장돼요. Google로 로그인하면 여기 있는 기록도 함께 계정으로 옮겨져요.
          </p>
        )}
      </section>

      <PWAInstallButton variant="card" />

      <Sheet open={editingMet} title="처음 만난 날" onClose={() => setEditingMet(false)}>
        <label className="flex flex-col gap-2 text-base">
          <span className="sr-only">처음 만난 날</span>
          <input
            type="date"
            max={today}
            value={met}
            onChange={(e) => setMet(e.target.value)}
            className="w-full h-13 px-4 rounded-2xl border border-line bg-white text-base"
          />
        </label>
        <button
          type="button"
          disabled={!isIsoDate(met) || met > today}
          onClick={() => {
            onFirstMetDate(met);
            setEditingMet(false);
          }}
          className={button.primary}
        >
          저장하기
        </button>
        {firstMetDate && (
          <button
            type="button"
            onClick={() => {
              onFirstMetDate('');
              setMet('');
              setEditingMet(false);
            }}
            className={`${button.text} self-center`}
          >
            지우기
          </button>
        )}
      </Sheet>
    </div>
  );
}

function FeedbackCounts({ reactions, comments }: EntryFeedback) {
  if (reactions.length + comments.length === 0) return null;
  const all = tally(reactions);
  const likes = all.find((t) => t.emoji === HEART)?.authorIds.length ?? 0;
  const emojis = all.filter((t) => t.emoji !== HEART).slice(0, 3);
  const item = 'inline-flex items-center gap-1';
  return (
    <span className="flex items-center gap-2.5 text-sm text-mocha">
      {likes > 0 && (
        <span className={item}>
          <Heart aria-hidden="true" className="size-4 text-rose" fill="currentColor" />
          <span className="sr-only">좋아요</span>
          {likes}
        </span>
      )}
      {comments.length > 0 && (
        <span className={item}>
          <MessageCircle aria-hidden="true" className="size-4" strokeWidth={2} />
          <span className="sr-only">댓글</span>
          {comments.length}
        </span>
      )}
      {emojis.length > 0 && <span className="tracking-wide">{emojis.map((t) => emojiOf(t.emoji))}</span>}
    </span>
  );
}
