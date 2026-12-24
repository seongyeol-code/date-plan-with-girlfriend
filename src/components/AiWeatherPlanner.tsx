import { useEffect, useState } from 'react';
import {
  BookHeart,
  Cloud,
  CloudRain,
  Loader2,
  Plus,
  RefreshCw,
  Snowflake,
  Sparkles,
  Sun,
  ThermometerSun,
} from 'lucide-react';
import { WEATHER_META } from '../data/seoulGyeonggiSpots';
import type { AiRecommendation, RegionGroup, WeatherCondition } from '../types';
import { MascotArtwork } from './MascotArtwork';

interface AiWeatherPlannerProps {
  initialRegionTarget?: { regionGroup: RegionGroup; district: string } | null;
  onClearInitialRegion?: () => void;
  onAddAiCourseToRoulette: (rec: AiRecommendation) => void;
  onRecordAiCourseInDiary: (rec: AiRecommendation, weather: WeatherCondition) => void;
}

const REGION_OPTIONS: { key: string; label: string; group: RegionGroup; district: string }[] = [
  // 서울 10개 구
  { key: 'seongdong', label: '서울 성동구 (성수·서울숲)', group: '서울', district: '성동구' },
  { key: 'jongno', label: '서울 종로구 (서촌·익선동)', group: '서울', district: '종로구' },
  { key: 'songpa', label: '서울 송파구 (잠실·송리단길)', group: '서울', district: '송파구' },
  { key: 'mapo', label: '서울 마포구 (연남·합정)', group: '서울', district: '마포구' },
  { key: 'yongsan', label: '서울 용산구 (한남·이태원)', group: '서울', district: '용산구' },
  { key: 'gangnam', label: '서울 강남구 (압구정·도산공원)', group: '서울', district: '강남구' },
  { key: 'seocho', label: '서울 서초구 (서래마을·반포)', group: '서울', district: '서초구' },
  { key: 'junggu', label: '서울 중구 (을지로·남산)', group: '서울', district: '중구' },
  { key: 'yeongdeungpo', label: '서울 영등포구 (여의도·문래)', group: '서울', district: '영등포구' },
  { key: 'gwangjin', label: '서울 광진구 (건대·뚝섬)', group: '서울', district: '광진구' },
  // 경기 10개 시
  { key: 'suwon', label: '경기 수원시 (행궁동·화성)', group: '경기', district: '수원시' },
  { key: 'paju', label: '경기 파주시 (출판도시·헤이리)', group: '경기', district: '파주시' },
  { key: 'seongnam', label: '경기 성남시 (분당·판교)', group: '경기', district: '성남시' },
  { key: 'namyangju', label: '경기 남양주시 (팔당·북한강)', group: '경기', district: '남양주시' },
  { key: 'goyang', label: '경기 고양시 (일산·밤리단길)', group: '경기', district: '고양시' },
  { key: 'hanam', label: '경기 하남시 (미사·스타필드)', group: '경기', district: '하남시' },
  { key: 'yongin', label: '경기 용인시 (보정동·고기리)', group: '경기', district: '용인시' },
  { key: 'hwaseong', label: '경기 화성시 (동탄 호수공원)', group: '경기', district: '화성시' },
  { key: 'gimpo', label: '경기 김포시 (라베니체·장기동)', group: '경기', district: '김포시' },
  { key: 'anyang', label: '경기 안양시 (예술공원·동편마을)', group: '경기', district: '안양시' },
];

const VIBE_OPTIONS = [
  '감성 브런치 & 산책',
  '조용한 힐링 & 북카페',
  '기념일 로맨틱 다이닝',
  '가성비 골목 맛집 투어',
];

const BUDGET_OPTIONS = ['2인 5만원 이하', '2인 5~8만원', '2인 8~12만원', '기념일 12만원 이상'];

const WEATHER_ICONS: Record<WeatherCondition, typeof Sun> = {
  sunny: Sun,
  rainy: CloudRain,
  cloudy: Cloud,
  cold: Snowflake,
  hot: ThermometerSun,
};

export function AiWeatherPlanner({
  initialRegionTarget,
  onClearInitialRegion,
  onAddAiCourseToRoulette,
  onRecordAiCourseInDiary,
}: AiWeatherPlannerProps) {
  const [regionKey, setRegionKey] = useState('seongdong');
  const [customRegionLabel, setCustomRegionLabel] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherCondition>('rainy');
  const [liveTempC, setLiveTempC] = useState<number | null>(null);
  const [liveWeatherNote, setLiveWeatherNote] = useState<string>('');
  const [loadingWeather, setLoadingWeather] = useState(false);

  const [vibe, setVibe] = useState(VIBE_OPTIONS[0]);
  const [budget, setBudget] = useState(BUDGET_OPTIONS[1]);
  const [preference, setPreference] = useState('');

  const [loadingAi, setLoadingAi] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recommendation, setRecommendation] = useState<AiRecommendation | null>(null);
  const [addedFeedback, setAddedFeedback] = useState(false);

  useEffect(() => {
    if (!initialRegionTarget) return;
    const matched = REGION_OPTIONS.find(
      (opt) =>
        opt.group === initialRegionTarget.regionGroup &&
        (opt.district === initialRegionTarget.district ||
          opt.label.includes(initialRegionTarget.district)),
    );
    if (matched) {
      setRegionKey(matched.key);
      setCustomRegionLabel(null);
    } else {
      setRegionKey(initialRegionTarget.regionGroup === '경기' ? 'suwon' : 'seongdong');
      setCustomRegionLabel(`${initialRegionTarget.regionGroup} ${initialRegionTarget.district}`);
    }
    setLiveWeatherNote('');
    onClearInitialRegion?.();
  }, [initialRegionTarget, onClearInitialRegion]);

  const selectedRegion = REGION_OPTIONS.find((r) => r.key === regionKey) ?? REGION_OPTIONS[0];
  const effectiveRegionLabel = customRegionLabel || selectedRegion.label;
  const weatherInfo = WEATHER_META[weather];

  async function handleFetchLiveWeather() {
    setLoadingWeather(true);
    setLiveWeatherNote('');
    try {
      const res = await fetch(`/api/weather?region=${encodeURIComponent(regionKey)}`);
      const data = await res.json();
      if (!res.ok) {
        setLiveWeatherNote(data.error || '실시간 날씨를 불러오지 못했어요.');
        return;
      }
      if (data.condition && WEATHER_META[data.condition as WeatherCondition]) {
        setWeather(data.condition as WeatherCondition);
      }
      if (typeof data.temperatureC === 'number') {
        setLiveTempC(data.temperatureC);
      }
      setLiveWeatherNote(
        `${data.region} 현재 기온 ${data.temperatureC}°C · 습도 ${data.humidity}% 기준으로 날씨를 자동 반영했어요.`,
      );
    } catch {
      setLiveWeatherNote('기상 정보를 불러오는 중 오류가 발생했어요. 아래에서 날씨를 직접 선택해 주세요.');
    } finally {
      setLoadingWeather(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoadingAi(true);
    setErrorMessage(null);
    setAddedFeedback(false);

    try {
      const response = await fetch('/api/ai/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          region: effectiveRegionLabel,
          weather,
          temperatureC: liveTempC ?? undefined,
          vibe,
          budget,
          preference,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || 'AI 코스 추천 요청에 실패했어요.');
        return;
      }
      if (!data.recommendation) {
        setErrorMessage('추천 코스 데이터를 받지 못했어요. 다시 시도해 주세요.');
        return;
      }
      setRecommendation(data.recommendation as AiRecommendation);
    } catch {
      setErrorMessage('서버와 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setLoadingAi(false);
    }
  }

  return (
    <div className="space-y-10">
      <header className="space-y-2">
        <p className="text-xs font-medium text-[#9A7B71]">날씨 맞춤 실내 · 야외 큐레이션</p>
        <h2 className="text-3xl sm:text-4xl text-[#3A2823]">
          AI 날씨 데이트 코스 추천
        </h2>
        <p className="text-sm text-[#755E57] max-w-2xl">
          맑은 날에는 산책과 테라스를, 비·눈·미세먼지가 있는 날에는 이동이 적은 실내 맛집과
          카페 중심으로 AI가 두빈 커플의 서울·경기 맞춤 동선을 설계해 드려요.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Conditions Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl p-6 space-y-6"
        >
          {/* Region Selector + Live Weather Button */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ai-region-select" className="text-sm font-semibold text-[#3A2823]">
                어디로 갈까요? (서울 · 경기)
              </label>
              <button
                type="button"
                onClick={handleFetchLiveWeather}
                disabled={loadingWeather}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#755E57] hover:text-[#E55B73] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingWeather ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                현재 날씨 불러오기
              </button>
            </div>

            <select
              id="ai-region-select"
              value={regionKey}
              onChange={(e) => {
                setRegionKey(e.target.value);
                setCustomRegionLabel(null);
                setLiveWeatherNote('');
              }}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823] focus:outline-none focus:border-[#E55B73]"
            >
              {REGION_OPTIONS.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </select>

            {customRegionLabel && (
              <p className="text-xs font-medium text-[#E55B73]">
                룰렛 당첨 지역 <span className="font-semibold">{customRegionLabel}</span> 기준으로 AI 코스를 추천해 드려요.
              </p>
            )}

            {liveWeatherNote && (
              <p className="text-xs text-[#755E57] leading-relaxed">{liveWeatherNote}</p>
            )}
          </div>

          {/* Weather Picker */}
          <div className="space-y-2.5">
            <span className="block text-sm font-semibold text-[#3A2823]">오늘 날씨 상태</span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="group" aria-label="날씨 선택">
              {(Object.keys(WEATHER_META) as WeatherCondition[]).map((wKey) => {
                const Icon = WEATHER_ICONS[wKey];
                const active = weather === wKey;
                return (
                  <button
                    key={wKey}
                    type="button"
                    onClick={() => setWeather(wKey)}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-2xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#4A332D] text-white border-[#4A332D]'
                        : 'bg-[#FFFDF9] text-[#5C443D] border-[#EAD8C9] hover:bg-[#FBF1E8]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {WEATHER_META[wKey].shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Instant Indoor/Outdoor Strategy Guidance */}
            <div
              className="p-4 rounded-2xl bg-[#FFF6EB] border border-[#F2DFC9] space-y-1"
              data-testid="weather-strategy-box"
            >
              <p className="text-xs font-semibold text-[#3A2823]">{weatherInfo.strategyTitle}</p>
              <p className="text-xs text-[#6E5750] leading-relaxed">{weatherInfo.strategyDesc}</p>
            </div>
          </div>

          {/* Vibe */}
          <div className="space-y-2">
            <label htmlFor="ai-vibe-select" className="block text-sm font-semibold text-[#3A2823]">
              원하는 데이트 분위기
            </label>
            <select
              id="ai-vibe-select"
              value={vibe}
              onChange={(e) => setVibe(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823] focus:outline-none focus:border-[#E55B73]"
            >
              {VIBE_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {/* Budget */}
          <div className="space-y-2">
            <span className="block text-sm font-semibold text-[#3A2823]">예산대</span>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="예산 선택">
              {BUDGET_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setBudget(opt)}
                  className={`px-3 py-2 text-xs font-semibold rounded-2xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    budget === opt
                      ? 'bg-[#4A332D] text-white border-[#4A332D]'
                      : 'bg-[#FFFDF9] text-[#5C443D] border-[#EAD8C9] hover:bg-[#FBF1E8]'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {/* Custom Preference */}
          <div className="space-y-2">
            <label htmlFor="ai-pref-input" className="block text-sm font-semibold text-[#3A2823]">
              여자친구 취향이나 추가 요청 (선택)
            </label>
            <textarea
              id="ai-pref-input"
              rows={2}
              maxLength={200}
              value={preference}
              onChange={(e) => setPreference(e.target.value)}
              placeholder="예: 파스타나 양식을 좋아하고, 너무 시끄럽지 않은 디저트 카페면 좋겠어요."
              className="w-full px-3.5 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823] placeholder:text-[#A89189] focus:outline-none focus:border-[#E55B73] resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={loadingAi}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-semibold text-white bg-[#E55B73] rounded-2xl hover:bg-[#D14760] transition-colors disabled:opacity-60 cursor-pointer"
          >
            {loadingAi ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                날씨에 맞는 코스 구성 중...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                AI 데이트 코스 추천받기
              </>
            )}
          </button>
        </form>

        {/* Right: AI Result Area with Cute Weather Mascot */}
        <div className="lg:col-span-7">
          {errorMessage && (
            <div
              role="alert"
              className="bg-[#FFFDF9] border border-[#F7C5CF] rounded-3xl p-6 space-y-2 text-sm text-[#9E2A3F]"
            >
              <p className="font-semibold text-[#7A1E2F]">추천 코스를 불러오지 못했어요</p>
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
          )}

          {loadingAi && !errorMessage && (
            <div className="bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl p-8 space-y-6 animate-pulse">
              <div className="space-y-3">
                <div className="h-4 w-36 bg-[#F2E4D8] rounded-lg" />
                <div className="h-7 w-3/4 bg-[#F2E4D8] rounded-lg" />
                <div className="h-4 w-full bg-[#F9EFE6] rounded-lg" />
              </div>
              <div className="space-y-4 pt-4 border-t border-[#F4E9DF]">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-20 bg-[#F9EFE6] rounded-2xl" />
                ))}
              </div>
            </div>
          )}

          {!loadingAi && !recommendation && !errorMessage && (
            <div className="bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl p-8 sm:p-10 text-center space-y-5">
              <div className="mx-auto w-52 h-52 rounded-3xl overflow-hidden border border-[#F3E5D8] bg-[#FFF9F0]">
                <MascotArtwork variant="weather" className="w-full h-full" />
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#9A7B71]">날씨 요정 곰돌이와 토끼</p>
                <h3 className="text-2xl text-[#3A2823]">
                  왼쪽에서 지역과 날씨를 골라보세요
                </h3>
                <p className="text-sm text-[#755E57] max-w-md mx-auto leading-relaxed">
                  비 오는 날엔 우산 쓰기 편한 실내 코스로, 맑은 날엔 햇살 좋은 산책 코스로
                  1차 맛집부터 2차 카페, 3차 즐길거리까지 다정하게 추천해 드릴게요.
                </p>
              </div>
            </div>
          )}

          {!loadingAi && recommendation && (
            <article
              className="bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl p-6 sm:p-8 space-y-6"
              data-testid="ai-recommendation-result"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#8C7269]">
                    <span className="font-semibold text-[#E55B73]">{recommendation.settingLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{recommendation.regionLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{recommendation.totalDuration}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{recommendation.estimatedBudget}</span>
                  </div>
                  <h3 className="text-2xl sm:text-3xl text-[#3A2823]">{recommendation.courseTitle}</h3>
                  <p className="text-sm text-[#6E5750] leading-relaxed">
                    {recommendation.weatherReason}
                  </p>
                </div>
                <div className="w-20 h-20 rounded-2xl overflow-hidden border border-[#EFE1D4] bg-[#FFF9F0] shrink-0 hidden sm:block">
                  <MascotArtwork variant="weather" className="w-full h-full" />
                </div>
              </div>

              {/* 3-Stop Itinerary */}
              <ol className="divide-y divide-[#F4E9DF] border-y border-[#EFE1D4]">
                {recommendation.stops.map((stop) => (
                  <li key={`${stop.order}-${stop.name}`} className="py-5 flex gap-4">
                    <div className="w-24 shrink-0">
                      <p className="text-xs font-bold text-[#E55B73] tabular-nums">
                        0{stop.order}
                      </p>
                      <p className="text-xs text-[#8C7269] mt-0.5 tabular-nums whitespace-nowrap">
                        {stop.timeSlot}
                      </p>
                    </div>
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#8C7269]">
                        <span className="font-semibold text-[#5C443D]">{stop.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{stop.indoorOutdoor}</span>
                        <span aria-hidden="true">·</span>
                        <span>{stop.neighborhood}</span>
                      </div>
                      <h4 className="text-lg text-[#3A2823]">{stop.name}</h4>
                      <p className="text-sm text-[#6E5750] leading-relaxed">{stop.description}</p>
                      <p className="text-xs text-[#8C7269]">
                        추천 포인트 · <span className="text-[#4A332D]">{stop.signaturePick}</span>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="text-xs text-[#6E5750] leading-relaxed bg-[#FFF6EB] rounded-2xl p-4">
                <span className="font-semibold text-[#3A2823]">두빈 커플 실전 팁 · </span>
                {recommendation.coupleTip}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onAddAiCourseToRoulette(recommendation);
                    setAddedFeedback(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#4A332D] bg-[#F6EAE0] rounded-2xl hover:bg-[#EDE0D4] transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  {addedFeedback ? '룰렛 후보에 추가됨' : '이 코스 룰렛에 추가'}
                </button>
                <button
                  type="button"
                  onClick={() => onRecordAiCourseInDiary(recommendation, weather)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-[#4A332D] rounded-2xl hover:bg-[#3A2823] transition-colors cursor-pointer"
                >
                  <BookHeart className="w-4 h-4" aria-hidden="true" />
                  이 코스로 다이어리 쓰기
                </button>
              </div>
            </article>
          )}
        </div>
      </div>
    </div>
  );
}
