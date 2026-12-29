import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { BUDGETS, EATS, LONGS, MOODS, MUSTS, PLAYS, TIMES, toPicks, FIRST_PICKS, type AiPicks } from '../data/aiOptions';
import { WEATHER_REGIONS } from '../data/courses';
import { useAiRun } from '../hooks/useAiRun';
import { useMemory } from '../hooks/useMemory';
import { fetchWeather } from '../hooks/useWeather';
import { recommendCourse } from '../services/aiService';
import type { Course, DiaryEntry } from '../types';
import { courseFromAi } from '../utils/courses';
import { PLANNER_LIMITS } from '../utils/planner';
import { readJson, write } from '../utils/storage';
import { AiLoading } from './AiLoading';
import type { LoadPhoto } from './EntryPhoto';
import { BackButton, BottomBar, button, choice, Mascot } from './ui';

const PICKS_KEY = 'duvin_ai_picks';

interface Props {
  regionKey: string;
  taste: string;
  onTaste: (taste: string) => void;
  /** 로딩 화면의 추억 한 장을 고를 기록들 */
  entries: DiaryEntry[];
  loadPhoto: LoadPhoto;
  today: string;
  onCourse: (course: Course) => void;
  onBack: () => void;
}

/** 결과를 보고 돌아와도 고른 것이 남아 있게 한다. 지역은 오늘 화면의 동네를 바꾸면 그쪽을 따른다. */
function loadPicks(regionKey: string): { picks: AiPicks; region: string } {
  const saved = readJson(() => window.sessionStorage, PICKS_KEY) as { picks?: unknown; region?: unknown; from?: unknown } | null;
  if (!saved?.picks) return { picks: FIRST_PICKS, region: regionKey };
  const region = WEATHER_REGIONS.find((r) => r.key === saved.region)?.key;
  return { picks: toPicks(saved.picks), region: saved.from === regionKey && region ? region : regionKey };
}

const LOOKS = {
  two: { box: 'grid grid-cols-2 gap-2.5', item: 'min-h-13 px-1 text-base' },
  three: { box: 'grid grid-cols-3 gap-2.5', item: 'min-h-12 px-1 text-[15px]' },
  wrap: { box: 'flex flex-wrap gap-2', item: 'min-h-11 px-4 text-[15px]' },
};

function Choices({
  title,
  many = false,
  look,
  options,
  picked,
  onPick,
}: {
  title: string;
  many?: boolean;
  look: keyof typeof LOOKS;
  options: string[];
  picked: string[];
  onPick: (option: string) => void;
}) {
  const id = useId();
  const { box, item } = LOOKS[look];
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2.5">
      <div id={id} className="flex items-baseline justify-between gap-2">
        <span className="text-[17px] leading-6 font-semibold">{title}</span>
        {many && <span className="text-sm text-mocha">여러 개 골라도 돼요</span>}
      </div>
      <div className={box}>
        {options.map((option) => {
          const on = picked.includes(option);
          return (
            <button
              key={option}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(option)}
              className={`rounded-2xl border font-medium ${item} ${choice(on)}`}
            >
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AiView({ regionKey, taste, onTaste, entries, loadPhoto, today, onCourse, onBack }: Props) {
  const [first] = useState(() => loadPicks(regionKey));
  const [picks, setPicks] = useState(first.picks);
  const [region, setRegion] = useState(first.region);
  /** 고치기 전에는 null. 저장된 취향이 늦게 와도 그대로 보인다. */
  const [draftTaste, setDraftTaste] = useState<string | null>(null);
  const [error, setError] = useState<{ why: string } | null>(null);
  const { progress, run, cancel } = useAiRun();
  const memory = useMemory(entries, loadPhoto);

  const { long, time, eats, plays, musts } = picks;
  const extras = [long, time, ...eats, ...plays, ...musts].filter(Boolean);
  const [more, setMore] = useState(extras.length > 0);
  const moreId = useId();

  /** 로딩 화면에서 돌아왔을 때 보던 곳으로 돌아간다. */
  const scrollBack = useRef<number | null>(null);
  const alert = useRef<HTMLDivElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const loading = progress !== null;
  useEffect(() => {
    if (loading || scrollBack.current === null) return;
    window.scrollTo(0, scrollBack.current);
    scrollBack.current = null;
    submitButton.current?.focus({ preventScroll: true });
  }, [loading]);
  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: 'center' });
  }, [error]);

  useEffect(() => {
    write(() => window.sessionStorage, PICKS_KEY, JSON.stringify({ picks, region, from: regionKey }));
  }, [picks, region, regionKey]);

  type Many = 'moods' | 'eats' | 'plays' | 'musts';
  const flip = (key: Many) => (option: string) =>
    setPicks((p) => ({ ...p, [key]: p[key].includes(option) ? p[key].filter((x) => x !== option) : [...p[key], option] }));
  /** 안 골라도 되는 항목은 다시 누르면 빠진다. */
  const swap = (key: 'long' | 'time') => (option: string) => setPicks((p) => ({ ...p, [key]: p[key] === option ? '' : option }));

  const shownTaste = draftTaste ?? taste;
  const saveTaste = () => {
    if (draftTaste !== null) onTaste(draftTaste.trim());
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const target = WEATHER_REGIONS.find((r) => r.key === region) ?? WEATHER_REGIONS[0];
    saveTaste();
    setError(null);
    scrollBack.current = window.scrollY;
    try {
      const course = await run(async (signal, onStops) => {
        // 날씨를 못 불러와도 코스는 만들 수 있게, 모르면 모른다고 보낸다.
        const weather = await fetchWeather(target.key).catch(() => null);
        const ask = { region: `${target.group} ${target.district}`, weather, picks: toPicks(picks), taste: shownTaste.trim() };
        return courseFromAi(await recommendCourse(ask, signal, onStops), target.group, target.district);
      });
      if (course) onCourse(course);
    } catch (problem) {
      setError({ why: problem instanceof Error ? problem.message : '' });
    }
  }

  if (progress) return <AiLoading progress={progress} memory={memory} today={today} onCancel={cancel} />;

  return (
    <form onSubmit={submit} onBlur={saveTaste} className="max-w-[480px] mx-auto">
      <div className="flex flex-col gap-6 pb-32 md:pb-4">
        <header className="flex flex-col gap-3 -mt-1">
          <BackButton onClick={onBack} className="-ml-2.5" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <h1 className="text-[30px] leading-[38px]">
                두빈씨 취향
                <br />
                적으세요
              </h1>
              <p className="text-[15px] text-mocha">날씨는 알아서 맞춰 드려요</p>
            </div>
            <Mascot variant="weather" className="size-28" />
          </div>
        </header>

        <label className="flex flex-col gap-2.5">
          <span className="text-[17px] font-semibold">어디로</span>
          <span className="relative block">
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="appearance-none w-full h-13 pl-4 pr-11 rounded-2xl border border-line bg-white text-base"
            >
              {WEATHER_REGIONS.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.group} {r.district}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" className="absolute right-4 top-4 size-5 text-mocha pointer-events-none" />
          </span>
        </label>

        <Choices title="분위기" many look="two" options={MOODS} picked={picks.moods} onPick={flip('moods')} />
        <Choices
          title="둘이 합쳐서"
          look="three"
          options={BUDGETS}
          picked={[picks.budget]}
          onPick={(budget) => setPicks((p) => ({ ...p, budget }))}
        />

        <label className="flex flex-col gap-2.5">
          <span className="text-[17px] font-semibold">윤두빈 취향</span>
          <textarea
            rows={2}
            value={shownTaste}
            maxLength={PLANNER_LIMITS.TASTE}
            onChange={(e) => setDraftTaste(e.target.value)}
            placeholder="예: 파스타를 좋아하고 조용한 곳이 좋아요"
            className="min-h-19 px-4 py-3.5 resize-none rounded-2xl border border-line bg-white text-base leading-6"
          />
        </label>

        <section className="flex flex-col gap-5.5 -mx-2 px-4 pt-4 pb-4.5 rounded-3xl bg-soft">
          <button
            type="button"
            aria-expanded={more}
            aria-controls={moreId}
            onClick={() => setMore(!more)}
            className="flex items-center justify-between gap-3 min-h-12 text-left"
          >
            <span className="flex flex-col min-w-0">
              <span className="font-title text-[22px] leading-[29px]">더 고르기</span>
              <span className="text-sm leading-5 text-mocha">
                {!more && extras.length > 0 ? extras.join(', ') : '안 골라도 돼요. AI가 알아서 정해요'}
              </span>
            </span>
            <span aria-hidden="true" className="grid place-items-center size-11 shrink-0">
              <ChevronDown className={`size-6 transition-transform motion-reduce:transition-none ${more ? 'rotate-180' : ''}`} />
            </span>
          </button>
          <div id={moreId} hidden={!more} className={more ? 'flex flex-col gap-6' : undefined}>
            <Choices title="얼마나 놀까" look="three" options={LONGS} picked={[long]} onPick={swap('long')} />
            <Choices title="언제 만날까" look="three" options={TIMES} picked={[time]} onPick={swap('time')} />
            <Choices title="뭐 먹을까" many look="wrap" options={EATS} picked={eats} onPick={flip('eats')} />
            <Choices title="뭐 하고 놀까" many look="wrap" options={PLAYS} picked={plays} onPick={flip('plays')} />
            <Choices title="이건 꼭" many look="wrap" options={MUSTS} picked={musts} onPick={flip('musts')} />
          </div>
        </section>

        {error && (
          <div ref={alert} role="alert" className="px-4 py-3 rounded-2xl bg-blush text-rosewood">
            <p className="text-base leading-6 font-semibold">코스를 못 만들었두😢 다시 눌러두</p>
            {error.why && <p className="mt-0.5 text-[15px] leading-[22px]">{error.why}</p>}
          </div>
        )}
      </div>
      <BottomBar>
        <button ref={submitButton} type="submit" className={button.primary}>
          코스 만들기
        </button>
      </BottomBar>
    </form>
  );
}
