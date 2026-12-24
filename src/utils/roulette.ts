import type { CuratedSpot, RegionGroup, RouletteItem, SettingType, SpotCategory } from '../types';

export interface SpotFilterCriteria {
  region: '전체' | RegionGroup;
  category: '전체' | SpotCategory;
  setting: '전체' | 'indoor' | 'outdoor';
  query: string;
}

/**
 * Filters Seoul/Gyeonggi curated spots deterministically.
 * Includes district (구/시) in keyword matching so users can search by "용산구", "화성시", etc.
 * Note: 'hybrid' spots match both 'indoor' and 'outdoor' filters so couples see flexible options.
 */
export function filterSpots(spots: CuratedSpot[], criteria: SpotFilterCriteria): CuratedSpot[] {
  const q = criteria.query.trim().toLowerCase();
  return spots.filter((spot) => {
    if (criteria.region !== '전체' && spot.regionGroup !== criteria.region) {
      return false;
    }
    if (criteria.category !== '전체' && spot.category !== criteria.category) {
      return false;
    }
    if (criteria.setting === 'indoor' && spot.setting === 'outdoor') {
      return false;
    }
    if (criteria.setting === 'outdoor' && spot.setting === 'indoor') {
      return false;
    }
    if (q) {
      const haystack = `${spot.name} ${spot.district} ${spot.areaName} ${spot.regionGroup} ${spot.summary} ${spot.signatureMenu}`.toLowerCase();
      if (!haystack.includes(q)) {
        return false;
      }
    }
    return true;
  });
}

/**
 * Given a wheel rotation angle in degrees (clockwise) and number of equal slices,
 * calculates the exact 0-based index of the slice aligned under the top pointer (12 o'clock / 0 deg).
 * Slice i spans [i * sliceAngle, (i + 1) * sliceAngle) clockwise starting from 12 o'clock when rotation = 0.
 */
export function getWinningSliceIndex(rotationDeg: number, sliceCount: number): number {
  if (sliceCount <= 0) {
    return -1;
  }
  const sliceAngle = 360 / sliceCount;
  // Normalize clockwise rotation into [0, 360)
  const normalized = ((rotationDeg % 360) + 360) % 360;
  // Pointer is fixed at 0 deg (top). Rotating the wheel clockwise by `normalized`
  // brings original wheel angle `(360 - normalized) % 360` under the pointer.
  const pointerAngleOnWheel = (360 - normalized) % 360;
  const index = Math.floor(pointerAngleOnWheel / sliceAngle);
  return Math.min(sliceCount - 1, Math.max(0, index));
}

/**
 * Computes a target clockwise rotation (in degrees) starting from `currentRotationDeg`
 * that performs `extraSpins` full turns and lands squarely inside `targetIndex` with slight natural offset.
 */
export function computeSpinTargetRotation(
  currentRotationDeg: number,
  sliceCount: number,
  targetIndex: number,
  extraSpins = 6,
  jitterFactor = 0.5, // 0..1 within safe inner 60% of slice
): { nextRotationDeg: number; winningIndex: number } {
  if (sliceCount <= 0) {
    return { nextRotationDeg: currentRotationDeg, winningIndex: -1 };
  }
  const safeTarget = ((targetIndex % sliceCount) + sliceCount) % sliceCount;
  const sliceAngle = 360 / sliceCount;
  // Stay safely inside [0.2, 0.8] of slice width so visual pointer never sits on a divider line
  const clampedJitter = Math.max(0.2, Math.min(0.8, jitterFactor));
  const desiredWheelAngle = (safeTarget + clampedJitter) * sliceAngle;
  // We need (360 - (nextRot % 360)) % 360 === desiredWheelAngle
  const desiredMod = (360 - desiredWheelAngle) % 360;
  const currentMod = ((currentRotationDeg % 360) + 360) % 360;
  const deltaToMod = (desiredMod - currentMod + 360) % 360;
  const nextRotationDeg = currentRotationDeg + Math.max(3, extraSpins) * 360 + deltaToMod;

  return {
    nextRotationDeg,
    winningIndex: getWinningSliceIndex(nextRotationDeg, sliceCount),
  };
}

/**
 * Builds SVG path data for an individual pie slice starting at 12 o'clock (top = -90 deg).
 */
export function buildWheelSlicePath(
  cx: number,
  cy: number,
  radius: number,
  startDegClockwiseFromTop: number,
  endDegClockwiseFromTop: number,
): string {
  const toRad = (deg: number) => ((deg - 90) * Math.PI) / 180;
  const startRad = toRad(startDegClockwiseFromTop);
  const endRad = toRad(endDegClockwiseFromTop);

  const x1 = cx + radius * Math.cos(startRad);
  const y1 = cy + radius * Math.sin(startRad);
  const x2 = cx + radius * Math.cos(endRad);
  const y2 = cy + radius * Math.sin(endRad);

  const largeArcFlag = endDegClockwiseFromTop - startDegClockwiseFromTop > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

/**
 * Builds a dedicated Seoul (구-based) or Gyeonggi (시-based) roulette pool
 * from curated courses, deduplicated by district so each slice represents a unique 구 or 시.
 */
export function buildDistrictRoulettePool(
  spots: CuratedSpot[],
  regionGroup: RegionGroup,
  preset: 'all' | 'indoor' | 'outdoor' = 'all',
): RouletteItem[] {
  const seen = new Set<string>();
  const result: RouletteItem[] = [];

  for (const spot of spots) {
    if (spot.regionGroup !== regionGroup) continue;
    if (preset === 'indoor' && spot.setting === 'outdoor') continue;
    if (preset === 'outdoor' && spot.setting === 'indoor') continue;
    if (seen.has(spot.district)) continue;
    seen.add(spot.district);

    result.push({
      id: `district-${regionGroup}-${spot.district}`,
      label: spot.district,
      regionGroup: spot.regionGroup,
      district: spot.district,
      areaName: spot.areaName,
      setting: spot.setting as SettingType,
      category: spot.category,
      sourceSpotId: spot.id,
    });
  }

  return result;
}

/**
 * Legacy preset helper preserved for backward compatibility and quick filtering.
 */
export function buildPresetRoulettePool(
  spots: CuratedSpot[],
  preset: 'all' | 'indoor' | 'outdoor',
): RouletteItem[] {
  const filtered = spots.filter((s) => {
    if (preset === 'indoor') return s.setting === 'indoor' || s.setting === 'hybrid';
    if (preset === 'outdoor') return s.setting === 'outdoor' || s.setting === 'hybrid';
    return true;
  });
  return filtered.slice(0, 10).map((s) => ({
    id: `spot-${s.id}`,
    label: s.district,
    regionGroup: s.regionGroup,
    district: s.district,
    areaName: s.areaName,
    setting: s.setting as SettingType,
    category: s.category,
    sourceSpotId: s.id,
  }));
}

/**
 * Finds curated date courses for a winning Seoul 구 or Gyeonggi 시.
 * Falls back to a clean custom-district template when a user adds a brand-new custom 구/시.
 */
export function getRecommendedCoursesForDistrict(
  allCourses: CuratedSpot[],
  regionGroup: RegionGroup,
  districtLabel: string,
): CuratedSpot[] {
  const normalized = districtLabel.trim().toLowerCase();
  const exactMatches = allCourses.filter(
    (c) =>
      c.regionGroup === regionGroup &&
      (c.district.toLowerCase() === normalized ||
        c.areaName.toLowerCase().includes(normalized) ||
        normalized.includes(c.district.toLowerCase())),
  );

  if (exactMatches.length > 0) {
    return exactMatches;
  }

  // Fallback tailored course for any custom user-added Seoul 구 / Gyeonggi 시
  return [
    {
      id: `custom-rec-${regionGroup}-${districtLabel}`,
      name: `${regionGroup} ${districtLabel} 감성 맛집 & 디저트 산책 코스`,
      shortTitle: `${districtLabel} 데이트`,
      regionGroup,
      district: districtLabel,
      areaName: districtLabel,
      category: '복합코스',
      setting: 'hybrid',
      bestWeather: ['sunny', 'cloudy', 'rainy'],
      photoKey: regionGroup === '서울' ? 'seongsu' : 'suwon',
      summary: `${regionGroup} ${districtLabel}의 로컬 인기 맛집과 포근한 카페, 산책 스팟을 한 번에 즐기는 두빈 커플 맞춤 코스입니다.`,
      signatureMenu: '제철 파스타 · 시그니처 라떼 · 수제 디저트',
      estimatedBudget: '2인 5~7만원',
      duration: '약 3시간 30분',
      transitTip: `${districtLabel} 중심가 대중교통 또는 공영주차장 이용 · 아래 AI 추천으로 더 자세한 장소도 받아볼 수 있어요.`,
      courseStops: [
        {
          step: '1차 맛집',
          place: `${districtLabel} 감성 브런치·다이닝`,
          detail: `${districtLabel}에서 평점 높은 아늑한 레스토랑에서 여유로운 식사`,
        },
        {
          step: '2차 카페',
          place: `${districtLabel} 로스터리 디저트 카페`,
          detail: '채광 좋은 자리에서 달콤한 케이크와 커피로 수다 타임',
        },
        {
          step: '3차 산책',
          place: `${districtLabel} 골목·공원 노을 산책`,
          detail: '손잡고 동네 풍경 둘러보며 오늘의 커플 사진 남기기',
        },
      ],
    },
  ];
}
