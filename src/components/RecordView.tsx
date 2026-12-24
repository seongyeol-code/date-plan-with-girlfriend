import { useEffect, useRef, useState } from 'react';
import { Camera, Heart } from 'lucide-react';
import type { PhotoChange } from '../hooks/useCoupleData';
import { shrinkPhoto } from '../services/photoService';
import type { DatePlan, DiaryDraft, DiaryEntry, WeatherCondition } from '../types';
import { longDate } from '../utils/dates';
import { DIARY_LIMITS, RATING_WORDS, splitPlaces, validateDiary, type DiaryErrors } from '../utils/diary';
import type { LoadPhoto } from './EntryPhoto';
import { courseIdByName } from '../utils/courses';
import { BackButton, BottomBar, button, CoursePhoto, Mascot } from './ui';

interface Props {
  today: string;
  /** 고칠 기록. 새로 쓰는 중이면 null */
  entry: DiaryEntry | null;
  /** 잡아 둔 일정에서 넘어왔으면 그 일정 */
  plan: DatePlan | null;
  weather: WeatherCondition | null;
  loadPhoto: LoadPhoto;
  onSave: (draft: DiaryDraft, photo: PhotoChange) => Promise<void>;
  onDelete: () => Promise<void>;
  onBack: () => void;
}

function startDraft({ today, entry, plan, weather }: Pick<Props, 'today' | 'entry' | 'plan' | 'weather'>): DiaryDraft {
  if (entry) return entry;
  return {
    title: plan?.title ?? '',
    visitedDate: plan && plan.date <= today ? plan.date : today,
    regionGroup: plan?.regionGroup ?? '서울',
    areaName: plan?.areaName ?? '',
    weather: weather ?? 'sunny',
    setting: plan?.setting ?? 'hybrid',
    places: plan?.stops.filter((s) => s.kind === 'place').map((s) => s.place) ?? [],
    rating: 5,
    memo: '',
    photoKey: plan?.photoKey ?? 'seongsu',
  };
}

export function RecordView(props: Props) {
  const { today, entry, plan, loadPhoto, onSave, onDelete, onBack } = props;
  const [draft, setDraft] = useState<DiaryDraft>(() => startDraft(props));
  const [placesText, setPlacesText] = useState(() => draft.places.join(', '));
  const [open, setOpen] = useState(!entry && !plan);
  const [errors, setErrors] = useState<DiaryErrors>({});
  const [photo, setPhoto] = useState<string | null>(null);
  const [change, setChange] = useState<PhotoChange>({ type: 'keep' });
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const entryId = entry?.id;
  const ownerId = entry?.ownerId;
  const updatedAtMs = entry?.updatedAtMs ?? 0;
  useEffect(() => {
    if (!entryId || !ownerId) return;
    let alive = true;
    void loadPhoto({ id: entryId, ownerId, updatedAtMs }).then((data) => {
      if (alive) setPhoto(data);
    });
    return () => {
      alive = false;
    };
  }, [entryId, ownerId, updatedAtMs, loadPhoto]);

  async function choosePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMessage(null);
    try {
      const data = await shrinkPhoto(file);
      setPhoto(data);
      setChange({ type: 'set', data });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '사진을 불러오지 못했어요.');
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const result = validateDiary({ ...draft, places: splitPlaces(placesText) });
    setErrors(result.errors);
    if (!result.clean) {
      setOpen(true);
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await onSave(result.clean, change);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '저장하지 못했어요. 다시 눌러주세요.');
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await onDelete();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '지우지 못했어요. 다시 눌러주세요.');
      setBusy(false);
    }
  }

  const field = 'w-full h-12 px-4 rounded-2xl border border-line bg-white text-base';

  return (
    <form onSubmit={submit} noValidate className="max-w-[480px] mx-auto">
      <div className="flex flex-col gap-6 pb-32 md:pb-4">
        <header className="flex flex-col gap-3 -mt-1">
          <BackButton onClick={onBack} className="-ml-2.5" />
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-[30px] leading-[38px]">
              {entry ? (
                <>
                  다시 보는
                  <br />그날의 데이트
                </>
              ) : (
                <>
                  오늘 데이트
                  <br />
                  어땠두
                </>
              )}
            </h1>
            <Mascot variant="diary" className="size-28" />
          </div>
        </header>

        {open ? (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-2">
              <span className="text-[17px] font-semibold">어디 다녀왔어요?</span>
              <input
                value={draft.title}
                maxLength={DIARY_LIMITS.TITLE}
                aria-invalid={Boolean(errors.title)}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="예: 성수 주말 브런치"
                className={field}
              />
              {errors.title && (
                <span role="alert" className="text-[15px] text-rosewood">
                  {errors.title}
                </span>
              )}
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-[17px] font-semibold">언제</span>
              <input
                type="date"
                max={today}
                value={draft.visitedDate}
                aria-invalid={Boolean(errors.visitedDate)}
                onChange={(e) => setDraft({ ...draft, visitedDate: e.target.value })}
                className={field}
              />
              {errors.visitedDate && (
                <span role="alert" className="text-[15px] text-rosewood">
                  {errors.visitedDate}
                </span>
              )}
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-[17px] font-semibold">들른 곳 (안 적어도 돼요)</span>
              <input
                value={placesText}
                onChange={(e) => setPlacesText(e.target.value)}
                placeholder="쉼표로 나눠 적어요"
                className={field}
              />
            </label>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={`${draft.title}, ${longDate(draft.visitedDate)}. 고치기`}
            className="flex items-center gap-3.5 w-full p-3 pr-4 rounded-[20px] border border-line bg-white text-left"
          >
            <CoursePhoto
              photoKey={draft.photoKey}
              courseId={courseIdByName(draft.title)}
              decorative
              className="size-14 rounded-[14px] shrink-0"
            />
            <span className="flex flex-col flex-1 gap-0.5 min-w-0">
              <span className="text-[17px] leading-6 font-semibold truncate">{draft.title}</span>
              <span className="text-[15px] text-mocha">{longDate(draft.visitedDate)}</span>
            </span>
            <span className="text-[15px] font-semibold text-rose">고치기</span>
          </button>
        )}

        <div className="flex flex-col gap-2">
          <input ref={fileInput} type="file" accept="image/*" onChange={choosePhoto} className="hidden" aria-hidden="true" tabIndex={-1} />
          {photo ? (
            <>
              <img src={photo} alt="올린 사진" className="w-full max-h-[420px] object-cover rounded-[22px]" />
              <div className="flex justify-center gap-2">
                <button type="button" onClick={() => fileInput.current?.click()} className={button.text}>
                  다른 사진
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhoto(null);
                    setChange({ type: 'remove' });
                  }}
                  className={button.text}
                >
                  사진 빼기
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="flex flex-col items-center justify-center gap-2 h-52 rounded-[22px] border-[1.5px] border-dashed border-mocha bg-white text-base font-semibold"
            >
              <Camera aria-hidden="true" className="size-[30px] text-rose" strokeWidth={1.8} />
              우리 사진 올리기
            </button>
          )}
        </div>

        <div role="radiogroup" aria-label="만족도" className="flex items-center justify-between">
          <p className="text-[17px] font-semibold">{RATING_WORDS[draft.rating]}</p>
          <div className="flex -mr-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={n === draft.rating}
                aria-label={`하트 ${n}개, ${RATING_WORDS[n]}`}
                onClick={() => setDraft({ ...draft, rating: n })}
                className="grid place-items-center size-11 text-rose"
              >
                <Heart aria-hidden="true" className="size-[30px]" strokeWidth={1.6} fill={n <= draft.rating ? 'currentColor' : '#fff'} />
              </button>
            ))}
          </div>
        </div>

        <label className="flex flex-col gap-2.5">
          <span className="text-[17px] font-semibold">한 줄 남기기</span>
          <textarea
            rows={draft.memo.length > 60 ? 5 : 2}
            value={draft.memo}
            maxLength={DIARY_LIMITS.MEMO}
            onChange={(e) => setDraft({ ...draft, memo: e.target.value })}
            placeholder="가장 좋았던 순간은 언제였어요?"
            className="min-h-19 px-4 py-3.5 resize-none rounded-2xl border border-line bg-white text-base leading-6"
          />
        </label>

        {message && (
          <p role="alert" className="px-4 py-3 rounded-2xl bg-blush text-[15px] text-rosewood">
            {message}
          </p>
        )}

        {entry &&
          (confirming ? (
            <div className="flex flex-col gap-3 p-4 rounded-[20px] bg-blush">
              <p className="text-base">이 기록과 사진을 지울까요? 되돌릴 수 없어요.</p>
              <div className="grid grid-cols-2 gap-2.5">
                <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={`${button.soft} bg-white!`}>
                  그대로 두기
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={remove}
                  className={`${button.primary} min-h-12! rounded-2xl! text-base!`}
                >
                  지우기
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className={`${button.text} self-center`}>
              이 기록 지우기
            </button>
          ))}
      </div>

      <BottomBar>
        <button type="submit" disabled={busy} className={button.primary}>
          {busy ? '저장하는 중' : entry ? '고친 내용 저장' : '다이어리에 남기기'}
        </button>
      </BottomBar>
    </form>
  );
}
