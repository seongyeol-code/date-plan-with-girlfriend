import { Heart, Search } from 'lucide-react';
import { ALL_COURSES, SETTING_LABELS } from '../data/courses';
import type { Route } from '../hooks/useRoute';
import { filterCourses, type CourseFilter } from '../utils/courses';
import { button, choice, CoursePhoto, Mascot, SaveButton } from './ui';

export const NO_FILTER: CourseFilter = { region: '', setting: '', query: '', savedOnly: false };

interface Props {
  filter: CourseFilter;
  onFilter: (filter: CourseFilter) => void;
  savedIds: string[];
  onToggleSaved: (id: string) => void;
  go: (route: Route) => void;
}

export function CoursesView({ filter, onFilter, savedIds, onToggleSaved, go }: Props) {
  const courses = filterCourses(ALL_COURSES, filter, savedIds);
  const savedCount = ALL_COURSES.filter((c) => savedIds.includes(c.id)).length;
  const chips = [
    ...(['서울', '경기'] as const).map((region) => ({
      label: region as string,
      on: filter.region === region,
      pick: () => onFilter({ ...filter, region: filter.region === region ? '' : region }),
    })),
    ...(['indoor', 'outdoor'] as const).map((setting) => ({
      label: SETTING_LABELS[setting],
      on: filter.setting === setting,
      pick: () => onFilter({ ...filter, setting: filter.setting === setting ? '' : setting }),
    })),
  ];

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between">
        <h1 className="text-[32px] leading-10">어디가실</h1>
        <button
          type="button"
          aria-pressed={filter.savedOnly}
          onClick={() => onFilter({ ...filter, savedOnly: !filter.savedOnly })}
          className={`${button.pill} ${filter.savedOnly ? 'bg-rose! border-rose! text-white!' : 'text-rose!'}`}
        >
          <Heart aria-hidden="true" className="size-[18px]" fill="currentColor" />찜 {savedCount}
        </button>
      </div>

      <div className="flex flex-col gap-3.5 md:flex-row">
        <label className="relative block md:flex-1">
          <span className="sr-only">코스 검색</span>
          <Search aria-hidden="true" className="absolute left-4 top-3.5 size-5 text-mocha" />
          <input
            type="search"
            value={filter.query}
            onChange={(e) => onFilter({ ...filter, query: e.target.value })}
            placeholder="동네나 장소 이름"
            className="w-full h-12 pl-[46px] pr-4 rounded-2xl border border-line bg-white text-base"
          />
        </label>
        <div role="group" aria-label="지역과 실내외" className="flex gap-2 md:w-[340px]">
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              aria-pressed={chip.on}
              onClick={chip.pick}
              className={`flex-1 min-h-11 rounded-full border text-[15px] font-medium transition-colors ${choice(chip.on)}`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {courses.length > 0 ? (
        <ul className="md:grid md:grid-cols-2 md:gap-x-10">
          {courses.map((course) => (
            <li key={course.id} className="flex items-center gap-3.5 py-3 border-t border-line">
              <button
                type="button"
                onClick={() => go({ view: 'course', id: course.id })}
                className="flex flex-1 items-center gap-3.5 min-w-0 text-left group"
              >
                <CoursePhoto photoKey={course.photoKey} courseId={course.id} decorative className="size-23 rounded-[18px] shrink-0" />
                <span className="flex flex-col gap-1 min-w-0">
                  <span className="text-[17px] leading-6 font-semibold group-hover:text-rose">{course.name}</span>
                  <span className="text-[15px] leading-[21px] text-mocha truncate">
                    {course.stops.filter((s) => s.kind === 'place').map((s) => s.place).slice(0, 2).join(' → ')}
                  </span>
                  <span className="text-sm text-mocha">
                    {course.district} · {SETTING_LABELS[course.setting]} · {course.duration.replace('약 ', '')}
                  </span>
                </span>
              </button>
              <SaveButton
                saved={savedIds.includes(course.id)}
                name={course.name}
                onToggle={() => onToggleSaved(course.id)}
                className="-mr-2 shrink-0"
              />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-4 py-12 text-center">
          <Mascot variant="date" className="size-32" />
          <p className="text-base leading-6">
            {filter.savedOnly && savedCount === 0 ? '아직 찜한 코스가 없어요. 하트를 눌러 담아보세요.' : '맞는 코스가 없어요.'}
          </p>
          <button type="button" onClick={() => onFilter(NO_FILTER)} className={button.pill}>
            전체 코스 보기
          </button>
        </div>
      )}
    </div>
  );
}
