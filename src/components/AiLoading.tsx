import { useEffect, useRef } from 'react';
import type { AiProgress } from '../hooks/useAiRun';
import type { Memory } from '../hooks/useMemory';
import { wordsAt } from '../utils/aiPace';
import { shortDate } from '../utils/dates';
import { button, Mascot } from './ui';

interface Props {
  progress: AiProgress;
  memory: Memory | null;
  today: string;
  onCancel: () => void;
}

/** 코스를 만드는 동안 보여주는 화면. 직접 올린 사진이 없으면 추억 한 장 대신 곰돌이와 토끼가 나온다. */
export function AiLoading({ progress, memory, today, onCancel }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, []);
  const percent = Math.floor(progress.percent);

  return (
    <div className="flex flex-col max-w-[480px] mx-auto min-h-[calc(100dvh-44px)] md:min-h-[calc(100dvh-145px)]">
      <div className="flex-1 flex flex-col justify-center">
        <h1 ref={title} tabIndex={-1} className="text-[28px] leading-9 text-center outline-none">
          둘이 갈 데 찾는 중이두
        </h1>

        {memory ? (
          <section
            aria-label="추억 한 장"
            className="flex gap-4 mt-8 p-3.5 bg-white -rotate-2 shadow-[0_8px_24px_rgb(58_40_35/0.16)] [@media(max-height:680px)]:mt-5"
          >
            <div className="flex-1 min-w-0 flex flex-col justify-between gap-2 pt-1.5 pb-1 pl-1">
              <div className="flex flex-col gap-2">
                <p className="text-sm leading-5 font-semibold text-rosewood">추억 한 장</p>
                <p className="font-title text-[25px] leading-[33px]">
                  이날
                  <br />
                  기억나?
                </p>
              </div>
              <p className="text-[15px] leading-[22px] text-mocha">
                {shortDate(memory.entry.visitedDate, today)}
                <span className="line-clamp-3 text-balance wrap-anywhere">{memory.entry.title}</span>
              </p>
            </div>
            <img
              src={memory.photo}
              alt={`${memory.entry.title} 사진`}
              className="w-[58%] h-[228px] shrink-0 object-cover [@media(max-height:680px)]:h-[172px]"
            />
          </section>
        ) : (
          <Mascot variant="date" className="self-center size-56 mt-8 [@media(max-height:680px)]:size-40 [@media(max-height:680px)]:mt-5" />
        )}

        <div className="flex items-baseline justify-between mt-11 [@media(max-height:680px)]:mt-6">
          <p className="font-title text-[44px] leading-[48px] text-rose">{percent}%</p>
          {progress.seconds !== null && <p className="text-base text-mocha">약 {progress.seconds}초 남음</p>}
        </div>
        <div
          role="progressbar"
          aria-label="코스 만드는 중"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-3.5 mt-2.5 rounded-full bg-soft overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-rose transition-[width] duration-150 ease-linear motion-reduce:transition-none"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
        <p role="status" className="mt-7 text-xl leading-[30px] font-semibold text-center [@media(max-height:680px)]:mt-4">
          {wordsAt(progress.percent, progress.late)}
        </p>
        <p className="mt-1.5 text-[15px] leading-[23px] text-mocha text-center">윤두빈 급하게 있지 말고 기다려라.</p>
      </div>
      <button type="button" onClick={onCancel} className={`${button.text} self-center mt-4 px-5 text-base mb-[env(safe-area-inset-bottom)]`}>
        그만 만들기
      </button>
    </div>
  );
}
