import { ChevronDown, ChevronRight, Cloud, CloudRain, LifeBuoy, RefreshCw, Snowflake, Sparkles, Sun, ThermometerSun } from 'lucide-react';
import { ALL_COURSES, SETTING_LABELS, USUAL_DISTRICTS, WEATHER_LABELS, WEATHER_REGIONS } from '../data/courses';
import type { Route } from '../hooks/useRoute';
import type { WeatherStatus } from '../hooks/useWeather';
import type { WeatherCondition, WeatherReport } from '../types';
import { pickNewPlace, pickTodayCourse, todayCourses, todayHeadline } from '../utils/courses';
import { longDate } from '../utils/dates';
import { button, CoursePhoto, Mascot, SaveButton } from './ui';

const WEATHER_ICONS: Record<WeatherCondition, typeof Sun> = {
  sunny: Sun,
  rainy: CloudRain,
  cloudy: Cloud,
  cold: Snowflake,
  hot: ThermometerSun,
};

const usualRegions = USUAL_DISTRICTS.flatMap((name) => WEATHER_REGIONS.find((r) => r.district === name) ?? []);
const REGION_GROUPS = [
  { label: '자주 가는 곳', regions: usualRegions },
  ...(['서울', '경기'] as const).map((group) => ({
    label: group,
    regions: WEATHER_REGIONS.filter((r) => r.group === group && !usualRegions.includes(r)),
  })),
];

interface Props {
  today: string;
  turn: number;
  onTurn: () => void;
  /** 다녀왔거나 가기로 한 곳. 아직 불러오는 중이면 null */
  been: { title: string; areaName: string }[] | null;
  regionKey: string;
  onRegionChange: (key: string) => void;
  weather: { status: WeatherStatus; report: WeatherReport | null; retry: () => void };
  savedIds: string[];
  onToggleSaved: (id: string) => void;
  go: (route: Route) => void;
}

/** 날씨를 알아야 코스를 고를 수 있어서, 잠깐 자리만 잡아 둔다. 다른 코스가 보였다가 바뀌지 않게 한다. */
function CourseLoading() {
  return (
    <section aria-label="오늘의 추천 코스" className="bg-white border border-line rounded-3xl overflow-hidden">
      <div className="w-full h-[clamp(180px,32vh,280px)] bg-soft" />
      <p role="status" className="grid place-items-center h-[196px] text-base text-mocha">
        날씨 보고 코스 고르는 중
      </p>
    </section>
  );
}

export function TodayView({ today, turn, onTurn, been, regionKey, onRegionChange, weather, savedIds, onToggleSaved, go }: Props) {
  const region = WEATHER_REGIONS.find((r) => r.key === regionKey) ?? WEATHER_REGIONS[0];
  const { report, status } = weather;
  const condition = report?.condition ?? null;
  const course = pickTodayCourse(ALL_COURSES, region, condition, today, turn);
  const hasMore = todayCourses(ALL_COURSES, region, condition).length > 1;
  const newPlace = been && status !== 'loading' ? pickNewPlace(ALL_COURSES, WEATHER_REGIONS, region, USUAL_DISTRICTS, been, condition, today) : null;
  const Icon = report ? WEATHER_ICONS[report.condition] : Cloud;
  const weatherText = report
    ? `${region.district} ${report.temperatureC}° ${WEATHER_LABELS[report.condition]}`
    : status === 'loading'
      ? `${region.district} 날씨 보는 중`
      : `${region.district} 날씨를 못 불러왔어요`;

  return (
    <div className="flex flex-col gap-4 md:max-w-[480px] md:mx-auto">
      <header className="flex items-end justify-between gap-2">
        <div className="flex flex-col gap-1.5 min-w-0">
          <p className="text-[15px] text-mocha">{longDate(today)}</p>
          {status === 'loading' ? (
            <h1 className="h-10">
              <span className="sr-only">오늘의 데이트</span>
              <span aria-hidden="true" className="block h-8 w-44 mt-1 rounded-full bg-soft" />
            </h1>
          ) : (
            <h1 className="text-[32px] leading-10">{todayHeadline(course, condition, today, turn)}</h1>
          )}
        </div>
        <Mascot variant="date" className="size-26" />
      </header>

      <div className="flex flex-wrap items-center gap-x-2">
        <label className="relative inline-flex items-center gap-2 min-h-11 pl-3.5 pr-4 rounded-full border border-line bg-white text-[15px] font-medium focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-rosewood">
          <Icon aria-hidden="true" className="size-5 text-mocha" strokeWidth={1.8} />
          <span aria-hidden="true">{weatherText}</span>
          <ChevronDown aria-hidden="true" className="size-4 text-mocha" />
          <select
            aria-label={`데이트할 동네. ${weatherText}`}
            value={region.key}
            onChange={(e) => onRegionChange(e.target.value)}
            className="absolute inset-0 w-full opacity-0"
          >
            {REGION_GROUPS.map(({ label, regions }) => (
              <optgroup key={label} label={label}>
                {regions.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.district}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {status === 'failed' && (
          <button type="button" onClick={weather.retry} className={button.text}>
            다시 불러오기
          </button>
        )}
      </div>

      {status === 'loading' ? (
        <CourseLoading />
      ) : (
        <section aria-label="오늘의 추천 코스" className="bg-white border border-line rounded-3xl overflow-hidden">
          <div className="relative">
            <CoursePhoto
              photoKey={course.photoKey}
              courseId={course.id}
              large
              className="block w-full h-[clamp(180px,32vh,280px)]"
            />
            <SaveButton
              saved={savedIds.includes(course.id)}
              name={course.name}
              onToggle={() => onToggleSaved(course.id)}
              className="absolute top-3 right-3 bg-white"
            />
          </div>
          <div className="flex flex-col gap-3 p-[18px] pt-4">
            <div aria-live="polite" className="flex flex-col gap-1">
              <h2 className="font-title text-[23px] leading-[30px]">{course.name}</h2>
              <p className="text-[15px] text-mocha">
                {course.regionGroup} {course.district} · {SETTING_LABELS[course.setting]} · {course.duration}
              </p>
            </div>
            <p className="text-[15px] font-medium">{course.stops.map((s) => s.place).join(' → ')}</p>
            <div className="flex gap-2.5">
              {hasMore && (
                <button type="button" onClick={onTurn} className={`${button.soft} min-h-14! w-auto! shrink-0 gap-1.5`}>
                  <RefreshCw aria-hidden="true" className="size-[18px]" />
                  다른 코스
                </button>
              )}
              <button type="button" onClick={() => go({ view: 'course', id: course.id })} className={button.primary}>
                여기야?
              </button>
            </div>
          </div>
        </section>
      )}

      <section aria-label="다르게 고르기" className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => go({ view: 'roulette' })} className={`${button.soft} min-h-15! gap-2 px-2!`}>
          <LifeBuoy aria-hidden="true" className="size-[22px] text-rose shrink-0" strokeWidth={1.8} />
          룰렛으로 뽑기
        </button>
        <button type="button" onClick={() => go({ view: 'ai' })} className={`${button.soft} min-h-15! gap-2 px-2!`}>
          <Sparkles aria-hidden="true" className="size-[22px] text-rose shrink-0" strokeWidth={1.8} />
          AI로 맞추기
        </button>
      </section>

      {newPlace && (
        <section aria-label="안 가본 동네">
          <button
            type="button"
            onClick={() => go({ view: 'course', id: newPlace.id })}
            className="flex items-center gap-3.5 w-full p-3 pr-3.5 rounded-3xl border border-line bg-white text-left hover:bg-soft transition-colors"
          >
            <CoursePhoto photoKey={newPlace.photoKey} courseId={newPlace.id} decorative className="size-16 rounded-2xl shrink-0" />
            <span className="flex flex-col flex-1 min-w-0">
              <span className="text-[15px] font-semibold text-rosewood">안 가본 동네 ㄱ?</span>
              <span className="font-title text-[19px] leading-[26px] truncate">{newPlace.name}</span>
              <span className="text-sm text-mocha">
                {newPlace.regionGroup} {newPlace.district} · {SETTING_LABELS[newPlace.setting]}
              </span>
            </span>
            <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-mocha" />
          </button>
        </section>
      )}
    </div>
  );
}
