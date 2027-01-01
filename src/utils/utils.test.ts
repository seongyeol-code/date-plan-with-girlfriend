import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_COURSES, CURATED_COURSES, USUAL_DISTRICTS, WEATHER_REGIONS, defaultDistricts } from '../data/courses';
import { cleanCode, givenName, isInviteCode, makeInviteCode, showCode, withAnd } from './couple';
import { courseForDistrict, courseFromAi, courseIdByName, filterCourses, pickNewPlace, pickTodayCourse, planFromCourse, todayCourses, todayHeadline } from './courses';
import { WEATHER_HEADLINES } from '../data/headlines';
import { COURSE_PHOTOS, LICENSE_URLS, photoOf, photoUrl } from '../data/photos';
import { addDays, daysBetween, daysTogether, ddayLabel, isIsoDate, planDateLabel, quickDays, shortDate, upcomingAnniversaries } from './dates';
import { cropOf, follow, isWhole, MAX_ZOOM, settle, START_VIEW, WHOLE, type CropView } from './crop';
import {
  changedFields,
  clashingFields,
  cleanPhotoIds,
  DIARY_LIMITS,
  mergePhotoIds,
  photoIdsOf,
  splitPlaces,
  validateDiary,
} from './diary';
import { kakaoMapSearchUrl } from './kakaoMap';
import { pathOf, stackFor, type Route } from '../hooks/useRoute';
import { addPlan, emptyPlanner, mergePlanner, sanitizePlanner, toggleSaved } from './planner';
import { EMOJI_CHOICES, emojiKey, emojiOf, HEART, lastEmoji, QUICK_EMOJIS } from './emoji';
import { agoLabel, groupByEntry, hasNews, parseSeen, tally, threadsOf } from './reactions';
import { spinTo, winningIndex } from './wheel';
import type { DiaryDraft, WeatherCondition } from '../types';

test('코스 데이터: 서울 10구와 경기 10시가 겹치지 않고, 모든 장소에 검색어가 있다', () => {
  for (const [region, unit] of [['서울', '구'], ['경기', '시']] as const) {
    const districts = defaultDistricts(region);
    assert.equal(districts.length, 10);
    assert.equal(new Set(districts).size, 10);
    assert.ok(districts.every((d) => d.endsWith(unit)));
    assert.deepEqual(new Set(WEATHER_REGIONS.filter((r) => r.group === region).map((r) => r.district)), new Set(districts));
  }
  assert.equal(new Set(ALL_COURSES.map((c) => c.id)).size, ALL_COURSES.length);
  for (const c of ALL_COURSES) {
    assert.equal(c.stops.length, 3, c.name);
    assert.ok(c.stops.every((s) => s.place && s.note && s.query), c.name);
    assert.ok(c.stops.some((s) => s.kind === 'place'), c.name);
  }
});

test('코스 사진: 실제 코스에만 붙고, 주소와 작가·라이선스가 맞다', () => {
  const ids = new Set(ALL_COURSES.map((c) => c.id));
  const files = new Set<string>();
  for (const [id, photo] of Object.entries(COURSE_PHOTOS)) {
    assert.ok(ids.has(id), id);
    assert.ok(photo.subject && photo.author && LICENSE_URLS[photo.license], id);
    assert.doesNotMatch(photo.file, /[?#%&_]/, id);
    const hash = createHash('md5').update(photo.file.replaceAll(' ', '_')).digest('hex');
    assert.equal(photo.dir, `${hash[0]}/${hash.slice(0, 2)}`, id);
    assert.ok(!files.has(photo.file), `${id}: 같은 사진을 두 번 썼다`);
    files.add(photo.file);
  }
  assert.equal(
    photoUrl(COURSE_PHOTOS['yeongdeungpo-seonyudo'], 960),
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f4/Seonyudo_Park.jpg/960px-Seonyudo_Park.jpg',
  );
  assert.equal(photoOf('constructor'), null);
  assert.equal(photoOf(undefined), null);
});

test('다이어리 제목이 코스 이름과 같을 때만 그 코스 사진을 쓴다', () => {
  assert.equal(new Set(ALL_COURSES.map((c) => c.name)).size, ALL_COURSES.length);
  assert.equal(courseIdByName('선유도공원 산책'), 'yeongdeungpo-seonyudo');
  assert.equal(courseIdByName('우리끼리 산책'), undefined);
});

const WEATHERS: WeatherCondition[] = ['sunny', 'rainy', 'cloudy', 'cold', 'hot'];

test('오늘의 코스: 어느 구나 시를 골라도 바로 그 동네에서 날씨에 맞는 코스가 나온다', () => {
  for (const place of WEATHER_REGIONS) {
    for (const w of [...WEATHERS, null]) {
      for (let i = 0; i < 40; i += 1) {
        const c = pickTodayCourse(ALL_COURSES, place, w, addDays('2026-12-24', i));
        assert.equal(c.district, place.district);
        assert.equal(c.regionGroup, place.group);
        if (w) assert.ok(c.bestWeather.includes(w), `${place.district} ${w} ${c.name}`);
        if (w === 'rainy' || w === 'cold') assert.notEqual(c.setting, 'outdoor');
      }
    }
  }
});

test('오늘의 문구: 코스와 날씨에 맞게 바뀌고, 두 줄 안에 들어간다', () => {
  const fits = (line: string) => assert.ok(line.length > 0 && line.length <= 15, line);
  for (const c of ALL_COURSES) {
    assert.ok(c.hook, c.name);
    fits(c.hook ?? '');
  }
  for (const bySetting of Object.values(WEATHER_HEADLINES)) for (const lines of Object.values(bySetting)) lines.forEach(fits);

  const seoulCold = WEATHER_REGIONS.filter((r) => r.group === '서울').map((r) =>
    todayHeadline(pickTodayCourse(ALL_COURSES, r, 'cold', '2026-12-24'), 'cold', '2026-12-24'),
  );
  assert.ok(new Set(seoulCold).size >= 6, seoulCold.join(', '));

  for (const place of WEATHER_REGIONS) {
    for (const w of WEATHERS) {
      const week = [0, 1, 2, 3, 4, 5].map((i) => {
        const date = addDays('2026-12-24', i);
        const c = pickTodayCourse(ALL_COURSES, place, w, date);
        const line = todayHeadline(c, w, date);
        assert.ok(line === c.hook || WEATHER_HEADLINES[w][c.setting].includes(line));
        assert.equal(todayHeadline(c, w, date), line);
        return line;
      });
      assert.ok(new Set(week).size >= 2, `${place.district} ${w} ${week.join(', ')}`);
    }
    const course = pickTodayCourse(ALL_COURSES, place, null, '2026-12-24');
    assert.equal(todayHeadline(course, null, '2026-12-24'), course.hook);
  }
});

test('자주 가는 동네는 어떤 날씨에도 고를 코스가 셋 이상이고, 다른 코스를 누르면 모두 돌아본다', () => {
  for (const name of USUAL_DISTRICTS) {
    const place = WEATHER_REGIONS.find((r) => r.district === name);
    assert.ok(place, name);
    for (const w of WEATHERS) {
      const pool = todayCourses(ALL_COURSES, place, w);
      assert.ok(pool.length >= 3, `${name} ${w} ${pool.length}`);
      const seen: string[] = pool.map((_, turn) => pickTodayCourse(ALL_COURSES, place, w, '2026-12-24', turn).id);
      assert.equal(new Set(seen).size, pool.length);
      const lines = pool.map((c) => todayHeadline(c, w, '2026-12-24', 1));
      assert.equal(new Set(lines).size, pool.length, lines.join(', '));
      assert.equal(pickTodayCourse(ALL_COURSES, place, w, '2026-12-24', pool.length).id, seen[0]);
    }
  }
});

test('안 가본 동네: 지금 고른 곳, 자주 가는 곳, 다녀온 곳은 빼고 날씨에 맞게 고른다', () => {
  const current = WEATHER_REGIONS.find((r) => r.district === '하남시') ?? WEATHER_REGIONS[0];
  const pick = (been: { title: string; areaName: string }[], day: number) =>
    pickNewPlace(ALL_COURSES, WEATHER_REGIONS, current, USUAL_DISTRICTS, been, 'cold', addDays('2026-12-24', day));
  const been = [
    { title: '행궁동 한옥 산책', areaName: '행궁동' },
    { title: '우리끼리 붙인 제목', areaName: '팔당' },
  ];
  const seen = new Set<string>();
  for (let i = 0; i < 40; i += 1) {
    const course = pick(been, i);
    assert.ok(course);
    assert.ok(!['하남시', '수원시', '남양주시', ...USUAL_DISTRICTS].includes(course.district), course.district);
    assert.ok(course.bestWeather.includes('cold'));
    seen.add(course.district);
  }
  assert.equal(seen.size, 20 - 7);
  assert.equal(pick(ALL_COURSES.map((c) => ({ title: c.name, areaName: c.areaName })), 0), null);
});

test('코스 필터: 지역, 실내외, 검색, 찜', () => {
  const base = { region: '' as const, setting: '' as const, query: '', savedOnly: false };
  assert.equal(filterCourses(CURATED_COURSES, base, []).length, 20);
  assert.ok(filterCourses(ALL_COURSES, { ...base, region: '경기', setting: 'indoor' }, []).every((c) => c.regionGroup === '경기' && c.setting !== 'outdoor'));
  assert.deepEqual(filterCourses(ALL_COURSES, { ...base, query: '방화수류정' }, []).map((c) => c.district), ['수원시']);
  assert.deepEqual(filterCourses(ALL_COURSES, { ...base, savedOnly: true }, ['paju-forest-bookcafe']).map((c) => c.id), ['paju-forest-bookcafe']);
});

test('룰렛에 직접 넣은 동네는 가게 이름을 지어내지 않고 검색으로 이어진다', () => {
  assert.equal(courseForDistrict(ALL_COURSES, '서울', '관악구').district, '관악구');
  const custom = courseForDistrict(ALL_COURSES, '경기', '의정부시');
  assert.ok(custom.stops.every((s) => s.kind === 'pick' && s.query.startsWith('경기 의정부시')));
});

test('카카오맵 주소는 한글과 특수문자를 안전하게 바꾼다', () => {
  assert.equal(kakaoMapSearchUrl('대림미술관'), 'https://map.kakao.com/link/search/%EB%8C%80%EB%A6%BC%EB%AF%B8%EC%88%A0%EA%B4%80');
  assert.equal(kakaoMapSearchUrl(' A/B?c#d '), 'https://map.kakao.com/link/search/A%2FB%3Fc%23d');
  // 꾸미는 말이 있으면 카카오맵에서 결과가 하나도 나오지 않는다.
  const searched = (query: string) => decodeURIComponent(kakaoMapSearchUrl(query).split('/').pop() as string);
  assert.equal(searched('수원시 인계동 대형 디저트 카페'), '수원시 인계동 디저트 카페');
  for (const { query } of ALL_COURSES.flatMap((c) => c.stops)) assert.equal(searched(query), query);
});

test('룰렛은 목표 조각에서 멈추고 항상 앞으로 돈다', () => {
  assert.equal(winningIndex(0, 4), 0);
  assert.equal(winningIndex(45, 4), 3);
  assert.equal(winningIndex(100, 4), 2);
  assert.equal(winningIndex(10, 0), -1);
  for (const count of [2, 7, 10, 14]) {
    let rotation = 0;
    for (let round = 0; round < 3; round += 1) {
      for (let target = 0; target < count; target += 1) {
        const next = spinTo(rotation, count, target, 6, Math.random());
        assert.equal(winningIndex(next, count), target);
        assert.ok(next >= rotation + 6 * 360);
        rotation = next;
      }
    }
  }
});

test('날짜: 요일, D-day, 빠른 선택', () => {
  assert.equal(planDateLabel('2026-12-25', '2026-12-24'), '내일, 12월 25일 금요일');
  assert.equal(planDateLabel('2026-12-30', '2026-12-24'), '12월 30일 수요일');
  assert.equal(shortDate('2025-12-06', '2026-12-24'), '2025년 12월 6일');
  assert.equal(daysBetween('2026-12-24', '2027-01-01'), 8);
  assert.equal(isIsoDate('2026-02-30'), false);
  assert.equal(ddayLabel(0), 'D-DAY');
  assert.deepEqual(quickDays('2026-12-24').map((d) => d.label), ['오늘', '내일', '토요일', '일요일']);
  for (let i = 0; i < 7; i += 1) {
    const days = quickDays(addDays('2026-12-21', i));
    assert.equal(new Set(days.map((d) => d.iso)).size, 4);
    assert.deepEqual([...days].sort((a, b) => a.iso.localeCompare(b.iso)), days);
  }
});

test('기념일: 만난 첫날이 1일이고, 100일과 주년이 맞다', () => {
  assert.equal(daysTogether('2026-12-24', '2026-12-24'), 1);
  assert.deepEqual(upcomingAnniversaries('2026-12-24', '', 2).map((a) => [a.label, a.daysLeft]), [['크리스마스', 1], ['새해 첫날', 8]]);
  const list = upcomingAnniversaries('2026-12-24', '2026-09-17', 10);
  assert.equal(list.find((a) => a.label === '100일')?.iso, '2026-12-25');
  assert.equal(list.find((a) => a.label === '1주년')?.iso, '2027-09-17');
  assert.equal(upcomingAnniversaries('2026-12-25', '2026-09-17', 10).find((a) => a.label === '100일')?.daysLeft, 0);
  assert.equal(upcomingAnniversaries('2027-01-10', '2024-02-29', 20).find((a) => a.label === '3주년')?.iso, '2027-03-01');
});

const draft: DiaryDraft = {
  title: '행궁동 한옥 산책', visitedDate: '2026-12-24', regionGroup: '경기', areaName: '행궁동', weather: 'sunny',
  setting: 'outdoor', places: ['화성행궁'], rating: 4, memo: '', photoKey: 'suwon',
};

test('다이어리: 가운뎃점이 든 이름을 쪼개지 않고, 빠진 값은 규칙에 맞게 채운다', () => {
  assert.deepEqual(splitPlaces('솥밥·가정식, 카페 A/B\n방화수류정, '), ['솥밥·가정식', '카페 A/B', '방화수류정']);
  assert.deepEqual(validateDiary({ ...draft, places: ['솥밥·가정식'] }).clean?.places, ['솥밥·가정식']);
  const bare = validateDiary({ ...draft, title: ' 동네 산책 ', areaName: '', places: [] }).clean;
  assert.equal(bare?.title, '동네 산책');
  assert.equal(bare?.areaName, '동네 산책');
  assert.deepEqual(bare?.places, ['동네 산책']);
  const bad = validateDiary({ ...draft, title: '  ', visitedDate: '2026/12/24' });
  assert.equal(bad.clean, null);
  assert.ok(bad.errors.title && bad.errors.visitedDate);
  assert.equal(validateDiary({ ...draft, places: Array.from({ length: 12 }, (_, i) => `곳 ${i}`) }).clean?.places.length, 8);
});

test('기록 사진: 5장까지만 남기고, 예전 기록의 사진 한 장도 찾는다', () => {
  assert.equal(DIARY_LIMITS.PHOTOS, 5);
  assert.deepEqual(cleanPhotoIds(['a', 'a', 1, 'b/c', '', 'b', 'c', 'd', 'e', 'f']), ['a', 'b', 'c', 'd', 'e']);
  for (const none of [undefined, null, 'a', {}]) assert.equal(cleanPhotoIds(none), undefined);
  assert.deepEqual(photoIdsOf({ id: 'diary_1' }), ['diary_1']);
  assert.deepEqual(photoIdsOf({ id: 'diary_1', photoIds: [] }), []);
  assert.deepEqual(validateDiary({ ...draft, photoIds: ['b', 'a'] }).clean?.photoIds, ['b', 'a']);
  assert.ok(!('photoIds' in validateDiary(draft).clean!)); // 목록이 없던 기록에 빈 목록을 만들지 않는다.
});

test('찜과 일정: 망가진 값은 버리고, 로그인하면 이 기기 것과 합친다', () => {
  assert.deepEqual(sanitizePlanner('x'), emptyPlanner());
  const plan = planFromCourse(CURATED_COURSES[0], '2026-12-25', 'plan_1');
  const dirty = sanitizePlanner({ savedCourseIds: ['a', 'a', 3], plans: [plan, { id: 'x' }, { ...plan, id: 'y', date: '2026-13-01' }], firstMetDate: 'abc', roulette: { 서울: ['중구'] } });
  assert.deepEqual(dirty.savedCourseIds, ['a']);
  assert.deepEqual(dirty.plans, [plan]);
  assert.equal(dirty.firstMetDate, '');
  assert.equal(dirty.roulette.서울.length, 10);

  const account = { ...emptyPlanner(), savedCourseIds: ['a'], taste: '파스타' };
  const guest = { ...emptyPlanner(), savedCourseIds: ['a', 'b'], plans: [plan], taste: '초밥', firstMetDate: '2026-01-01' };
  const merged = mergePlanner(account, guest);
  assert.deepEqual(merged.savedCourseIds, ['a', 'b']);
  assert.equal(merged.plans.length, 1);
  assert.equal(merged.taste, '파스타');
  assert.equal(merged.firstMetDate, '2026-01-01');
  assert.deepEqual(toggleSaved(toggleSaved(account, 'b'), 'b').savedCourseIds, ['a']);
});

test('AI 코스는 장소 검색어에 동네를 붙인다', () => {
  const course = courseFromAi(
    {
      courseTitle: '성수 데이트', regionLabel: '서울 성동구', settingType: 'indoor', settingLabel: '', weatherReason: '추워요.', estimatedBudget: '', totalDuration: '약 4시간', coupleTip: '',
      stops: [{ order: 1, timeSlot: '', category: '카페', name: '성수동 디저트카페', landmark: '', indoorOutdoor: '실내', signaturePick: '', description: '구경' },
        { order: 2, timeSlot: '', category: '즐길거리', name: '서울숲', landmark: '서울숲', indoorOutdoor: '야외', signaturePick: '', description: '산책' }],
    },
    '서울',
    '성동구',
  );
  // 가게는 지도에서 고르고, 이름을 아는 곳은 바로 찾아간다.
  assert.deepEqual(course.stops.map((s) => [s.query, s.kind]), [['성동구 성수동 디저트카페', 'pick'], ['성동구 서울숲', 'place']]);
});

test('초대 코드는 헷갈리는 글자가 없고, 띄어쓰기나 소문자가 섞여도 읽는다', () => {
  for (let i = 0; i < 200; i++) assert.match(makeInviteCode(), /^[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(cleanCode(' abcd-ef23 '), 'ABCDEF23');
  assert.equal(showCode('ABCDEF23'), 'ABCD-EF23');
  assert.equal(isInviteCode('ABCDEF23'), true);
  assert.equal(isInviteCode('ABCDEF20'), false);
  assert.equal(isInviteCode('ABCDEF2'), false);
});

test('이름 뒤에 과와 와를 알맞게 붙인다', () => {
  assert.equal(withAnd('두빈'), '두빈과');
  assert.equal(withAnd('민지'), '민지와');
  assert.equal(withAnd('Mina'), 'Mina와');
  assert.equal(givenName('윤두빈'), '두빈');
  assert.equal(givenName('두빈 윤'), '두빈');
  assert.equal(givenName('Mina Kim'), 'Mina');
});

test('일정이 가득 차면 새 일정이 아니라 가장 오래된 일정을 뺀다', () => {
  let state = emptyPlanner();
  for (let i = 1; i <= 21; i++) {
    state = addPlan(state, planFromCourse(CURATED_COURSES[0], `2027-01-${String(i).padStart(2, '0')}`, `plan_${i}`));
  }
  assert.equal(state.plans.length, 20);
  assert.equal(state.plans.at(-1)?.date, '2027-01-21');
  assert.equal(sanitizePlanner(state).plans.at(-1)?.date, '2027-01-21');
});

test('뒤로 가기: 화면을 아무리 옮겨도 오늘까지 두 번 안에 돌아간다', () => {
  const walk = (...routes: Route[]) => routes.reduce<string[]>(stackFor, ['#/today']);
  const course = (id: string): Route => ({ view: 'course', id });
  const tabs: Route[] = [{ view: 'courses' }, { view: 'us' }, { view: 'today' }, { view: 'us' }];
  assert.deepEqual(walk(...tabs, ...tabs, ...tabs), ['#/today', '#/us']);
  assert.deepEqual(walk(...tabs, { view: 'today' }), ['#/today']);
  assert.deepEqual(walk({ view: 'courses' }, course('a')), ['#/today', '#/courses', '#/course/a']);
  assert.deepEqual(walk({ view: 'courses' }, course('a'), course('b')), ['#/today', '#/courses', '#/course/b']);
  assert.deepEqual(walk({ view: 'roulette' }, course('a'), { view: 'us' }), ['#/today', '#/us']);
  assert.deepEqual(walk(course('a')), ['#/today', '#/course/a']);

  const all: Route[] = [
    { view: 'today' }, { view: 'courses' }, { view: 'us' }, { view: 'roulette' }, { view: 'ai' },
    course('a'), { view: 'plan', id: 'p' }, { view: 'record', id: 'new' }, { view: 'entry', id: 'e' }, { view: 'edit', id: 'e' }, { view: 'connect', id: 'start' },
  ];
  let stack = ['#/today'];
  for (let i = 0; i < 500; i += 1) {
    const next = all[(i * 7 + (i >> 3)) % all.length];
    stack = stackFor(stack, next);
    assert.ok(stack.length <= (next.view === 'edit' ? 4 : 3), stack.join(' '));
    assert.equal(stack.at(-1), pathOf(next));
    assert.equal(stack[0], '#/today');
  }
});

test('뒤로 가기: 초대 링크로 바로 열었어도 다른 화면으로 가면 오늘 화면이 바닥에 놓인다', () => {
  const opened = ['#/connect/ABCD2345'];
  assert.deepEqual(stackFor(opened, { view: 'us' }), ['#/today', '#/us']);
  assert.deepEqual(stackFor(opened, { view: 'today' }), ['#/today']);
  assert.deepEqual(stackFor(opened, { view: 'entry', id: 'e' }), ['#/entry/e']);
});

test('뒤로 가기: 기록을 고치다가 뒤로 가면 보던 기록으로, 저장해도 한 칸만 남는다', () => {
  const entry: Route = { view: 'entry', id: 'e' };
  const reading = stackFor(['#/today', '#/us'], entry);
  const editing = stackFor(reading, { view: 'edit', id: 'e' });
  assert.deepEqual(editing, ['#/today', '#/us', '#/entry/e', '#/edit/e']);
  assert.deepEqual(stackFor(editing, entry), reading);
  assert.deepEqual(stackFor(editing, { view: 'us' }), ['#/today', '#/us']);
  assert.deepEqual(stackFor(['#/edit/e'], entry), ['#/entry/e']);
});

const talk = (id: string, authorId: string, createdAtMs: number, replyTo: string | null = null) => ({
  id, entryId: 'a', authorId, text: id, replyTo, likedBy: [], createdAtMs, sending: false,
});

test('이모지와 댓글을 기록별로 모으고, 상대가 남긴 것만 새 소식으로 친다', () => {
  const by = groupByEntry(
    [
      { entryId: 'a', authorId: 'me', emoji: HEART, createdAtMs: 900 },
      { entryId: 'b', authorId: 'du', emoji: '1f602', createdAtMs: 50 },
      { entryId: 'c', authorId: 'du', emoji: '<b>', createdAtMs: 9999 },
    ],
    [talk('c2', 'du', 200), talk('c1', 'me', 100)],
    'me',
  );
  const a = by.get('a');
  const b = by.get('b');
  assert.ok(a && b && by.size === 2);
  assert.deepEqual(a.comments.map((c) => c.id), ['c1', 'c2']);
  assert.equal(a.newsAtMs, 200);
  const seen = { since: 100, entries: {} };
  assert.equal(hasNews(a, 'a', seen), true);
  assert.equal(hasNews(a, 'a', { since: 100, entries: { a: 200 } }), false);
  assert.equal(hasNews(b, 'b', seen), false);
});

test('같은 이모지는 하나로 모으고 먼저 달린 것부터 보여준다', () => {
  const r = (emoji: string, authorId: string) => ({ entryId: 'a', emoji, authorId, createdAtMs: 1 });
  assert.deepEqual(tally([r('1f525', 'me'), r('1f602', 'du'), r('1f525', 'du')]), [
    { emoji: '1f525', authorIds: ['me', 'du'] },
    { emoji: '1f602', authorIds: ['du'] },
  ]);
});

test('답글은 원래 댓글 아래로 모으고, 원래 댓글이 없으면 사라지지 않게 따로 보여준다', () => {
  const shape = (list: ReturnType<typeof talk>[]) => threadsOf(list).map((t) => [t.comment.id, ...t.replies.map((x) => x.id)]);
  assert.deepEqual(shape([talk('1', 'me', 1), talk('2', 'du', 2), talk('3', 'du', 3, '1'), talk('4', 'me', 4, '1')]), [['1', '3', '4'], ['2']]);
  assert.deepEqual(shape([talk('3', 'du', 3, 'gone'), talk('5', 'me', 5, '3')]), [['3', '5']]);
  const odd = [talk('1', 'me', 1), talk('2', 'du', 2, '1'), talk('3', 'du', 3, '2'), talk('4', 'du', 4, '4')];
  assert.deepEqual(threadsOf(odd).flatMap((t) => [t.comment.id, ...t.replies.map((x) => x.id)]).sort(), ['1', '2', '3', '4']);
});

test('이모지를 저장할 글자로 바꾸고 되돌린다', () => {
  assert.equal(emojiKey('❤️'), HEART);
  assert.equal(emojiKey('❤'), HEART);
  assert.equal(emojiKey('😂'), '1f602');
  const all = [...EMOJI_CHOICES, ...QUICK_EMOJIS, '👩🏽‍❤️‍💋‍👨🏻', '🇰🇷', '1️⃣', '🏴󠁧󠁢󠁥󠁮󠁧󠁿'];
  for (const emoji of all) assert.equal(emojiOf(emojiKey(emoji)), emoji);
  assert.equal(new Set(EMOJI_CHOICES.map(emojiKey)).size, EMOJI_CHOICES.length);
  assert.equal(EMOJI_CHOICES.length % 7, 0);
  for (const bad of ['', 'x', '1F602', '1f602-', 'ffffff', '😂']) assert.equal(emojiOf(bad), null);
});

test('키보드로 넣은 글에서 이모지만 하나 꺼낸다', () => {
  assert.equal(lastEmoji('ㅋㅋ😂'), '😂');
  assert.equal(lastEmoji('😂🔥'), '🔥');
  assert.equal(lastEmoji('👨‍👩‍👧'), '👨‍👩‍👧');
  assert.equal(lastEmoji('🇰🇷'), '🇰🇷');
  for (const none of ['', 'ㅋ', 'abc 12#']) assert.equal(lastEmoji(none), null);
});

test('새 소식을 본 기록이 깨졌거나 없으면 지난 일주일 치부터 알린다', () => {
  const now = 10 * 86_400_000;
  for (const raw of [null, '', '{', '1', '{"since":"x","entries":{}}', '{"since":1}']) {
    assert.deepEqual(parseSeen(raw, now), { since: 3 * 86_400_000, entries: {} });
  }
  assert.deepEqual(parseSeen('{"since":5,"entries":{"a":7}}', now), { since: 5, entries: { a: 7 } });
});

test('댓글을 쓴 때를 짧게 보여준다', () => {
  const now = Date.UTC(2026, 11, 28);
  const min = 60_000;
  const day = 1440 * min;
  const cases: [number, string][] = [
    [-5 * min, '방금'], [59_000, '방금'], [min, '1분'], [59 * min, '59분'], [60 * min, '1시간'], [day - 1, '23시간'],
    [day, '1일'], [7 * day - 1, '6일'], [7 * day, '1주'], [60 * day, '8주'],
  ];
  for (const [ago, label] of cases) assert.equal(agoLabel(now - ago, now), label);
});

test('사진 확대: 칸 밖으로 나가지 않고, 손가락 밑의 자리가 그대로 따라온다', () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
  for (const ratio of [3 / 4, 4 / 3, 9 / 16, 1, 3]) {
    assert.deepEqual(cropOf(START_VIEW, ratio), WHOLE);
    for (const shape of ['whole', 'square', 'tall', 'wide'] as const) {
      for (const [zoom, x, y] of [[1, 0, 0], [2.5, 1, 0], [9, 0.4, 5], [0.2, -3, 0.5]]) {
        const view = settle({ shape, zoom, x, y }, ratio);
        const crop = cropOf(view, ratio);
        assert.ok(view.zoom >= 1 && view.zoom <= MAX_ZOOM);
        assert.ok(crop.x >= -1e-9 && crop.y >= -1e-9 && crop.x + crop.width <= 1 + 1e-9 && crop.y + crop.height <= 1 + 1e-9);
        // 남긴 부분의 모양이 칸의 모양과 같아야 찌그러지지 않는다.
        near((crop.width / crop.height) * ratio, { whole: ratio, square: 1, tall: 3 / 4, wide: 4 / 3 }[shape]);
      }
    }
  }
  const view: CropView = { shape: 'square', zoom: 2, x: 0.5, y: 0.5 };
  const before = cropOf(view, 3 / 4);
  const after = cropOf(follow(view, 3 / 4, 3, [0.4, 0.6], [0.5, 0.55]), 3 / 4);
  near(after.x + 0.5 * after.width, before.x + 0.4 * before.width);
  near(after.y + 0.55 * after.height, before.y + 0.6 * before.height);
  assert.ok(isWhole(WHOLE) && !isWhole(before));
});

test('둘이 함께 고치기: 고친 항목만 보내고, 사진은 합치고, 같은 곳을 고쳤으면 알려준다', () => {
  const base = { ...draft, memo: '처음', rating: 5, photoIds: ['a', 'b'] };
  assert.deepEqual(changedFields(base, { ...base }), {});
  assert.deepEqual(changedFields(base, { ...base, memo: '새 글', photoIds: ['b', 'a'] }), { memo: '새 글', photoIds: ['b', 'a'] });
  assert.deepEqual(changedFields(base, { ...base, photoIds: undefined }), {}); // 사진을 손대지 않았을 때
  assert.deepEqual(changedFields({ ...base, photoIds: undefined }, { ...base, photoIds: [] }), { photoIds: [] });

  assert.deepEqual(clashingFields(base, { ...base, memo: '상대 글' }, { ...base, rating: 3 }), []);
  assert.deepEqual(clashingFields(base, { ...base, memo: '상대 글' }, { ...base, memo: '내 글' }), ['한 줄']);
  assert.deepEqual(clashingFields(base, { ...base, memo: '같은 글' }, { ...base, memo: '같은 글' }), []);

  assert.deepEqual(mergePhotoIds(['a', 'b'], ['b', 'a', 'c'], ['a', 'b']), ['b', 'a', 'c']);
  assert.deepEqual(mergePhotoIds(['a', 'b'], ['a', 'b', 'c'], ['a', 'd']), ['a', 'c', 'd']); // 상대가 b를 빼고 d를 넣음
  assert.deepEqual(mergePhotoIds(['a'], [], ['a']), []);
  assert.deepEqual(mergePhotoIds(['a'], ['a', 'b', 'c', 'd'], ['a', 'e', 'f']), ['a', 'b', 'c', 'd', 'e']);
});
