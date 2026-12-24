import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_DISTRICT_COURSES, CURATED_SPOTS } from '../data/seoulGyeonggiSpots';
import {
  buildDistrictRoulettePool,
  buildPresetRoulettePool,
  buildWheelSlicePath,
  computeSpinTargetRotation,
  filterSpots,
  getRecommendedCoursesForDistrict,
  getWinningSliceIndex,
} from './roulette';

test('CURATED_SPOTS provides 20 Seoul (10 구) and Gyeonggi (10 시) date courses', () => {
  assert.equal(CURATED_SPOTS.length, 20);
  const seoulSpots = CURATED_SPOTS.filter((s) => s.regionGroup === '서울');
  const gyeonggiSpots = CURATED_SPOTS.filter((s) => s.regionGroup === '경기');
  assert.equal(seoulSpots.length, 10);
  assert.equal(gyeonggiSpots.length, 10);

  // Every Seoul spot maps to a unique 구, and every Gyeonggi spot maps to a unique 시
  const seoulDistricts = new Set(seoulSpots.map((s) => s.district));
  const gyeonggiCities = new Set(gyeonggiSpots.map((s) => s.district));
  assert.equal(seoulDistricts.size, 10);
  assert.equal(gyeonggiCities.size, 10);
  assert.ok(Array.from(seoulDistricts).every((d) => d.endsWith('구')));
  assert.ok(Array.from(gyeonggiCities).every((d) => d.endsWith('시')));
});

test('buildDistrictRoulettePool builds separate Seoul 구별 and Gyeonggi 시별 pools', () => {
  const seoulPool = buildDistrictRoulettePool(CURATED_SPOTS, '서울', 'all');
  const gyeonggiPool = buildDistrictRoulettePool(CURATED_SPOTS, '경기', 'all');

  assert.equal(seoulPool.length, 10);
  assert.equal(gyeonggiPool.length, 10);
  assert.ok(seoulPool.every((item) => item.regionGroup === '서울' && item.label.endsWith('구')));
  assert.ok(gyeonggiPool.every((item) => item.regionGroup === '경기' && item.label.endsWith('시')));

  const seoulIndoor = buildDistrictRoulettePool(CURATED_SPOTS, '서울', 'indoor');
  assert.ok(seoulIndoor.length >= 4);
  assert.ok(seoulIndoor.every((item) => item.setting !== 'outdoor'));
});

test('getRecommendedCoursesForDistrict returns courses for every Seoul 구, Gyeonggi 시, and custom district', () => {
  const seoulPool = buildDistrictRoulettePool(CURATED_SPOTS, '서울', 'all');
  for (const item of seoulPool) {
    const recs = getRecommendedCoursesForDistrict(ALL_DISTRICT_COURSES, '서울', item.label);
    assert.ok(recs.length >= 1, `Expected recommendation for 서울 ${item.label}`);
    assert.equal(recs[0].courseStops.length, 3);
  }

  const gyeonggiPool = buildDistrictRoulettePool(CURATED_SPOTS, '경기', 'all');
  for (const item of gyeonggiPool) {
    const recs = getRecommendedCoursesForDistrict(ALL_DISTRICT_COURSES, '경기', item.label);
    assert.ok(recs.length >= 1, `Expected recommendation for 경기 ${item.label}`);
    assert.equal(recs[0].courseStops.length, 3);
  }

  // Bonus district (e.g. 관악구) & brand-new custom district fallback (e.g. 의정부시)
  const gwanakRecs = getRecommendedCoursesForDistrict(ALL_DISTRICT_COURSES, '서울', '관악구');
  assert.equal(gwanakRecs[0].district, '관악구');
  const customRecs = getRecommendedCoursesForDistrict(ALL_DISTRICT_COURSES, '경기', '의정부시');
  assert.equal(customRecs.length, 1);
  assert.equal(customRecs[0].district, '의정부시');
  assert.equal(customRecs[0].courseStops.length, 3);
});

test('getWinningSliceIndex maps clockwise rotations accurately to 12 o-clock pointer', () => {
  // 4 slices -> each 90 deg: [0..90), [90..180), [180..270), [270..360)
  assert.equal(getWinningSliceIndex(0, 4), 0);
  // Rotate clockwise by 45 deg -> slice 3 (270..360) moves under 0 deg pointer
  assert.equal(getWinningSliceIndex(45, 4), 3);
  // Rotate clockwise by 100 deg -> 360 - 100 = 260 -> slice 2
  assert.equal(getWinningSliceIndex(100, 4), 2);
  // Rotate clockwise by 280 deg -> 360 - 280 = 80 -> slice 0
  assert.equal(getWinningSliceIndex(280, 4), 0);
  // Handles multi-turn angles cleanly
  assert.equal(getWinningSliceIndex(360 * 7 + 190, 4), 1);
  // Empty pool guard
  assert.equal(getWinningSliceIndex(90, 0), -1);
});

test('computeSpinTargetRotation always lands on the requested slice index across 10 slices', () => {
  let rotation = 0;
  const sliceCount = 10;
  for (let target = 0; target < sliceCount; target += 1) {
    const result = computeSpinTargetRotation(rotation, sliceCount, target, 6, 0.5);
    assert.equal(result.winningIndex, target);
    assert.ok(result.nextRotationDeg > rotation + 360 * 5);
    assert.equal(getWinningSliceIndex(result.nextRotationDeg, sliceCount), target);
    rotation = result.nextRotationDeg;
  }
});

test('filterSpots filters Seoul/Gyeonggi spots by region, category, indoor/outdoor, and 구/시 keyword', () => {
  const gyeonggiIndoor = filterSpots(CURATED_SPOTS, {
    region: '경기',
    category: '전체',
    setting: 'indoor',
    query: '',
  });
  assert.ok(gyeonggiIndoor.length >= 4);
  assert.ok(gyeonggiIndoor.every((s) => s.regionGroup === '경기' && s.setting !== 'outdoor'));

  const seoulCafes = filterSpots(CURATED_SPOTS, {
    region: '서울',
    category: '카페',
    setting: '전체',
    query: '',
  });
  assert.ok(seoulCafes.length >= 2);
  assert.ok(seoulCafes.every((s) => s.regionGroup === '서울' && s.category === '카페'));

  const searchDistrict = filterSpots(CURATED_SPOTS, {
    region: '전체',
    category: '전체',
    setting: '전체',
    query: '화성시',
  });
  assert.equal(searchDistrict.length, 1);
  assert.equal(searchDistrict[0].district, '화성시');
});

test('buildPresetRoulettePool and buildWheelSlicePath return valid outputs', () => {
  const indoorPool = buildPresetRoulettePool(CURATED_SPOTS, 'indoor');
  assert.ok(indoorPool.length >= 3);
  assert.ok(indoorPool.every((item) => item.setting !== 'outdoor'));

  const path = buildWheelSlicePath(150, 150, 140, 0, 36);
  assert.ok(path.startsWith('M 150 150 L '));
  assert.ok(path.endsWith(' Z'));
});
