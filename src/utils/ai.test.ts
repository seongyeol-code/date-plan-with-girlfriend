import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRST_PICKS, toPicks } from '../data/aiOptions';
import { ALMOST, expectedMs, onStops, percentAt, secondsLeft, startPace, wordsAt } from './aiPace';

test('남은 시간은 지난번들에 걸린 시간으로 어림하고, 이상한 값은 쓰지 않는다', () => {
  assert.equal(expectedMs(null), 14_000);
  assert.equal(expectedMs(['x', -1, null]), 14_000);
  assert.equal(expectedMs([10_000]), 11_500);
  assert.equal(expectedMs([100_000, 1, 8_000, 9_000, 10_000, 60_000]), 10_350); // 최근 5번의 가운데 값
  assert.equal(expectedMs([500]), 4_000);
  assert.equal(expectedMs([300_000]), 45_000);
});

test('퍼센트는 고르게 올라가다가 답이 올 때까지 99%에서 기다린다', () => {
  const pace = startPace(1_000, 10_000);
  assert.equal(percentAt(pace, 0), 0);
  assert.equal(percentAt(pace, 6_000), ALMOST / 2);
  assert.equal(percentAt(pace, 60_000), ALMOST);
  assert.deepEqual([secondsLeft(pace, 1_000), secondsLeft(pace, 10_500), secondsLeft(pace, 11_000)], [10, 1, null]);
});

test('장소가 정해지면 앞으로만 가고, 남은 시간은 줄기만 한다', () => {
  const pace = startPace(0, 10_000);
  const one = onStops(pace, 2_000, 10_000, 1, 2);
  assert.equal(percentAt(one, 2_000), 50);
  assert.ok(one.end < pace.end && one.end > 2_000);
  assert.equal(onStops(pace, 9_000, 10_000, 1, 2), pace); // 이미 더 가 있으면 그대로
  const all = onStops(one, 3_000, 10_000, 2, 2);
  assert.equal(percentAt(all, 3_000), 85);
  assert.ok(all.end <= one.end);
  assert.equal(percentAt(onStops(startPace(0, 10_000), 0, 10_000, 9, 3), 0), 85);
});

test('로딩 문구는 정해 둔 퍼센트에서 바뀐다', () => {
  assert.deepEqual([0, 14.9, 15, 40, 65, 85, 99, 100].map((p) => wordsAt(p, false)), [
    '날씨부터 보는 중이두☁️', '날씨부터 보는 중이두☁️', '맛집 뒤지는 중이두🍝', '카페 고르는 중이두☕', '둘이 놀 데 찾는 중이두🎡', '동선 짜는 중이두🗺️', '동선 짜는 중이두🗺️', '다 됐두!',
  ]);
  assert.equal(wordsAt(99, true), 'AI가 고민이 많두🥹');
  assert.equal(wordsAt(100, true), '다 됐두!');
});

test('고른 것은 지금 있는 항목만 남긴다', () => {
  for (const bad of [null, 'x', 3, [], {}]) assert.deepEqual(toPicks(bad), { ...FIRST_PICKS, moods: [] });
  assert.deepEqual(toPicks({ moods: ['사진 남기기', '없는 것', '맛있게 먹기'], budget: '100만원', long: ['반나절'], time: '저녁', eats: '한식', plays: ['네컷', '네컷'], musts: [null] }), {
    moods: ['맛있게 먹기', '사진 남기기'], budget: '5~10만원', long: '', time: '저녁', eats: [], plays: ['네컷'], musts: [],
  });
});
