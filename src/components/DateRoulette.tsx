import { useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { BookHeart, MapPin, Plus, RotateCw, Sparkles, Trash2 } from 'lucide-react';
import {
  ALL_DISTRICT_COURSES,
  BONUS_DISTRICTS_BY_REGION,
  CURATED_SPOTS,
  SETTING_LABELS,
  WEATHER_META,
} from '../data/seoulGyeonggiSpots';
import type { CuratedSpot, RegionGroup, RouletteItem, SettingType } from '../types';
import {
  buildWheelSlicePath,
  computeSpinTargetRotation,
  getRecommendedCoursesForDistrict,
} from '../utils/roulette';
import { EditorialImage } from './EditorialImage';
import { MascotArtwork } from './MascotArtwork';

interface DateRouletteProps {
  seoulItems: RouletteItem[];
  gyeonggiItems: RouletteItem[];
  onApplyPreset: (regionGroup: RegionGroup, preset: 'all' | 'indoor' | 'outdoor') => void;
  onAddDistrictItem: (regionGroup: RegionGroup, districtName: string, setting?: SettingType) => void;
  onRemoveItem: (regionGroup: RegionGroup, id: string) => void;
  onRecordSpotInDiary: (spot: CuratedSpot) => void;
  onOpenAiForDistrict: (regionGroup: RegionGroup, districtName: string) => void;
}

const SLICE_PALETTE = [
  { fill: '#FFF7E0', text: '#3A2823' },
  { fill: '#FFE8EE', text: '#7A1E2F' },
  { fill: '#F9EFE5', text: '#3A2823' },
  { fill: '#5B4037', text: '#FFFBF6' },
  { fill: '#FCE6B8', text: '#3A2823' },
  { fill: '#FFE4D6', text: '#5C3124' },
  { fill: '#EAF4EC', text: '#2C4633' },
  { fill: '#F7E7F2', text: '#5C2C4D' },
  { fill: '#F3ECE4', text: '#3A2823' },
  { fill: '#FDE8D8', text: '#5A3222' },
];

export function DateRoulette({
  seoulItems,
  gyeonggiItems,
  onApplyPreset,
  onAddDistrictItem,
  onRemoveItem,
  onRecordSpotInDiary,
  onOpenAiForDistrict,
}: DateRouletteProps) {
  const [activeRegion, setActiveRegion] = useState<RegionGroup>('서울');
  const [rotationByRegion, setRotationByRegion] = useState<Record<RegionGroup, number>>({
    서울: 0,
    경기: 0,
  });
  const [winnerByRegion, setWinnerByRegion] = useState<Record<RegionGroup, RouletteItem | null>>({
    서울: null,
    경기: null,
  });
  const [isSpinning, setIsSpinning] = useState(false);
  const [tickerText, setTickerText] = useState<string>('서울 구별 룰렛을 돌려 오늘의 동네를 뽑아보세요');
  const [pointerTick, setPointerTick] = useState(false);

  const [newDistrict, setNewDistrict] = useState('');
  const [newSetting, setNewSetting] = useState<SettingType>('hybrid');
  const [inputError, setInputError] = useState<string | null>(null);

  const spinTimerRef = useRef<number | null>(null);
  const tickerIntervalRef = useRef<number | null>(null);
  const resultSectionRef = useRef<HTMLElement | null>(null);

  const items = activeRegion === '서울' ? seoulItems : gyeonggiItems;
  const rotationDeg = rotationByRegion[activeRegion];
  const winner = winnerByRegion[activeRegion];
  const unitLabel = activeRegion === '서울' ? '구' : '시';

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
      if (tickerIntervalRef.current) window.clearInterval(tickerIntervalRef.current);
    };
  }, []);

  // Keep ticker copy synchronized when switching between Seoul and Gyeonggi roulettes
  function handleSwitchRegion(nextRegion: RegionGroup) {
    if (isSpinning || nextRegion === activeRegion) return;
    setActiveRegion(nextRegion);
    setInputError(null);
    const savedWinner = winnerByRegion[nextRegion];
    if (savedWinner) {
      setTickerText(`${nextRegion} ${savedWinner.label}`);
    } else {
      setTickerText(
        nextRegion === '서울'
          ? '서울 구별 룰렛을 돌려 오늘의 동네를 뽑아보세요'
          : '경기 시별 룰렛을 돌려 오늘의 도시를 뽑아보세요',
      );
    }
  }

  function handleSpin() {
    if (isSpinning || items.length < 2) return;

    const spinningRegion = activeRegion;
    const pool = [...items];
    const startRotation = rotationByRegion[spinningRegion];

    setIsSpinning(true);
    setWinnerByRegion((prev) => ({ ...prev, [spinningRegion]: null }));

    const targetIndex = Math.floor(Math.random() * pool.length);
    const jitter = 0.25 + Math.random() * 0.5;
    const { nextRotationDeg, winningIndex } = computeSpinTargetRotation(
      startRotation,
      pool.length,
      targetIndex,
      6,
      jitter,
    );

    setRotationByRegion((prev) => ({
      ...prev,
      [spinningRegion]: nextRotationDeg,
    }));

    let tickStep = 0;
    tickerIntervalRef.current = window.setInterval(() => {
      const idx = tickStep % pool.length;
      setTickerText(`${spinningRegion} ${pool[idx].label}`);
      setPointerTick((prev) => !prev);
      tickStep += 1;
    }, 90);

    const spinDurationMs = 3600;
    spinTimerRef.current = window.setTimeout(() => {
      if (tickerIntervalRef.current) {
        window.clearInterval(tickerIntervalRef.current);
        tickerIntervalRef.current = null;
      }
      const chosen = pool[winningIndex] ?? pool[0];
      setIsSpinning(false);
      setPointerTick(false);
      setWinnerByRegion((prev) => ({ ...prev, [spinningRegion]: chosen }));
      setTickerText(`${spinningRegion} ${chosen.label}`);

      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        confetti({
          particleCount: 48,
          spread: 64,
          origin: { y: 0.62 },
          colors: ['#E55B73', '#F7C948', '#F9A8B8', '#C69C7B'],
        });
      }
    }, spinDurationMs);
  }

  function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newDistrict.trim();
    if (!trimmed) {
      setInputError(
        activeRegion === '서울'
          ? '추가할 서울 구 이름을 입력해주세요. (예: 동작구)'
          : '추가할 경기 시 이름을 입력해주세요. (예: 의정부시)',
      );
      return;
    }
    if (trimmed.length > 20) {
      setInputError('지역 이름은 20자 이내로 입력해주세요.');
      return;
    }
    if (items.length >= 14) {
      setInputError('룰렛 후보는 최대 14개까지 넣을 수 있습니다.');
      return;
    }
    if (items.some((i) => i.label === trimmed || i.district === trimmed)) {
      setInputError(`'${trimmed}'은(는) 이미 룰렛에 담겨 있어요.`);
      return;
    }
    setInputError(null);
    onAddDistrictItem(activeRegion, trimmed, newSetting);
    setNewDistrict('');
  }

  // Quick-add suggestions: default districts currently removed + bonus districts not yet in wheel
  const quickAddDistricts = useMemo(() => {
    const activeNames = new Set(items.map((i) => i.district || i.label));
    const defaults = CURATED_SPOTS.filter((s) => s.regionGroup === activeRegion).map(
      (s) => s.district,
    );
    const bonuses = BONUS_DISTRICTS_BY_REGION[activeRegion];
    const combined = Array.from(new Set([...defaults, ...bonuses]));
    return combined.filter((name) => !activeNames.has(name));
  }, [activeRegion, items]);

  // Recommended date courses for the winning Seoul 구 or Gyeonggi 시
  const recommendedCourses = useMemo(() => {
    if (!winner) return [];
    return getRecommendedCoursesForDistrict(
      ALL_DISTRICT_COURSES,
      activeRegion,
      winner.district || winner.label,
    );
  }, [activeRegion, winner]);

  const sliceCount = items.length;
  const sliceAngle = sliceCount > 0 ? 360 / sliceCount : 360;

  return (
    <div className="space-y-10">
      {/* Header + Dual Roulette Switcher */}
      <header className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#9A7B71]">
              결정 장애 해결 · 서울 구별 &amp; 경기 시별 랜덤 뽑기
            </p>
            <h2 className="text-3xl sm:text-4xl text-[#3A2823]">오늘의 데이트 룰렛</h2>
            <p className="text-sm text-[#755E57]">
              서울은 구별로, 경기는 시별로 따로 돌려보세요. 룰렛이 멈추면 당첨된 구·시에 딱 맞는
              추천 데이트 코스가 아래에 바로 펼쳐져요.
            </p>
          </div>
        </div>

        {/* Dedicated Seoul vs Gyeonggi Dual Roulette Switcher + Sub-Presets */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div
            role="tablist"
            aria-label="서울 경기 룰렛 선택"
            className="inline-flex items-center p-1.5 bg-[#F6EAE0] rounded-2xl self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeRegion === '서울'}
              disabled={isSpinning}
              onClick={() => handleSwitchRegion('서울')}
              className={`px-5 py-2.5 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                activeRegion === '서울'
                  ? 'bg-[#E55B73] text-white shadow-xs'
                  : 'text-[#6E5750] hover:text-[#3A2823]'
              }`}
            >
              서울 구별 룰렛{' '}
              <span className={activeRegion === '서울' ? 'text-white/90' : 'text-[#9A7B71]'}>
                ({seoulItems.length})
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeRegion === '경기'}
              disabled={isSpinning}
              onClick={() => handleSwitchRegion('경기')}
              className={`px-5 py-2.5 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                activeRegion === '경기'
                  ? 'bg-[#E55B73] text-white shadow-xs'
                  : 'text-[#6E5750] hover:text-[#3A2823]'
              }`}
            >
              경기 시별 룰렛{' '}
              <span className={activeRegion === '경기' ? 'text-white/90' : 'text-[#9A7B71]'}>
                ({gyeonggiItems.length})
              </span>
            </button>
          </div>

          <div
            role="group"
            aria-label={`${activeRegion} 룰렛 프리셋`}
            className="inline-flex items-center p-1 bg-[#F6EAE0] rounded-2xl self-start"
          >
            <button
              type="button"
              disabled={isSpinning}
              onClick={() => onApplyPreset(activeRegion, 'all')}
              className="px-3.5 py-2 text-xs font-semibold text-[#6E5750] hover:text-[#3A2823] hover:bg-[#FFFDF9] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {activeRegion} 기본 10{unitLabel}
            </button>
            <button
              type="button"
              disabled={isSpinning}
              onClick={() => onApplyPreset(activeRegion, 'indoor')}
              className="px-3.5 py-2 text-xs font-semibold text-[#6E5750] hover:text-[#3A2823] hover:bg-[#FFFDF9] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              비 오는 날 실내
            </button>
            <button
              type="button"
              disabled={isSpinning}
              onClick={() => onApplyPreset(activeRegion, 'outdoor')}
              className="px-3.5 py-2 text-xs font-semibold text-[#6E5750] hover:text-[#3A2823] hover:bg-[#FFFDF9] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              맑은 날 야외
            </button>
          </div>
        </div>
      </header>

      {/* Main Split: Wheel Left + Candidate 구/시 List Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Roulette Wheel & Random Slot Motion */}
        <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl p-6 sm:p-8 flex flex-col items-center space-y-6">
          {/* Random Shuffle Ticker Bar */}
          <div
            className="w-full max-w-md px-5 py-3.5 rounded-2xl bg-[#FFF6EB] border border-[#F2DFC9] text-center"
            aria-live="polite"
            data-testid="roulette-ticker"
          >
            <p className="text-[11px] font-medium text-[#8C7269] mb-0.5">
              {isSpinning
                ? `두근두근 ${activeRegion} ${unitLabel} 랜덤 셔플 중`
                : winner
                  ? `오늘의 당첨 ${activeRegion} ${unitLabel}`
                  : `${activeRegion} ${unitLabel}별 랜덤 티커`}
            </p>
            <p
              className={`font-rounded-display text-lg truncate ${
                isSpinning
                  ? 'text-[#E55B73] animate-ticker-spin'
                  : winner
                    ? 'text-[#E55B73]'
                    : 'text-[#3A2823]'
              }`}
            >
              {tickerText}
            </p>
          </div>

          {/* Interactive Wheel */}
          <div className="relative w-full max-w-[360px] aspect-square flex items-center justify-center">
            {/* Top Pointer */}
            <div
              className={`absolute -top-2 left-1/2 -translate-x-1/2 z-20 transition-transform duration-100 ${
                pointerTick ? '-rotate-12' : 'rotate-0'
              }`}
              aria-hidden="true"
            >
              <svg width="34" height="38" viewBox="0 0 32 36" fill="none">
                <path
                  d="M16 34L4 8C2.8 5.2 4.8 2 7.8 2H24.2C27.2 2 29.2 5.2 28 8L16 34Z"
                  fill="#E55B73"
                  stroke="#FFFDF9"
                  strokeWidth="2.5"
                />
              </svg>
            </div>

            {/* Rotating Wheel SVG */}
            <div
              data-testid="roulette-wheel"
              data-region={activeRegion}
              data-spinning={isSpinning ? 'true' : 'false'}
              className="w-full h-full rounded-full shadow-sm border-4 border-[#4A332D] overflow-hidden bg-[#FFFDF9]"
              style={{
                transform: `rotate(${rotationDeg}deg)`,
                transition: isSpinning
                  ? 'transform 3.6s cubic-bezier(0.14, 0.85, 0.22, 1)'
                  : 'none',
              }}
            >
              <svg
                viewBox="0 0 320 320"
                className="w-full h-full"
                role="img"
                aria-label={`${activeRegion} ${unitLabel}별 데이트 룰렛 휠`}
              >
                {sliceCount === 0 ? (
                  <circle cx="160" cy="160" r="158" fill="#F9EFE5" />
                ) : sliceCount === 1 ? (
                  <g>
                    <circle cx="160" cy="160" r="158" fill="#FFE8EE" />
                    <text
                      x="160"
                      y="160"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#7A1E2F"
                      fontSize="14"
                      fontWeight="600"
                    >
                      {items[0].label}
                    </text>
                  </g>
                ) : (
                  items.map((item, idx) => {
                    const startDeg = idx * sliceAngle;
                    const endDeg = (idx + 1) * sliceAngle;
                    const midDeg = startDeg + sliceAngle / 2;
                    const palette = SLICE_PALETTE[idx % SLICE_PALETTE.length];
                    const pathData = buildWheelSlicePath(160, 160, 158, startDeg, endDeg);

                    // Radial label positioned cleanly between hub and rim, upright on both halves
                    const textRad = ((midDeg - 90) * Math.PI) / 180;
                    const labelRadius = sliceCount >= 10 ? 104 : 98;
                    const tx = 160 + labelRadius * Math.cos(textRad);
                    const ty = 160 + labelRadius * Math.sin(textRad);
                    const isLeftHalf = midDeg > 180;
                    const textAngle = isLeftHalf ? midDeg + 90 : midDeg - 90;
                    const shortLabel =
                      item.label.length > 7 ? `${item.label.slice(0, 7)}…` : item.label;

                    return (
                      <g key={item.id}>
                        <path
                          d={pathData}
                          fill={palette.fill}
                          stroke="#E5D3C3"
                          strokeWidth="1.2"
                        />
                        <text
                          x={tx}
                          y={ty}
                          fill={palette.text}
                          fontSize={sliceCount > 10 ? '10.5' : '12'}
                          fontWeight="600"
                          textAnchor="middle"
                          dominantBaseline="middle"
                          transform={`rotate(${textAngle}, ${tx}, ${ty})`}
                        >
                          {shortLabel}
                        </text>
                      </g>
                    );
                  })
                )}
              </svg>
            </div>

            {/* Center Spin Hub Button */}
            <button
              type="button"
              onClick={handleSpin}
              disabled={isSpinning || items.length < 2}
              aria-label="중앙 GO 버튼으로 시작"
              className="absolute z-10 w-16 h-16 rounded-full bg-[#4A332D] text-[#FFFDF9] border-4 border-[#FFFDF9] flex items-center justify-center font-rounded-display text-sm hover:bg-[#E55B73] transition-colors disabled:opacity-50 cursor-pointer shadow-md"
            >
              {isSpinning ? 'SPIN' : 'GO'}
            </button>
          </div>

          <button
            type="button"
            onClick={handleSpin}
            disabled={isSpinning || items.length < 2}
            className="w-full max-w-xs inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-[#E55B73] rounded-2xl hover:bg-[#D14760] transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RotateCw
              className={`w-4 h-4 ${isSpinning ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {isSpinning
              ? `${activeRegion} ${unitLabel} 뽑는 중...`
              : items.length < 2
                ? `${unitLabel} 후보를 2개 이상 담아주세요`
                : '룰렛 돌리기'}
          </button>

          {/* Compact Winner Status Pill */}
          {winner && !isSpinning && (
            <div
              data-testid="roulette-winner-card"
              className="w-full px-5 py-4 rounded-2xl bg-[#FFF6EB] border border-[#F2DFC9] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-0.5">
                <p className="text-xs font-medium text-[#E55B73]">
                  오늘의 당첨 {activeRegion} 지역
                </p>
                <p className="font-rounded-display text-xl text-[#3A2823]">
                  {activeRegion} {winner.label}{' '}
                  <span className="text-sm text-[#8C7269] font-normal">· {winner.areaName}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  resultSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#4A332D] bg-[#FFFDF9] border border-[#E9D9CA] rounded-xl hover:bg-[#F6EAE0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-[#E55B73]" aria-hidden="true" />
                아래 추천 코스 보기
              </button>
            </div>
          )}
        </div>

        {/* Right: District/City Candidate Pool Management */}
        <div className="lg:col-span-5 bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl overflow-hidden border border-[#EFE1D4] bg-[#FEF6E8] shrink-0">
              <MascotArtwork variant="date" className="w-full h-full" />
            </div>
            <div>
              <h3 className="text-lg text-[#3A2823]">
                {activeRegion} {unitLabel} 후보 목록{' '}
                <span className="text-[#8C7269] text-sm tabular-nums">({items.length}/14)</span>
              </h3>
              <p className="text-xs text-[#8C7269]">
                원하는 {activeRegion} {unitLabel}만 남기거나 더 추가해서 돌려보세요
              </p>
            </div>
          </div>

          <ul
            className="divide-y divide-[#F4E9DF] max-h-[300px] overflow-y-auto"
            data-testid="roulette-items-list"
          >
            {items.map((item, idx) => (
              <li key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#3A2823] truncate">
                    <span className="text-xs text-[#A89189] tabular-nums mr-2">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    {item.label}
                  </p>
                  <p className="text-xs text-[#8C7269] pl-6 truncate">
                    {item.areaName} · {SETTING_LABELS[item.setting]}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={() => onRemoveItem(activeRegion, item.id)}
                  aria-label={`'${item.label}' 룰렛 후보 삭제`}
                  className="p-2 text-[#A89189] hover:text-[#E55B73] rounded-xl hover:bg-[#FFF0F3] transition-colors shrink-0 cursor-pointer disabled:opacity-40"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>

          {/* Quick-Add Available 구/시 Buttons */}
          {quickAddDistricts.length > 0 && items.length < 14 && (
            <div className="pt-3 border-t border-[#EFE1D4] space-y-2">
              <p className="text-xs font-semibold text-[#6E5750]">
                빠르게 추가할 수 있는 {activeRegion} {unitLabel}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {quickAddDistricts.map((dist) => (
                  <button
                    key={dist}
                    type="button"
                    disabled={isSpinning}
                    onClick={() => onAddDistrictItem(activeRegion, dist)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#4A332D] bg-[#F6EAE0] hover:bg-[#EDE0D4] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3 h-3 text-[#E55B73]" aria-hidden="true" />
                    {dist}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Add Custom 구 / 시 Form */}
          <form onSubmit={handleAddSubmit} className="pt-3 border-t border-[#EFE1D4] space-y-3">
            <label htmlFor="custom-roulette-label" className="block text-sm font-semibold text-[#3A2823]">
              다른 {activeRegion} {unitLabel} 직접 추가
            </label>
            <div className="flex gap-2">
              <input
                id="custom-roulette-label"
                type="text"
                value={newDistrict}
                maxLength={20}
                onChange={(e) => {
                  setNewDistrict(e.target.value);
                  if (inputError) setInputError(null);
                }}
                placeholder={activeRegion === '서울' ? '예: 동작구, 성북구' : '예: 의정부시, 시흥시'}
                className="flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823] placeholder:text-[#A89189] focus:outline-none focus:border-[#E55B73]"
              />
              <select
                aria-label="새 후보 실내 야외 구분"
                value={newSetting}
                onChange={(e) => setNewSetting(e.target.value as SettingType)}
                className="px-2.5 py-2 text-xs bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#4A332D] shrink-0"
              >
                <option value="hybrid">실내·야외</option>
                <option value="indoor">실내</option>
                <option value="outdoor">야외</option>
              </select>
            </div>
            {inputError && (
              <p role="alert" className="text-xs text-[#C83D56]">
                {inputError}
              </p>
            )}
            <button
              type="submit"
              disabled={isSpinning}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#4A332D] bg-[#F6EAE0] rounded-2xl hover:bg-[#EDE0D4] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              {activeRegion} 룰렛에 추가하기
            </button>
          </form>
        </div>
      </div>

      {/* Dedicated Below-Wheel Recommended Date Courses for Winning 구 / 시 */}
      <section
        ref={resultSectionRef}
        aria-labelledby="roulette-recommendation-heading"
        data-testid="roulette-recommended-courses"
        className="bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl p-6 sm:p-8 space-y-6"
      >
        {!winner || isSpinning ? (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6 py-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl overflow-hidden border border-[#EFE1D4] bg-[#FFF8EE] shrink-0">
                <MascotArtwork variant="date" className="w-full h-full" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#9A7B71]">
                  {activeRegion} {unitLabel}별 맞춤 코스 추천
                </p>
                <h3 id="roulette-recommendation-heading" className="text-xl sm:text-2xl text-[#3A2823]">
                  {isSpinning
                    ? `어느 ${activeRegion} ${unitLabel}가 나올지 두근두근 기다리는 중...`
                    : `${activeRegion} ${unitLabel}별 룰렛을 돌리면 추천 데이트 코스가 여기에 펼쳐져요`}
                </h3>
                <p className="text-sm text-[#755E57]">
                  당첨된 {unitLabel}의 1차 맛집부터 2차 카페, 3차 산책·전시 동선까지 한 번에 확인하고
                  다이어리나 AI 날씨 추천으로 이어갈 수 있어요.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#EFE1D4]">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl overflow-hidden border border-[#EFE1D4] bg-[#FFF8EE] shrink-0">
                  <MascotArtwork variant="date" className="w-full h-full" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#E55B73]">
                    룰렛 당첨 지역 추천 데이트 코스
                  </p>
                  <h3 id="roulette-recommendation-heading" className="text-2xl sm:text-3xl text-[#3A2823]">
                    {activeRegion} {winner.district || winner.label} 추천 데이트 코스
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenAiForDistrict(activeRegion, winner.district || winner.label)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#4A332D] bg-[#F6EAE0] rounded-2xl hover:bg-[#EDE0D4] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#E55B73]" aria-hidden="true" />
                {winner.district || winner.label} AI 날씨 코스 더 받기
              </button>
            </div>

            <div className="space-y-6">
              {recommendedCourses.map((course) => (
                <article
                  key={course.id}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start bg-[#FFFBF6] border border-[#EFE1D4] rounded-3xl p-5 sm:p-6"
                >
                  <div className="lg:col-span-5 space-y-3">
                    <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-[#F6EAE0]">
                      <EditorialImage
                        photoKey={course.photoKey}
                        title={course.name}
                        className="w-full h-full"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#755E57]">
                      <span className="font-semibold text-[#4A332D]">
                        {course.regionGroup} {course.district}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{course.areaName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{SETTING_LABELS[course.setting]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{course.estimatedBudget}</span>
                    </div>
                  </div>

                  <div className="lg:col-span-7 space-y-5">
                    <div className="space-y-2">
                      <h4 className="text-2xl text-[#3A2823] leading-snug">{course.name}</h4>
                      <p className="text-sm text-[#6E5750] leading-relaxed">{course.summary}</p>
                      <p className="text-xs text-[#8C7269]">
                        대표 메뉴 · <span className="text-[#4A332D]">{course.signatureMenu}</span>
                      </p>
                    </div>

                    {/* 3-Step Recommended Course Stops */}
                    <div className="border-t border-[#EFE1D4] pt-4 space-y-3">
                      <p className="text-xs font-semibold text-[#3A2823]">
                        {course.district} 추천 데이트 동선 ({course.duration})
                      </p>
                      <ol className="space-y-2.5">
                        {course.courseStops.map((stop, idx) => (
                          <li key={stop.step} className="flex items-start gap-3">
                            <span className="text-xs font-bold text-[#E55B73] tabular-nums pt-0.5 w-6 shrink-0">
                              0{idx + 1}
                            </span>
                            <div className="space-y-0.5">
                              <p className="text-sm font-semibold text-[#3A2823]">
                                {stop.place}{' '}
                                <span className="text-xs font-normal text-[#8C7269]">
                                  · {stop.step}
                                </span>
                              </p>
                              <p className="text-xs text-[#6E5750] leading-relaxed">{stop.detail}</p>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div className="bg-[#FFF6EB] rounded-2xl p-3.5 text-xs text-[#6E5750] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#3A2823]">교통 &amp; 팁 · </span>
                        {course.transitTip}
                      </div>
                      <span className="text-[#8C7269] whitespace-nowrap shrink-0">
                        추천 날씨: {course.bestWeather.map((w) => WEATHER_META[w].shortLabel).join(' · ')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => onRecordSpotInDiary(course)}
                        className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-[#4A332D] rounded-2xl hover:bg-[#3A2823] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <BookHeart className="w-4 h-4" aria-hidden="true" />
                        이 코스로 다이어리 쓰기
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
