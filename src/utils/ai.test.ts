import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRST_PICKS, toPicks } from '../data/aiOptions';
import { expectedMs, finishMs, onStops, percentAt, secondsLeft, startPace, wordsAt } from './aiPace';

test('남은 시간은 지난번들에 걸린 시간으로 넉넉히 어림하고, 이상한 값은 쓰지 않는다', () => {
  assert.equal(expectedMs(null), 20_000);
  assert.equal(expectedMs(['x', -1, null]), 20_000);
  assert.equal(expectedMs([10_000]), 14_000);
  assert.equal(expectedMs([100_000, 1, 8_000, 10_000, 11_000, 60_000]), 14_000); // 최근 5번의 가운데 값
  assert.equal(expectedMs([500]), 6_000);
  assert.equal(expectedMs([300_000]), 35_000);
});

/** 0.1초마다 화면에 나오는 퍼센트 */
const drawn = (run: (now: number) => number, ms: number) => Array.from({ length: ms / 100 + 1 }, (_, i) => run(i * 100));
const steps = (list: number[]) => list.slice(1).map((p, i) => p - list[i]);

test('퍼센트는 한결같은 빠르기로 올라가고, 늦어져도 멈추지 않는다', () => {
  const pace = startPace(0, 10_000);
  const onTime = steps(drawn((now) => percentAt(pace, now), 10_000));
  assert.ok(onTime.every((s) => Math.abs(s - 0.95) < 1e-9));
  const late = steps(drawn((now) => percentAt(pace, 10_000 + now), 20_000));
  assert.ok(late.every((s) => s > 0 && s < 0.1));
  assert.equal(percentAt(pace, 90_000), 99);
  assert.deepEqual([secondsLeft(pace, 0), secondsLeft(pace, 9_500), secondsLeft(pace, 10_000)], [10, 1, null]);
});

test('장소가 정해지면 빠르기만 바뀌고, 껑충 뛰거나 남은 시간이 늘지 않는다', () => {
  for (const at of [[4_000, 5_000, 6_000], [4_000, 4_000, 4_000], [100, 101, 102], [19_000, 19_500, 19_900]]) {
    let pace = startPace(0, 20_000);
    let end = pace.end;
    const seen = drawn((now) => {
      at.forEach((t, i) => {
        if (t > now - 100 && t <= now) pace = onStops(pace, now, at[0], i + 1, 3);
      });
      assert.ok(pace.end <= end);
      end = pace.end;
      return percentAt(pace, now);
    }, 30_000);
    assert.ok(steps(seen).every((s) => s >= 0 && s <= 2.6), `${at} ${Math.max(...steps(seen))}`);
  }
  assert.ok(finishMs(20) === 1_500 && finishMs(95) === 250);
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
