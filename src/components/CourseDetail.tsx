import { useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import { SETTING_LABELS } from '../data/courses';
import { LICENSE_URLS, photoOf, photoPageUrl } from '../data/photos';
import type { Course } from '../types';
import { isIsoDate, longDate, quickDays } from '../utils/dates';
import { kakaoMapSearchUrl } from '../utils/kakaoMap';
import { BackButton, BottomBar, button, choice, CoursePhoto, SaveButton, Sheet } from './ui';

interface Props {
  course: Course;
  today: string;
  /** 이미 잡아 둔 일정으로 열었으면 그 날짜 */
  plannedDate: string | null;
  saved: boolean;
  onToggleSaved: (() => void) | null;
  onPickDate: (date: string) => void;
  onCancelPlan: () => void;
  onBack: () => void;
}

export function CourseDetail({
  course,
  today,
  plannedDate,
  saved,
  onToggleSaved,
  onPickDate,
  onCancelPlan,
  onBack,
}: Props) {
  const [open, setOpen] = useState(false);
  const [photoShown, setPhotoShown] = useState(true);
  const photo = photoShown ? photoOf(course.id) : null;
  const days = quickDays(today);
  const [date, setDate] = useState(plannedDate ?? days[1].iso);
  const quick = days.find((d) => d.iso === date);
  const valid = isIsoDate(date) && date >= today;

  return (
    <div className="max-w-[480px] mx-auto">
      <div className="relative -mx-5 -mt-5 md:mx-0 md:mt-0">
        <CoursePhoto
          photoKey={course.photoKey}
          courseId={course.id}
          large
          onShown={setPhotoShown}
          className="block w-full h-[clamp(190px,32vh,280px)] md:rounded-3xl"
        />
        <BackButton onClick={onBack} className="absolute left-4 top-4 bg-white" />
        {onToggleSaved && (
          <SaveButton saved={saved} name={course.name} onToggle={onToggleSaved} className="absolute right-4 top-4 bg-white" />
        )}
      </div>

      <div className="flex flex-col gap-[22px] pt-5 pb-32 md:pb-4">
        <header className="flex flex-col gap-1.5">
          <h1 className="text-[28px] leading-9">{course.name}</h1>
          <p className="text-base text-mocha">
            {course.district} · {SETTING_LABELS[course.setting]}
            {course.duration && ` · ${course.duration}`}
          </p>
          {plannedDate && <p className="text-base font-semibold text-rosewood">{longDate(plannedDate)}에 가기로 했어요</p>}
        </header>

        <ol className="flex flex-col">
          {course.stops.map((stop, i) => (
            <li key={`${i}-${stop.place}`} className="grid grid-cols-[32px_minmax(0,1fr)_auto] gap-x-3">
              <span aria-hidden="true" className="flex flex-col items-center">
                <span className="grid place-items-center size-8 shrink-0 rounded-full bg-blush text-rosewood font-semibold">
                  {i + 1}
                </span>
                {i < course.stops.length - 1 && <span className="flex-1 w-0.5 bg-line" />}
              </span>
              <div className="flex flex-col gap-0.5 pt-0.5 pb-6">
                <h2 className="text-lg leading-[26px] font-semibold">{stop.place}</h2>
                <p className="text-[15px] leading-[23px] text-mocha">{stop.note}</p>
              </div>
              <a
                href={kakaoMapSearchUrl(stop.query)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={stop.kind === 'pick' ? `${stop.place} 카카오맵에서 고르기` : `${stop.place} 카카오맵에서 보기`}
                className={`${button.pill} self-start -mt-1 px-3.5!`}
              >
                {stop.kind === 'pick' ? (
                  <Search aria-hidden="true" className="size-[17px] text-rose" strokeWidth={2.2} />
                ) : (
                  <MapPin aria-hidden="true" className="size-[17px] text-rose" strokeWidth={2.2} />
                )}
                {stop.kind === 'pick' ? '고르기' : '지도'}
              </a>
            </li>
          ))}
        </ol>

        {course.tip && <p className="-mt-2 px-4 py-3.5 rounded-[18px] bg-soft text-[15px] leading-[23px]">{course.tip}</p>}

        {plannedDate && (
          <button type="button" onClick={onCancelPlan} className={`${button.text} self-center`}>
            이 일정 지우기
          </button>
        )}

        {photo && (
          <p className="text-[13px] leading-5 text-mocha">
            사진: {photo.subject} ·{' '}
            <a href={photoPageUrl(photo)} target="_blank" rel="noopener noreferrer" className="py-1 underline underline-offset-2">
              {photo.author}
            </a>{' '}
            ·{' '}
            <a
              href={LICENSE_URLS[photo.license]}
              target="_blank"
              rel="noopener noreferrer"
              className="py-1 underline underline-offset-2"
            >
              {photo.license}
            </a>{' '}
            (일부를 잘랐어요)
          </p>
        )}
      </div>

      <BottomBar>
        <button type="button" onClick={() => setOpen(true)} className={button.primary}>
          {plannedDate ? '날짜 바꾸기' : '언제 갈까?'}
        </button>
      </BottomBar>

      <Sheet open={open} title="언제 갈까?" onClose={() => setOpen(false)}>
        <div role="group" aria-label="날짜" className="grid grid-cols-2 gap-2.5">
          {days.map((d) => (
            <button
              key={d.iso}
              type="button"
              aria-pressed={d.iso === date}
              onClick={() => setDate(d.iso)}
              className={`flex flex-col items-center justify-center min-h-16 rounded-[18px] border ${choice(d.iso === date)}`}
            >
              <span className="text-[17px] leading-6 font-semibold">{d.label}</span>
              <span className="text-sm">{longDate(d.iso).replace(/ .요일$/, '')}</span>
            </button>
          ))}
        </div>
        <label className="flex items-center justify-between gap-3 text-base font-medium">
          다른 날
          <input
            type="date"
            min={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-12 px-3.5 rounded-2xl border border-line bg-white text-base"
          />
        </label>
        <button
          type="button"
          disabled={!valid}
          onClick={() => {
            setOpen(false);
            onPickDate(date);
          }}
          className={button.primary}
        >
          {valid ? `${quick ? quick.phrase : `${longDate(date).replace(/ .요일$/, '')}에`} 가기로 해요` : '오늘부터 고를 수 있어요'}
        </button>
      </Sheet>
    </div>
  );
}
