import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDiaryStats, parsePlacesInput, validateDiaryDraft } from './diaryValidation';
import { SEED_DIARY_ENTRIES } from '../data/seoulGyeonggiSpots';

test('validateDiaryDraft rejects empty required fields without silent fallbacks', () => {
  const result = validateDiaryDraft({
    title: '   ',
    visitedDate: '2026/12/17',
    regionGroup: '서울',
    areaName: '',
    weather: 'sunny',
    setting: 'outdoor',
    placesText: ' , , ',
    rating: 0,
    memo: '',
    photoKey: 'seongsu',
  });

  assert.equal(result.valid, false);
  assert.ok(result.errors.title);
  assert.ok(result.errors.visitedDate);
  assert.ok(result.errors.areaName);
  assert.ok(result.errors.placesText);
  assert.ok(result.errors.rating);
});

test('validateDiaryDraft accepts valid blueprint-compliant couple diary entry', () => {
  const result = validateDiaryDraft({
    title: '수원 행궁동 노을 산책 데이트',
    visitedDate: '2026-12-17',
    regionGroup: '경기',
    areaName: '수원 행궁동',
    weather: 'sunny',
    setting: 'outdoor',
    placesText: '행리단길 솥밥, 행궁다방, 방화수류정',
    rating: 5,
    memo: '단풍이 예쁘고 한옥 카페 분위기가 최고였다.',
    photoKey: 'suwon',
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.sanitized?.places, ['행리단길 솥밥', '행궁다방', '방화수류정']);
  assert.equal(result.sanitized?.regionGroup, '경기');
  assert.equal(result.sanitized?.rating, 5);
});

test('parsePlacesInput enforces max 8 items and trims whitespace', () => {
  const many = Array.from({ length: 12 }, (_, idx) => `장소 ${idx + 1}`).join(', ');
  const parsed = parsePlacesInput(many);
  assert.equal(parsed.length, 8);
  assert.equal(parsed[0], '장소 1');
});

test('computeDiaryStats accurately summarizes couple memories', () => {
  const stats = computeDiaryStats(SEED_DIARY_ENTRIES);
  assert.equal(stats.totalCount, 2);
  assert.equal(stats.averageRating, 5);
  assert.equal(stats.indoorCount, 1);
  assert.equal(stats.hybridCount, 1);
  assert.equal(computeDiaryStats([]).totalCount, 0);
});
