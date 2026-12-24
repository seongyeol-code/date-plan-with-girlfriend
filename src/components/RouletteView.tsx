import { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { ALL_COURSES, defaultDistricts } from '../data/courses';
import type { Course, RegionGroup } from '../types';
import { courseForDistrict } from '../utils/courses';
import { PLANNER_LIMITS } from '../utils/planner';
import { spinTo, winningIndex } from '../utils/wheel';
import { BackButton, button, choice, Sheet } from './ui';

const SPIN_MS = 3400;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 분홍과 흰색을 번갈아 칠한다. 홀수면 마지막 칸이 첫 칸과 붙으므로 다른 색을 쓴다. */
function wheelColors(count: number): string {
  const slice = 360 / count;
  const stops = Array.from({ length: count }, (_, i) => {
    const color = count % 2 === 1 && i === count - 1 ? '#f8ece2' : i % 2 === 0 ? '#fbd9e0' : '#ffffff';
    return `${color} ${i * slice}deg ${(i + 1) * slice}deg`;
  });
  return `conic-gradient(${stops.join(', ')})`;
}

interface Props {
  pools: Record<RegionGroup, string[]>;
  onPoolChange: (region: RegionGroup, labels: string[]) => void;
  onOpenCourse: (course: Course) => void;
  onBack: () => void;
}

export function RouletteView({ pools, onPoolChange, onOpenCourse, onBack }: Props) {
  const [region, setRegion] = useState<RegionGroup>('서울');
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const pool = pools[region];
  const slice = 360 / pool.length;
  const course = winner ? courseForDistrict(ALL_COURSES, region, winner) : null;

  function changeRegion(next: RegionGroup) {
    setRegion(next);
    setWinner(null);
    setRotation(0);
  }

  function spin() {
    if (spinning) return;
    const target = Math.floor(Math.random() * pool.length);
    const next = spinTo(rotation, pool.length, target, 6, 0.3 + Math.random() * 0.4);
    const still = reducedMotion();
    setSpinning(true);
    setWinner(null);
    setRotation(next);
    timer.current = window.setTimeout(
      () => {
        setSpinning(false);
        setWinner(pool[winningIndex(next, pool.length)]);
        if (!still) {
          void confetti({ particleCount: 48, spread: 64, origin: { y: 0.5 }, colors: ['#c83d56', '#fbd9e0', '#f7c948'] });
        }
      },
      still ? 150 : SPIN_MS,
    );
  }

  return (
    <div className="flex flex-col gap-5 max-w-[480px] mx-auto">
      <header className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-center -mt-1">
        <BackButton onClick={onBack} className="-ml-2.5" />
        <h1 className="text-center text-2xl">돌려보자잉</h1>
      </header>

      <div role="group" aria-label="지역" className="grid grid-cols-2 gap-1 p-1 rounded-[20px] bg-soft">
        {(['서울', '경기'] as const).map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={region === r}
            disabled={spinning}
            onClick={() => changeRegion(r)}
            className={`min-h-11 rounded-2xl text-base font-semibold ${region === r ? 'bg-white' : ''}`}
          >
            {r}
          </button>
        ))}
      </div>

      <div className="relative w-[min(316px,82vw)] mx-auto pt-2.5">
        <div className="relative aspect-square rounded-full border-6 border-ink bg-white overflow-hidden">
          <div
            aria-hidden="true"
            data-testid="wheel"
            className="absolute inset-0 rounded-full"
            style={{
              background: wheelColors(pool.length),
              transform: `rotate(${rotation}deg)`,
              transition: spinning && !reducedMotion() ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.7, 0.1, 1)` : 'none',
            }}
          >
            {pool.map((label, i) => (
              <span
                key={label}
                className="absolute left-1/2 top-0 w-21 -ml-[42px] h-1/2 pt-5 text-center leading-5 font-semibold origin-bottom"
                style={{
                  transform: `rotate(${(i + 0.5) * slice}deg)`,
                  fontSize: pool.length > 11 || label.length > 4 ? 13 : 15,
                }}
              >
                {label.length > 5 ? `${label.slice(0, 5)}…` : label}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={spin}
            disabled={spinning}
            aria-label="하트 눌러 룰렛 돌리기"
            className={`absolute left-1/2 top-1/2 -translate-1/2 w-[34%] rounded-full transition-transform ${
              spinning ? 'scale-88' : 'hover:scale-106 active:scale-94'
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="2 3.2 20 18.7"
              className="block w-full fill-rose stroke-white"
              strokeWidth={1.5}
              strokeLinejoin="round"
            >
              <path d="M12 20.5S3.500 15.600 3.500 9.300A4.700 4.700 0 0 1 12 6.600a4.700 4.700 0 0 1 8.500 2.700c0 6.300-8.500 11.200-8.500 11.200Z" />
              <path d="M6.700 9.200a2.100 2.100 0 0 1 1.700-2" fill="none" strokeWidth={1} strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <svg aria-hidden="true" width="34" height="36" viewBox="0 0 34 36" className="absolute left-1/2 -ml-[17px] top-0">
          <path
            d="M5 2h24a3 3 0 0 1 2.600 4.500L19.600 32a3 3 0 0 1-5.200 0L2.400 6.500A3 3 0 0 1 5 2Z"
            className="fill-rose stroke-cream"
            strokeWidth={2.5}
          />
        </svg>
      </div>

      <section aria-live="polite" className="flex flex-col gap-3.5 min-h-[158px]">
        {course ? (
          <div className="flex flex-col gap-3.5 p-[18px] rounded-3xl border border-line bg-white">
            <div className="flex flex-col gap-1">
              <p className="text-base font-semibold text-rose">{winner}로 가볼까?</p>
              <h2 className="font-title text-[23px] leading-[30px]">{course.name}</h2>
            </div>
            <button type="button" onClick={() => onOpenCourse(course)} className={button.soft}>
              코스 보기
            </button>
          </div>
        ) : (
          <p className="pt-2 text-center text-[17px] font-medium">{spinning ? '두근두근, 고르는 중' : '하트를 눌러봐'}</p>
        )}
      </section>

      <button type="button" disabled={spinning} onClick={() => setEditing(true)} className={`${button.text} self-center`}>
        후보 {pool.length}곳 고치기
      </button>

      <Sheet open={editing} title={`${region} 룰렛 후보`} onClose={() => setEditing(false)}>
        <PoolEditor
          region={region}
          pool={pool}
          onChange={(labels) => {
            setWinner(null);
            setRotation(0);
            onPoolChange(region, labels);
          }}
          onDone={() => setEditing(false)}
        />
      </Sheet>
    </div>
  );
}

function PoolEditor({
  region,
  pool,
  onChange,
  onDone,
}: {
  region: RegionGroup;
  pool: string[];
  onChange: (labels: string[]) => void;
  onDone: () => void;
}) {
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  // 동네마다 코스가 여럿이어도 룰렛에는 대표 코스 하나로 센다. 결과 화면도 이 코스를 보여준다.
  const known = ALL_COURSES.filter(
    (c, i, all) => c.regionGroup === region && all.findIndex((x) => x.district === c.district) === i,
  );
  const labels = [...known.map((c) => c.district), ...pool.filter((l) => !known.some((c) => c.district === l))];

  function toggle(label: string) {
    if (pool.includes(label)) {
      if (pool.length <= PLANNER_LIMITS.ROULETTE_MIN) {
        setMessage(`${PLANNER_LIMITS.ROULETTE_MIN}곳은 남겨둬야 해요.`);
        return;
      }
      onChange(pool.filter((l) => l !== label));
    } else {
      if (pool.length >= PLANNER_LIMITS.ROULETTE_MAX) {
        setMessage(`${PLANNER_LIMITS.ROULETTE_MAX}곳까지 담을 수 있어요.`);
        return;
      }
      onChange([...pool, label]);
    }
    setMessage('');
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    const label = name.trim();
    if (!label) return;
    if (!pool.includes(label)) toggle(label);
    setName('');
  }

  function only(setting: 'indoor' | 'outdoor') {
    const avoid = setting === 'indoor' ? 'outdoor' : 'indoor';
    onChange(known.filter((c) => c.setting !== avoid).map((c) => c.district).slice(0, PLANNER_LIMITS.ROULETTE_MAX));
    setMessage('');
  }

  return (
    <>
      <div role="group" aria-label="한 번에 고르기" className="flex gap-2">
        <button type="button" onClick={() => onChange(defaultDistricts(region))} className={`${button.pill} flex-1 px-2!`}>
          처음대로
        </button>
        <button type="button" onClick={() => only('indoor')} className={`${button.pill} flex-1 px-2!`}>
          실내 위주
        </button>
        <button type="button" onClick={() => only('outdoor')} className={`${button.pill} flex-1 px-2!`}>
          야외 위주
        </button>
      </div>
      <div role="group" aria-label="동네" className="grid grid-cols-3 gap-2">
        {labels.map((label) => (
          <button
            key={label}
            type="button"
            aria-pressed={pool.includes(label)}
            onClick={() => toggle(label)}
            className={`min-h-11 px-1 rounded-2xl border text-[15px] font-medium truncate ${choice(pool.includes(label))}`}
          >
            {label}
          </button>
        ))}
      </div>
      <form onSubmit={add} className="flex gap-2">
        <label className="flex-1">
          <span className="sr-only">동네 직접 넣기</span>
          <input
            value={name}
            maxLength={PLANNER_LIMITS.DISTRICT}
            onChange={(e) => setName(e.target.value)}
            placeholder={region === '서울' ? '예: 동작구' : '예: 의정부시'}
            className="w-full h-12 px-4 rounded-2xl border border-line bg-white text-base"
          />
        </label>
        <button type="submit" className={`${button.soft} w-auto!`}>
          넣기
        </button>
      </form>
      {message && (
        <p role="alert" className="text-[15px] text-rosewood">
          {message}
        </p>
      )}
      <button type="button" onClick={onDone} className={button.primary}>
        {pool.length}곳으로 돌리기
      </button>
    </>
  );
}
