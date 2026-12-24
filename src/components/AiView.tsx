import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { WEATHER_REGIONS } from '../data/courses';
import { fetchWeather } from '../hooks/useWeather';
import type { AiRecommendation, Course } from '../types';
import { courseFromAi } from '../utils/courses';
import { PLANNER_LIMITS } from '../utils/planner';
import { BackButton, BottomBar, button, choice, Mascot } from './ui';

const MOODS = ['맛있게 먹기', '조용히 쉬기', '특별한 날', '많이 걷기'];
const BUDGETS = ['5만원 이하', '5~10만원', '10만원 이상'];

interface Props {
  regionKey: string;
  taste: string;
  onTaste: (taste: string) => void;
  onCourse: (course: Course) => void;
  onBack: () => void;
}

export function AiView({ regionKey, taste, onTaste, onCourse, onBack }: Props) {
  const [region, setRegion] = useState(regionKey);
  const [mood, setMood] = useState(MOODS[1]);
  const [budget, setBudget] = useState(BUDGETS[1]);
  const [draftTaste, setDraftTaste] = useState(taste);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const target = WEATHER_REGIONS.find((r) => r.key === region) ?? WEATHER_REGIONS[0];
    onTaste(draftTaste.trim());
    setBusy(true);
    setError(null);
    try {
      // 날씨를 못 불러와도 코스는 만들 수 있게, 모르면 모른다고 보낸다.
      const weather = await fetchWeather(target.key).catch(() => null);
      const res = await fetch('/api/ai/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          region: `${target.group} ${target.district}`,
          weather: weather?.condition,
          temperatureC: weather?.temperatureC,
          vibe: mood,
          budget: `둘이 합쳐서 ${budget}`,
          preference: draftTaste.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as { recommendation?: AiRecommendation; error?: string } | null;
      if (!res.ok || !data?.recommendation?.stops?.length) {
        setError(data?.error ?? '코스를 만들지 못했어요. 잠시 후 다시 눌러주세요.');
        return;
      }
      onCourse(courseFromAi(data.recommendation, target.group, target.district));
    } catch {
      setError('서버와 연결하지 못했어요. 인터넷 연결을 확인해주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} onBlur={() => onTaste(draftTaste.trim())} className="max-w-[480px] mx-auto">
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

        <fieldset className="flex flex-col gap-2.5">
          <legend className="text-[17px] font-semibold mb-2.5">분위기</legend>
          <div className="grid grid-cols-2 gap-2.5">
            {MOODS.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={m === mood}
                onClick={() => setMood(m)}
                className={`min-h-13 rounded-2xl border text-base font-medium ${choice(m === mood)}`}
              >
                {m}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2.5">
          <legend className="text-[17px] font-semibold mb-2.5">둘이 합쳐서</legend>
          <div className="grid grid-cols-3 gap-2.5">
            {BUDGETS.map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={b === budget}
                onClick={() => setBudget(b)}
                className={`min-h-12 rounded-2xl border text-[15px] font-medium ${choice(b === budget)}`}
              >
                {b}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="flex flex-col gap-2.5">
          <span className="text-[17px] font-semibold">윤두빈 취향</span>
          <textarea
            rows={2}
            value={draftTaste}
            maxLength={PLANNER_LIMITS.TASTE}
            onChange={(e) => setDraftTaste(e.target.value)}
            placeholder="예: 파스타를 좋아하고 조용한 곳이 좋아요"
            className="min-h-19 px-4 py-3.5 resize-none rounded-2xl border border-line bg-white text-base leading-6"
          />
        </label>

        {error && (
          <p role="alert" className="px-4 py-3 rounded-2xl bg-blush text-[15px] text-rosewood">
            {error}
          </p>
        )}
      </div>
      <BottomBar>
        <button type="submit" disabled={busy} className={button.primary}>
          {busy ? '코스 고르는 중' : '코스 만들기'}
        </button>
      </BottomBar>
    </form>
  );
}
