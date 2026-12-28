import test from 'node:test';
import assert from 'node:assert/strict';
import { upcomingAnniversaries } from './dates';
import { addDays } from './dates';
import {
  afterMessage, anniversaryMessage, commentMessage, DEFAULT_PREFS, defaultRegion, entryMessage, eveMessage, milestoneOn,
  planMessage, reactionMessage, toPrefs, toSchedule, weatherLine, type HourlyForecast,
} from './push';
import { withSubject } from './couple';
import { parse, pathOf } from '../hooks/useRoute';

const flat = (v: number) => Array<number | null>(24).fill(v);
/** 바람 없고 맑은 하루. 하루 종일 같은 기온 */
const day = (high: number, more: Partial<HourlyForecast> = {}): HourlyForecast => ({
  temperature: flat(high), chance: flat(0), rain: flat(0), snow: flat(0), wind: flat(2), code: flat(0), ...more,
});
const at = (hour: number, value: number, rest = 0) => flat(rest).map((v, i) => (i === hour ? value : v));

test('알림 문구: 디자인에서 정한 그대로 나온다', () => {
  const line = (m: { title: string; body: string }) => [m.title, m.body];
  assert.deepEqual(line(commentMessage('두빈', 'e1', 'c1', '여기 좋았어', false, false)), ['두빈이 댓글 남겻두', '댓글보셈']);
  assert.deepEqual(line(commentMessage('두빈', 'e1', 'c1', '여기 좋았어', false, true)), ['두빈이 댓글 남겻두', '여기 좋았어']);
  assert.deepEqual(line(commentMessage('덩열', 'e1', 'c1', '또 가자', true, false)), ['덩열이 답글 달앗두', '답글보셈']);
  assert.deepEqual(line(commentMessage('덩열', 'e1', 'c1', '또 가자', true, true)), ['덩열이 답글 달앗두', '또 가자']);
  assert.deepEqual(line(reactionMessage('두빈', 'e1', '1f60d', '서촌 데이트')), ['두빈이 😍 달앗두', '서촌 데이트']);
  assert.deepEqual(line(entryMessage('두빈', 'e1', '성수 브런치')), ['두빈이 새 기록 남겻두', '성수 브런치']);
  assert.deepEqual(line(planMessage('두빈', 'p1', '2027-01-02', '서촌 전시')), ['두빈이 데이트 잡앗두 !', '1월 2일 토요일, 서촌 전시']);
  assert.deepEqual(line(eveMessage('p1', '2027-01-02', '2°니까')), ['내일은 데이트 날이두⭐', '2°니까']);
  assert.deepEqual(line(afterMessage('p1', '2027-01-02')), ['오늘 데이트 어땟두 !', '기록해두✏️']);
  assert.deepEqual(line(anniversaryMessage('500일', '2027-01-02')), ['김덩열 육아 500일 째 💀', '고생했다 나 자신']);
  assert.equal(withSubject('민지'), '민지가');
});

test('알림을 누르면 열리는 화면이 앱의 주소와 맞다', () => {
  assert.deepEqual(parse(commentMessage('두빈', 'diary_1_a', 'c1', '', false, false).url), { view: 'entry', id: 'diary_1_a', part: 'comments' });
  assert.equal(pathOf(parse('#/entry/a/comments')), '#/entry/a');
  assert.deepEqual(parse(reactionMessage('두빈', 'a', '1f60d', '').url), { view: 'entry', id: 'a' });
  assert.deepEqual(parse(entryMessage('두빈', 'a', '').url), { view: 'entry', id: 'a' });
  assert.deepEqual(parse(planMessage('두빈', 'p', '2027-01-02', '').url), { view: 'plan', id: 'p' });
  assert.deepEqual(parse(eveMessage('p', '2027-01-02', '').url), { view: 'plan', id: 'p' });
  assert.deepEqual(parse(afterMessage('p', '2027-01-02').url), { view: 'record', id: 'p' });
  assert.deepEqual(parse(anniversaryMessage('1년', '2027-01-02').url), { view: 'us' });
});

test('날씨 문구: 표에서 정한 열다섯 가지가 제때 나온다', () => {
  const cases: [string, HourlyForecast | null, string][] = [
    ['비와 눈', day(2, { chance: at(14, 60), rain: at(13, 1), snow: at(15, 1) }), '비랑 눈 온두🌨️ 2°니까 우산 챙기삼'],
    ['많은 비', day(24, { chance: at(14, 90), rain: flat(3) }), '비 많이 온두⛈️ 실내 코스로 바꿔두'],
    ['천둥번개', day(27, { chance: at(14, 70), rain: at(14, 2), code: at(14, 95) }), '비 많이 온두⛈️ 실내 코스로 바꿔두'],
    ['눈', day(-1, { chance: at(14, 50), snow: at(14, 1) }), '눈 온두☃️ -1°니까 미끄럼 조심하삼'],
    ['비', day(9, { chance: at(14, 50), rain: at(14, 1) }), '비 온두☔ 9°니까 우산 챙기삼'],
    ['비 올지도', day(9, { chance: at(14, 49), rain: at(14, 1) }), '비 올 수도 있두🌂 작은 우산 챙기삼'],
    ['눈 올지도', day(0, { chance: at(14, 30) }), '눈 올 수도 있두🌂 작은 우산 챙기삼'],
    ['폭염', day(34, { wind: flat(12) }), '34°니까 양산 챙기두'],
    ['한파', day(-7, { wind: flat(12) }), '-7°니까 패딩에 목두리 고고🥶'],
    ['강한 바람', day(5, { wind: at(15, 9) }), '바람 세게 분두💨 5°니까 모자 조심하삼'],
    ['일교차', day(20, { temperature: at(14, 20, 9) }), '낮엔 20° 밤엔 9°니까 겉옷 챙기두'],
    ['일교차가 딱 10도', day(20, { temperature: at(14, 20, 10) }), '20°니까 가볍게 입으삼😎'],
    ['더움', day(28), '28°니까 시원하게 입으삼☀️'],
    ['딱 좋음', day(27), '27°니까 가볍게 입으삼😎'],
    ['선선함', day(19), '19°니까 겉옷 챙기삼🍂'],
    ['쌀쌀함', day(11), '11°니까 예쁘고 따뜻하게 입두🧥'],
    ['추움', day(4), '4°니까 따뜻하게 입으삼'],
    ['추움 끝', day(-4), '-4°니까 따뜻하게 입으삼'],
    ['예보 없음', null, '일찍 자고 내일 보삼😴'],
    ['빈 예보', day(0, { temperature: flat(0).map(() => null) }), '일찍 자고 내일 보삼😴'],
  ];
  for (const [name, forecast, want] of cases) assert.equal(weatherLine(forecast), want, name);
});

test('날씨 문구: 데이트 시간 밖의 비와 빠진 값에 속지 않는다', () => {
  for (const hour of [9, 23]) assert.equal(weatherLine(day(9, { chance: at(hour, 90), rain: at(hour, 9) })), '9°니까 예쁘고 따뜻하게 입두🧥');
  for (const hour of [10, 22]) assert.match(weatherLine(day(9, { chance: at(hour, 90), rain: at(hour, 9) })), /^비 온두/);
  assert.match(weatherLine(day(9, { chance: [], rain: at(14, 1) })), /^비 온두/);
  assert.equal(weatherLine(day(9, { chance: [], rain: [], snow: [], wind: [], code: [] })), '9°니까 예쁘고 따뜻하게 입두🧥');
  assert.equal(weatherLine(day(-0.4)), '0°니까 따뜻하게 입으삼');
});

test('기념일: 우리 탭에 나오는 100일 단위와 주년에만 알린다', () => {
  const met = '2025-08-17';
  assert.equal(milestoneOn(met, addDays(met, 499)), '500일');
  assert.equal(milestoneOn(met, addDays(met, 498)), null);
  assert.equal(milestoneOn(met, '2026-08-17'), '1년');
  assert.equal(milestoneOn(met, met), null);
  assert.equal(milestoneOn('', '2026-08-17'), null);
  assert.equal(milestoneOn('2024-02-29', '2027-03-01'), '3년');
  assert.equal(milestoneOn('2024-02-29', '2028-02-29'), '4년');
  for (const firstMet of [met, '2024-02-29', '2023-12-31']) {
    for (let date = '2026-01-01'; date < '2028-12-31'; date = addDays(date, 1)) {
      const labels = upcomingAnniversaries(date, firstMet, 30).filter((a) => a.daysLeft === 0 && /(일|주년)$/.test(a.label) && /^\d/.test(a.label));
      const want = labels.find((a) => a.label.endsWith('주년'))?.label.replace('주년', '년') ?? labels[0]?.label ?? null;
      assert.equal(milestoneOn(firstMet, date), want, `${firstMet} ${date}`);
    }
  }
});

test('받은 설정과 일정은 모양을 확인하고 쓴다', () => {
  assert.deepEqual(toPrefs(null), DEFAULT_PREFS);
  assert.equal(DEFAULT_PREFS.showText, false);
  assert.deepEqual(toPrefs({ comments: false, eve: 'no', extra: true }), { ...DEFAULT_PREFS, comments: false });
  const plans = [{ id: 'b', date: '2027-01-09' }, { id: 'a', date: '2027-01-02' }, { id: 'old', date: '2026-12-01' }, { id: 'x/y', date: '2027-01-02' }, { id: 'c', date: '내일' }, null];
  assert.deepEqual(toSchedule({ plans, firstMetDate: '작년', recorded: ['2026-12-31', '2026-12-31', '2020-01-01', 7] }, '2027-01-01'), {
    plans: [{ id: 'a', date: '2027-01-02' }, { id: 'b', date: '2027-01-09' }], firstMetDate: '', recorded: ['2026-12-31'],
  });
  assert.equal(defaultRegion('두빈'), 'seongnam');
  assert.equal(defaultRegion('덩열'), 'yeongdeungpo');
});
