import { useEffect, useMemo, useState } from 'react';
import { BookHeart, Check, Plus, Search, X } from 'lucide-react';
import { CURATED_SPOTS, SETTING_LABELS, WEATHER_META } from '../data/seoulGyeonggiSpots';
import type { CuratedSpot, RegionGroup, SpotCategory } from '../types';
import { filterSpots } from '../utils/roulette';
import { EditorialImage } from './EditorialImage';
import { MascotArtwork } from './MascotArtwork';

interface SpotExplorerProps {
  activeRouletteDistricts: Set<string>;
  onToggleRouletteSpot: (spot: CuratedSpot) => void;
  onRecordSpotInDiary: (spot: CuratedSpot) => void;
  onNavigateToAi: () => void;
  onNavigateToRoulette: () => void;
  diaryCount: number;
  seoulRouletteCount: number;
  gyeonggiRouletteCount: number;
}

export function SpotExplorer({
  activeRouletteDistricts,
  onToggleRouletteSpot,
  onRecordSpotInDiary,
  onNavigateToAi,
  onNavigateToRoulette,
  diaryCount,
  seoulRouletteCount,
  gyeonggiRouletteCount,
}: SpotExplorerProps) {
  const [region, setRegion] = useState<'전체' | RegionGroup>('전체');
  const [category, setCategory] = useState<'전체' | SpotCategory>('전체');
  const [setting, setSetting] = useState<'전체' | 'indoor' | 'outdoor'>('전체');
  const [query, setQuery] = useState('');
  const [selectedSpot, setSelectedSpot] = useState<CuratedSpot | null>(null);

  const filteredSpots = useMemo(
    () => filterSpots(CURATED_SPOTS, { region, category, setting, query }),
    [region, category, setting, query],
  );

  useEffect(() => {
    if (!selectedSpot) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedSpot(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedSpot]);

  return (
    <div className="space-y-14">
      {/* Split-Screen Warm Cozy Hero with Cute Couple Mascot */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between py-2">
          <div className="space-y-5">
            <p className="text-xs font-medium text-[#9A7B71] tracking-wide">
              두빈전용앱 · 서울 · 경기 커플 데이트 큐레이션
            </p>
            <h1 className="text-4xl sm:text-5xl lg:text-[3.1rem] text-[#3A2823] leading-[1.2]">
              오늘 날씨와 기분에 딱 맞는
              <br />
              우리 둘만의 따스한 데이트
            </h1>
            <p className="text-[15px] text-[#6E5750] leading-relaxed max-w-xl">
              서울 10개 구(성동·종로·용산·강남·영등포 등)부터 경기 10개 시(수원·파주·성남·일산·동탄·김포 등)까지.
              20개의 엄선 코스와 구·시별 데이트 룰렛, 날씨 맞춤 AI 추천을 한 곳에서 즐겨보세요.
            </p>
          </div>

          <div className="pt-8 flex flex-wrap items-center gap-3.5">
            <button
              type="button"
              onClick={onNavigateToAi}
              className="px-6 py-3.5 text-sm font-semibold text-white bg-[#E55B73] rounded-2xl hover:bg-[#D14760] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E55B73]"
            >
              날씨별 AI 코스 추천받기
            </button>
            <button
              type="button"
              onClick={onNavigateToRoulette}
              className="px-5 py-3.5 text-sm font-semibold text-[#4A332D] bg-[#FFFDF9] border border-[#EAD8C9] rounded-2xl hover:bg-[#FBF1E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4A332D]"
            >
              구·시별 데이트 룰렛 돌리기
            </button>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="h-full min-h-[300px] rounded-3xl overflow-hidden border border-[#EFE1D4] bg-[#FFFDF9] flex flex-col justify-between">
            <div className="flex-1 flex items-center justify-center p-5 bg-[#FFF9F2]">
              <div className="w-full max-w-[248px] aspect-square rounded-3xl overflow-hidden border border-[#F0E1D3]">
                <MascotArtwork variant="date" className="w-full h-full" />
              </div>
            </div>
            <div className="px-6 py-4 bg-[#FFFDF9] border-t border-[#EFE1D4] flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-[#9A7B71]">두빈 커플 메이트</p>
                <p className="font-rounded-display text-base text-[#3A2823]">
                  오늘은 어느 구·시로 맛있는 거 먹으러 갈까?
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width Warm Summary Row */}
      <section
        aria-label="큐레이션 요약"
        className="grid grid-cols-1 sm:grid-cols-3 gap-6 py-6 border-y border-[#EFE1D4]"
      >
        <div>
          <p className="text-xs text-[#8C7269] mb-1">큐레이션 지역</p>
          <p className="font-rounded-display text-2xl text-[#3A2823] tabular-nums">
            서울 · 경기 {CURATED_SPOTS.length}개 엄선 코스
          </p>
        </div>
        <div>
          <p className="text-xs text-[#8C7269] mb-1">구·시별 룰렛 후보</p>
          <p
            className="font-rounded-display text-2xl text-[#3A2823] tabular-nums"
            data-testid="explorer-roulette-count"
          >
            서울 {seoulRouletteCount}구 · 경기 {gyeonggiRouletteCount}시
          </p>
        </div>
        <div>
          <p className="text-xs text-[#8C7269] mb-1">두빈 커플 기록</p>
          <p className="font-rounded-display text-2xl text-[#3A2823] tabular-nums">
            총 {diaryCount}번의 데이트
          </p>
        </div>
      </section>

      {/* Curated Seoul / Gyeonggi Filter & Directory */}
      <section aria-labelledby="curated-heading" className="space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 id="curated-heading" className="text-2xl sm:text-3xl text-[#3A2823]">
              서울 · 경기 맛집 &amp; 카페 코스
            </h2>
            <p className="text-sm text-[#755E57] mt-1">
              지역과 실내·야외 조건을 골라 20개 엄선 코스를 둘러보고 룰렛 후보에 바로 담아보세요.
            </p>
          </div>

          <div className="relative w-full md:w-72">
            <label htmlFor="spot-search" className="sr-only">
              지역, 구, 시, 맛집, 카페 검색
            </label>
            <Search
              className="w-4 h-4 text-[#9A7B71] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="spot-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="용산구, 화성시, 파스타, 한옥..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823] placeholder:text-[#A89189] focus:outline-none focus:border-[#E55B73] transition-colors"
            />
          </div>
        </div>

        {/* Interactive Filter Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="지역 필터" className="inline-flex items-center p-1 bg-[#F6EAE0] rounded-2xl">
            {(['전체', '서울', '경기'] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setRegion(item)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  region === item
                    ? 'bg-[#FFFDF9] text-[#3A2823] shadow-xs'
                    : 'text-[#755E57] hover:text-[#3A2823]'
                }`}
              >
                {item}
              </button>
            ))}
          </div>

          <div role="group" aria-label="카테고리 필터" className="inline-flex items-center p-1 bg-[#F6EAE0] rounded-2xl">
            {(['전체', '맛집', '카페', '복합코스'] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(item)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  category === item
                    ? 'bg-[#FFFDF9] text-[#3A2823] shadow-xs'
                    : 'text-[#755E57] hover:text-[#3A2823]'
                }`}
              >
                {item}
              </button>
            ))}
          </div>

          <div role="group" aria-label="실내 야외 필터" className="inline-flex items-center p-1 bg-[#F6EAE0] rounded-2xl">
            {(
              [
                { value: '전체', label: '실내·야외 전체' },
                { value: 'indoor', label: '실내 추천' },
                { value: 'outdoor', label: '야외 추천' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSetting(opt.value)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  setting === opt.value
                    ? 'bg-[#FFFDF9] text-[#3A2823] shadow-xs'
                    : 'text-[#755E57] hover:text-[#3A2823]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Cards Grid */}
        {filteredSpots.length === 0 ? (
          <div className="bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl p-12 text-center">
            <p className="font-rounded-display text-lg text-[#3A2823] mb-2">
              조건에 맞는 데이트 코스를 찾지 못했어요
            </p>
            <p className="text-sm text-[#755E57] mb-6">
              필터를 초기화하거나 AI 날씨 추천에서 맞춤형 새 코스를 받아보세요.
            </p>
            <button
              type="button"
              onClick={() => {
                setRegion('전체');
                setCategory('전체');
                setSetting('전체');
                setQuery('');
              }}
              className="px-4 py-2 text-sm font-semibold text-[#3A2823] bg-[#F6EAE0] rounded-xl hover:bg-[#EFE1D4] transition-colors cursor-pointer"
            >
              필터 초기화
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" data-testid="spots-grid">
            {filteredSpots.map((spot) => {
              const districtKey = `${spot.regionGroup}:${spot.district}`;
              const inRoulette = activeRouletteDistricts.has(districtKey);
              return (
                <article
                  key={spot.id}
                  className="bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl overflow-hidden flex flex-col justify-between transition-colors hover:border-[#E2C9B6]"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => setSelectedSpot(spot)}
                      className="block w-full text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#E55B73]"
                      aria-label={`${spot.name} 상세 코스 보기`}
                    >
                      <div className="aspect-[4/3] overflow-hidden bg-[#F6EAE0]">
                        <EditorialImage
                          photoKey={spot.photoKey}
                          title={spot.name}
                          className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </div>
                      <div className="p-5 pb-3 space-y-2.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#8C7269]">
                          <span className="font-semibold text-[#5C443D]">
                            {spot.regionGroup} {spot.district}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{spot.areaName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{SETTING_LABELS[spot.setting]}</span>
                        </div>

                        <h3 className="text-xl text-[#3A2823] leading-snug group-hover:text-[#E55B73] transition-colors">
                          {spot.name}
                        </h3>

                        <p className="text-sm text-[#6E5750] leading-relaxed line-clamp-2">
                          {spot.summary}
                        </p>

                        <p className="text-xs text-[#8C7269] pt-1">
                          대표 메뉴 · <span className="text-[#4A332D]">{spot.signatureMenu}</span>
                        </p>
                      </div>
                    </button>
                  </div>

                  <div className="px-5 py-4 border-t border-[#F4E9DF] flex items-center justify-between gap-2">
                    <span className="text-xs text-[#8C7269] tabular-nums">{spot.estimatedBudget}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleRouletteSpot(spot)}
                        aria-label={
                          inRoulette
                            ? `${spot.name} 룰렛 후보에서 빼기`
                            : `${spot.name} 룰렛 후보 담기`
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          inRoulette
                            ? 'bg-[#4A332D] text-white hover:bg-[#3A2823]'
                            : 'bg-[#F6EAE0] text-[#4A332D] hover:bg-[#EDE0D4]'
                        }`}
                      >
                        {inRoulette ? (
                          <>
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            룰렛 담김
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            룰렛 담기
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onRecordSpotInDiary(spot)}
                        aria-label={`${spot.name} 커플 다이어리에 기록`}
                        className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-[#755E57] hover:text-[#E55B73] rounded-xl hover:bg-[#FFF0F3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <BookHeart className="w-3.5 h-3.5" aria-hidden="true" />
                        기록
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Accessible Spot Detail Modal */}
      {selectedSpot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="spot-modal-title"
          className="fixed inset-0 z-50 bg-[#2C1E1A]/55 flex items-center justify-center p-4 sm:p-6"
          onClick={() => setSelectedSpot(null)}
        >
          <div
            className="bg-[#FFFDF9] rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-[#EFE1D4]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/9] bg-[#F6EAE0]">
              <EditorialImage
                photoKey={selectedSpot.photoKey}
                title={selectedSpot.name}
                className="w-full h-full"
              />
              <button
                type="button"
                onClick={() => setSelectedSpot(null)}
                aria-label="상세 창 닫기"
                className="absolute top-4 right-4 w-10 h-10 rounded-full bg-[#FFFDF9]/95 text-[#3A2823] flex items-center justify-center hover:bg-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#8C7269] mb-2">
                  <span className="font-semibold text-[#4A332D]">
                    {selectedSpot.regionGroup} {selectedSpot.district} ({selectedSpot.areaName})
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedSpot.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{SETTING_LABELS[selectedSpot.setting]}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{selectedSpot.duration}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{selectedSpot.estimatedBudget}</span>
                </div>
                <h3 id="spot-modal-title" className="text-2xl text-[#3A2823]">
                  {selectedSpot.name}
                </h3>
                <p className="text-sm text-[#6E5750] leading-relaxed mt-2">{selectedSpot.summary}</p>
              </div>

              <div className="border-t border-[#EFE1D4] pt-5 space-y-4">
                <h4 className="text-base text-[#3A2823]">추천 동선 타임라인</h4>
                <ol className="space-y-3">
                  {selectedSpot.courseStops.map((stop, idx) => (
                    <li key={stop.step} className="flex items-start gap-4">
                      <span className="text-xs font-bold text-[#E55B73] tabular-nums pt-0.5 w-6 shrink-0">
                        0{idx + 1}
                      </span>
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#3A2823]">
                          {stop.place}{' '}
                          <span className="text-xs font-normal text-[#8C7269]">· {stop.step}</span>
                        </p>
                        <p className="text-xs text-[#6E5750] leading-relaxed">{stop.detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="border-t border-[#EFE1D4] pt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-[#6E5750]">
                <div>
                  <p className="font-semibold text-[#3A2823] mb-1">추천 날씨</p>
                  <p>
                    {selectedSpot.bestWeather.map((w) => WEATHER_META[w].shortLabel).join(' · ')}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-[#3A2823] mb-1">교통 및 방문 팁</p>
                  <p>{selectedSpot.transitTip}</p>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => onToggleRouletteSpot(selectedSpot)}
                  className="px-4 py-2.5 text-sm font-semibold text-[#4A332D] bg-[#F6EAE0] rounded-2xl hover:bg-[#EDE0D4] transition-colors cursor-pointer"
                >
                  {activeRouletteDistricts.has(`${selectedSpot.regionGroup}:${selectedSpot.district}`)
                    ? `${selectedSpot.district} 룰렛에서 빼기`
                    : `${selectedSpot.district} 룰렛에 담기`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRecordSpotInDiary(selectedSpot);
                    setSelectedSpot(null);
                  }}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#E55B73] rounded-2xl hover:bg-[#D14760] transition-colors cursor-pointer"
                >
                  이 코스로 다이어리 쓰기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
