import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { ALL_DISTRICT_COURSES, CURATED_SPOTS } from './data/seoulGyeonggiSpots';
import type {
  ActiveTab,
  AiRecommendation,
  CuratedSpot,
  DiaryEntry,
  DiaryFormDraft,
  RegionGroup,
  RouletteItem,
  SettingType,
  WeatherCondition,
} from './types';
import { buildDistrictRoulettePool } from './utils/roulette';
import {
  addCloudRouletteItem,
  createCloudDiaryEntry,
  deleteCloudDiaryEntry,
  ensureUserProfile,
  fetchCloudDiaryEntries,
  fetchCloudRouletteItems,
  loadLocalCustomRoulette,
  loadLocalDiaryEntries,
  removeCloudRouletteItem,
  saveLocalCustomRoulette,
  saveLocalDiaryEntries,
  updateCloudDiaryEntry,
} from './services/diaryService';
import { SpotExplorer } from './components/SpotExplorer';
import { AiWeatherPlanner } from './components/AiWeatherPlanner';
import { DateRoulette } from './components/DateRoulette';
import { CoupleDiary } from './components/CoupleDiary';
import { ErrorBoundary } from './components/ErrorBoundary';

const NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'explore', label: '코스 탐색' },
  { id: 'ai', label: 'AI 날씨 추천' },
  { id: 'roulette', label: '데이트 룰렛' },
  { id: 'diary', label: '커플 다이어리' },
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function AppShell() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('explore');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>([]);
  const [diaryLoading, setDiaryLoading] = useState(true);
  const [diaryPrefill, setDiaryPrefill] = useState<DiaryFormDraft | null>(null);
  const [aiRegionTarget, setAiRegionTarget] = useState<{
    regionGroup: RegionGroup;
    district: string;
  } | null>(null);

  const [seoulRouletteItems, setSeoulRouletteItems] = useState<RouletteItem[]>(() => {
    const base = buildDistrictRoulettePool(CURATED_SPOTS, '서울', 'all');
    const localCustoms = loadLocalCustomRoulette().filter(
      (i) => i.regionGroup === '서울' && !base.some((b) => b.label === i.label),
    );
    return [...base, ...localCustoms].slice(0, 14);
  });

  const [gyeonggiRouletteItems, setGyeonggiRouletteItems] = useState<RouletteItem[]>(() => {
    const base = buildDistrictRoulettePool(CURATED_SPOTS, '경기', 'all');
    const localCustoms = loadLocalCustomRoulette().filter(
      (i) => i.regionGroup === '경기' && !base.some((b) => b.label === i.label),
    );
    return [...base, ...localCustoms].slice(0, 14);
  });

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Reset viewport scroll to top whenever switching primary views
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

  // Load couple diary and custom roulette items (Firestore when signed in, localStorage when guest)
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;

    async function loadUserData() {
      setDiaryLoading(true);
      if (user) {
        await ensureUserProfile(user);
        const [cloudDiary, cloudRoulette] = await Promise.all([
          fetchCloudDiaryEntries(user.uid),
          fetchCloudRouletteItems(user.uid),
        ]);
        if (!cancelled) {
          setDiaryEntries(cloudDiary);
          if (cloudRoulette.length > 0) {
            const cloudSeoul = cloudRoulette.filter((item) => item.regionGroup === '서울');
            const cloudGyeonggi = cloudRoulette.filter((item) => item.regionGroup === '경기');
            if (cloudSeoul.length > 0) {
              setSeoulRouletteItems((prev) => {
                const base = prev.filter((item) => !item.isCustom);
                const extras = cloudSeoul.filter((c) => !base.some((b) => b.label === c.label));
                return [...base, ...extras].slice(0, 14);
              });
            }
            if (cloudGyeonggi.length > 0) {
              setGyeonggiRouletteItems((prev) => {
                const base = prev.filter((item) => !item.isCustom);
                const extras = cloudGyeonggi.filter((c) => !base.some((b) => b.label === c.label));
                return [...base, ...extras].slice(0, 14);
              });
            }
          }
          setDiaryLoading(false);
        }
      } else {
        if (!cancelled) {
          setDiaryEntries(loadLocalDiaryEntries());
          setDiaryLoading(false);
        }
      }
    }

    loadUserData().catch((err) => {
      console.error(err);
      if (!cancelled) {
        setDiaryEntries(loadLocalDiaryEntries());
        setDiaryLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid]);

  const activeRouletteDistricts = useMemo(
    () =>
      new Set([
        ...seoulRouletteItems.map((item) => `서울:${item.district || item.label}`),
        ...gyeonggiRouletteItems.map((item) => `경기:${item.district || item.label}`),
      ]),
    [seoulRouletteItems, gyeonggiRouletteItems],
  );

  async function handleAuthClick() {
    setAuthNotice(null);
    if (user) {
      await signOut(auth);
      return;
    }
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthNotice('로그인 창을 열지 못했습니다. 브라우저 팝업 차단을 확인해주세요.');
      }
    }
  }

  function handleToggleRouletteSpot(spot: CuratedSpot) {
    const setTargetList =
      spot.regionGroup === '서울' ? setSeoulRouletteItems : setGyeonggiRouletteItems;
    setTargetList((prev) => {
      const exists = prev.some(
        (item) => item.district === spot.district || item.label === spot.district,
      );
      if (exists) {
        return prev.filter(
          (item) => item.district !== spot.district && item.label !== spot.district,
        );
      }
      if (prev.length >= 14) {
        return prev;
      }
      return [
        ...prev,
        {
          id: `district-${spot.regionGroup}-${spot.district}`,
          label: spot.district,
          regionGroup: spot.regionGroup,
          district: spot.district,
          areaName: spot.areaName,
          setting: spot.setting,
          category: spot.category,
          sourceSpotId: spot.id,
        },
      ];
    });
  }

  function handleApplyRoulettePreset(
    regionGroup: RegionGroup,
    preset: 'all' | 'indoor' | 'outdoor',
  ) {
    const nextPool = buildDistrictRoulettePool(CURATED_SPOTS, regionGroup, preset);
    if (regionGroup === '서울') {
      setSeoulRouletteItems(nextPool);
    } else {
      setGyeonggiRouletteItems(nextPool);
    }
  }

  async function handleAddDistrictRouletteItem(
    regionGroup: RegionGroup,
    districtName: string,
    setting?: SettingType,
  ) {
    const matchedCourse = ALL_DISTRICT_COURSES.find(
      (c) => c.regionGroup === regionGroup && c.district === districtName,
    );
    const setTargetList =
      regionGroup === '서울' ? setSeoulRouletteItems : setGyeonggiRouletteItems;

    if (matchedCourse) {
      setTargetList((prev) => {
        if (prev.some((i) => i.label === matchedCourse.district || i.district === matchedCourse.district)) {
          return prev;
        }
        return [
          ...prev,
          {
            id: `district-${regionGroup}-${matchedCourse.district}`,
            label: matchedCourse.district,
            regionGroup,
            district: matchedCourse.district,
            areaName: matchedCourse.areaName,
            setting: matchedCourse.setting,
            category: matchedCourse.category,
            sourceSpotId: matchedCourse.id,
          },
        ].slice(0, 14);
      });
      return;
    }

    const effectiveSetting: SettingType = setting ?? 'hybrid';
    if (user) {
      const saved = await addCloudRouletteItem(user, {
        label: districtName,
        regionGroup,
        areaName: districtName,
        setting: effectiveSetting,
        category: '복합코스',
      });
      setTargetList((prev) => [...prev, { ...saved, district: districtName }].slice(0, 14));
      return;
    }

    const localItem: RouletteItem = {
      id: `custom_${Date.now()}`,
      label: districtName,
      regionGroup,
      district: districtName,
      areaName: districtName,
      setting: effectiveSetting,
      category: '복합코스',
      isCustom: true,
    };
    setTargetList((prev) => {
      const next = [...prev, localItem].slice(0, 14);
      const otherCustoms = (regionGroup === '서울' ? gyeonggiRouletteItems : seoulRouletteItems).filter(
        (i) => i.isCustom,
      );
      saveLocalCustomRoulette([...next.filter((i) => i.isCustom), ...otherCustoms]);
      return next;
    });
  }

  async function handleRemoveRouletteItem(regionGroup: RegionGroup, id: string) {
    const currentList = regionGroup === '서울' ? seoulRouletteItems : gyeonggiRouletteItems;
    const otherList = regionGroup === '서울' ? gyeonggiRouletteItems : seoulRouletteItems;
    const target = currentList.find((item) => item.id === id);
    const setTargetList =
      regionGroup === '서울' ? setSeoulRouletteItems : setGyeonggiRouletteItems;

    setTargetList((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (!user) {
        saveLocalCustomRoulette([
          ...next.filter((i) => i.isCustom),
          ...otherList.filter((i) => i.isCustom),
        ]);
      }
      return next;
    });
    if (user && target?.isCustom) {
      await removeCloudRouletteItem(user.uid, id);
    }
  }

  function handleAddAiCourseToRoulette(rec: AiRecommendation) {
    const regionGroup: RegionGroup = rec.regionLabel.includes('경기') ? '경기' : '서울';
    const districtMatch = rec.regionLabel.match(/[가-힣]+(?:구|시)/);
    const districtLabel = districtMatch ? districtMatch[0] : rec.regionLabel.slice(0, 12);
    handleAddDistrictRouletteItem(regionGroup, districtLabel, rec.settingType);
  }

  function handleOpenAiForDistrict(regionGroup: RegionGroup, district: string) {
    setAiRegionTarget({ regionGroup, district });
    setActiveTab('ai');
  }

  function handleRecordSpotInDiary(spot: CuratedSpot) {
    setDiaryPrefill({
      title: spot.name,
      visitedDate: getTodayIso(),
      regionGroup: spot.regionGroup,
      areaName: `${spot.district} ${spot.areaName}`.slice(0, 40),
      weather: spot.bestWeather[0] ?? 'sunny',
      setting: spot.setting,
      placesText: spot.courseStops.map((s) => s.place).join(', '),
      rating: 5,
      memo: '',
      photoKey: spot.photoKey,
    });
    setActiveTab('diary');
  }

  function handleRecordAiCourseInDiary(rec: AiRecommendation, weather: WeatherCondition) {
    const regionGroup: RegionGroup = rec.regionLabel.includes('경기') ? '경기' : '서울';
    const areaName = rec.regionLabel.replace(/^(서울|경기)\s*/, '').trim() || rec.regionLabel;
    setDiaryPrefill({
      title: rec.courseTitle.slice(0, 80),
      visitedDate: getTodayIso(),
      regionGroup,
      areaName: areaName.slice(0, 40),
      weather,
      setting: rec.settingType,
      placesText: rec.stops.map((s) => s.name).join(', '),
      rating: 5,
      memo: '',
      photoKey: regionGroup === '경기' ? 'suwon' : 'seongsu',
    });
    setActiveTab('diary');
  }

  async function handleSaveDiaryEntry(draft: DiaryFormDraft, editingId: string | null) {
    if (user) {
      if (editingId) {
        const updated = await updateCloudDiaryEntry(user.uid, editingId, draft);
        setDiaryEntries((prev) =>
          prev.map((item) => (item.id === editingId ? updated : item)),
        );
      } else {
        const created = await createCloudDiaryEntry(user, draft);
        setDiaryEntries((prev) => [created, ...prev]);
      }
      return;
    }

    // Local preview persistence
    const now = Date.now();
    const places = draft.placesText
      .split(/[,\n/·]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);

    if (editingId) {
      setDiaryEntries((prev) => {
        const next = prev.map((item) =>
          item.id === editingId
            ? {
                ...item,
                title: draft.title.trim(),
                visitedDate: draft.visitedDate,
                regionGroup: draft.regionGroup,
                areaName: draft.areaName.trim(),
                weather: draft.weather,
                setting: draft.setting,
                places,
                rating: draft.rating,
                memo: draft.memo.trim(),
                photoKey: draft.photoKey,
                updatedAtMs: now,
              }
            : item,
        );
        saveLocalDiaryEntries(next);
        return next;
      });
    } else {
      const created: DiaryEntry = {
        id: `local_${now}`,
        ownerId: 'local-guest',
        title: draft.title.trim(),
        visitedDate: draft.visitedDate,
        regionGroup: draft.regionGroup,
        areaName: draft.areaName.trim(),
        weather: draft.weather,
        setting: draft.setting,
        places,
        rating: draft.rating,
        memo: draft.memo.trim(),
        photoKey: draft.photoKey,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setDiaryEntries((prev) => {
        const next = [created, ...prev];
        saveLocalDiaryEntries(next);
        return next;
      });
    }
  }

  async function handleDeleteDiaryEntry(id: string) {
    if (user) {
      await deleteCloudDiaryEntry(user.uid, id);
      setDiaryEntries((prev) => prev.filter((item) => item.id !== id));
      return;
    }
    setDiaryEntries((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveLocalDiaryEntries(next);
      return next;
    });
  }

  return (
    <div className="min-h-screen bg-[#FFFBF6] text-[#3A2823] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#FFFBF6]/95 backdrop-blur-sm border-b border-[#EFE1D4]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('explore')}
            className="font-rounded-display text-xl md:text-2xl text-[#3A2823] whitespace-nowrap shrink-0 cursor-pointer hover:text-[#E55B73] transition-colors"
          >
            두빈전용앱
          </button>

          {/* Zone 2: 4 concise single-line text nav links */}
          <nav aria-label="주요 메뉴" className="hidden md:flex items-center gap-7 text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-[#3A2823] border-[#E55B73]'
                      : 'text-[#755E57] border-transparent hover:text-[#3A2823]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={handleAuthClick}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#4A332D] rounded-xl hover:bg-[#3A2823] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {user ? `${(user.displayName || '두빈').slice(0, 6)} · 로그아웃` : 'Google 로그인'}
          </button>
        </div>

        {/* Compact Mobile Navigation (well below 15% viewport height cap) */}
        <nav
          aria-label="모바일 메뉴"
          className="md:hidden border-t border-[#EFE1D4] bg-[#FFFDF9] px-2 py-1.5 flex items-center justify-around gap-1"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`px-2.5 py-2 text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-[#C83D56] bg-[#FFEBF0]' : 'text-[#755E57]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {authNotice && (
        <div role="alert" className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4">
          <p className="text-xs text-[#9E2A3F] bg-[#FFF0F3] border border-[#F7C5CF] rounded-2xl px-4 py-2.5">
            {authNotice}
          </p>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {activeTab === 'explore' && (
          <SpotExplorer
            activeRouletteDistricts={activeRouletteDistricts}
            onToggleRouletteSpot={handleToggleRouletteSpot}
            onRecordSpotInDiary={handleRecordSpotInDiary}
            onNavigateToAi={() => setActiveTab('ai')}
            onNavigateToRoulette={() => setActiveTab('roulette')}
            diaryCount={diaryEntries.length}
            seoulRouletteCount={seoulRouletteItems.length}
            gyeonggiRouletteCount={gyeonggiRouletteItems.length}
          />
        )}

        {activeTab === 'ai' && (
          <AiWeatherPlanner
            initialRegionTarget={aiRegionTarget}
            onClearInitialRegion={() => setAiRegionTarget(null)}
            onAddAiCourseToRoulette={handleAddAiCourseToRoulette}
            onRecordAiCourseInDiary={handleRecordAiCourseInDiary}
          />
        )}

        {activeTab === 'roulette' && (
          <DateRoulette
            seoulItems={seoulRouletteItems}
            gyeonggiItems={gyeonggiRouletteItems}
            onApplyPreset={handleApplyRoulettePreset}
            onAddDistrictItem={handleAddDistrictRouletteItem}
            onRemoveItem={handleRemoveRouletteItem}
            onRecordSpotInDiary={handleRecordSpotInDiary}
            onOpenAiForDistrict={handleOpenAiForDistrict}
          />
        )}

        {activeTab === 'diary' && (
          <CoupleDiary
            entries={diaryEntries}
            loading={diaryLoading}
            isCloudSynced={Boolean(user)}
            initialDraft={diaryPrefill}
            onClearInitialDraft={() => setDiaryPrefill(null)}
            onSaveEntry={handleSaveDiaryEntry}
            onDeleteEntry={handleDeleteDiaryEntry}
            onSignInRequest={handleAuthClick}
          />
        )}
      </main>

      <footer className="border-t border-[#EFE1D4] bg-[#FFFDF9]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#755E57]">
          <p>두빈전용앱 · 서울과 경기의 따스한 데이트 순간을 위해</p>
          <p>날씨 맞춤 추천 · 데이트 룰렛 · 커플 다이어리</p>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
