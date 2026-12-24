import { useMemo, useState } from 'react';
import { Cloud, Edit3, Heart, Plus, Trash2, X } from 'lucide-react';
import { PHOTO_ASSETS, SETTING_LABELS, WEATHER_META } from '../data/seoulGyeonggiSpots';
import type {
  DiaryEntry,
  DiaryFormDraft,
  PhotoKey,
  RegionGroup,
  SettingType,
  WeatherCondition,
} from '../types';
import { computeDiaryStats, validateDiaryDraft } from '../utils/diaryValidation';
import { EditorialImage } from './EditorialImage';
import { MascotArtwork } from './MascotArtwork';

interface CoupleDiaryProps {
  entries: DiaryEntry[];
  loading: boolean;
  isCloudSynced: boolean;
  initialDraft: DiaryFormDraft | null;
  onClearInitialDraft: () => void;
  onSaveEntry: (draft: DiaryFormDraft, editingId: string | null) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onSignInRequest: () => void;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createEmptyDraft(): DiaryFormDraft {
  return {
    title: '',
    visitedDate: getTodayIso(),
    regionGroup: '서울',
    areaName: '',
    weather: 'sunny',
    setting: 'hybrid',
    placesText: '',
    rating: 5,
    memo: '',
    photoKey: 'seongsu',
  };
}

export function CoupleDiary({
  entries,
  loading,
  isCloudSynced,
  initialDraft,
  onClearInitialDraft,
  onSaveEntry,
  onDeleteEntry,
  onSignInRequest,
}: CoupleDiaryProps) {
  const [composerOpen, setComposerOpen] = useState(Boolean(initialDraft));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DiaryFormDraft>(() => initialDraft ?? createEmptyDraft());
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [regionFilter, setRegionFilter] = useState<'전체' | RegionGroup>('전체');

  const [lastPrefillKey, setLastPrefillKey] = useState<string | null>(
    initialDraft ? `${initialDraft.title}-${initialDraft.areaName}` : null,
  );
  if (initialDraft) {
    const incomingKey = `${initialDraft.title}-${initialDraft.areaName}`;
    if (incomingKey !== lastPrefillKey) {
      setLastPrefillKey(incomingKey);
      setEditingId(null);
      setDraft(initialDraft);
      setFieldErrors({});
      setComposerOpen(true);
    }
  }

  const stats = useMemo(() => computeDiaryStats(entries), [entries]);
  const filteredEntries = useMemo(
    () =>
      regionFilter === '전체'
        ? entries
        : entries.filter((entry) => entry.regionGroup === regionFilter),
    [entries, regionFilter],
  );

  function openNewComposer() {
    onClearInitialDraft();
    setLastPrefillKey(null);
    setEditingId(null);
    setDraft(createEmptyDraft());
    setFieldErrors({});
    setSubmitError(null);
    setComposerOpen(true);
  }

  function openEditComposer(entry: DiaryEntry) {
    onClearInitialDraft();
    setLastPrefillKey(null);
    setEditingId(entry.id);
    setDraft({
      title: entry.title,
      visitedDate: entry.visitedDate,
      regionGroup: entry.regionGroup,
      areaName: entry.areaName,
      weather: entry.weather,
      setting: entry.setting,
      placesText: entry.places.join(', '),
      rating: entry.rating,
      memo: entry.memo,
      photoKey: entry.photoKey,
    });
    setFieldErrors({});
    setSubmitError(null);
    setComposerOpen(true);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validation = validateDiaryDraft(draft);
    if (!validation.valid) {
      setFieldErrors(validation.errors as Record<string, string>);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setSubmitting(true);
    try {
      await onSaveEntry(draft, editingId);
      setComposerOpen(false);
      setEditingId(null);
      setDraft(createEmptyDraft());
      onClearInitialDraft();
      setLastPrefillKey(null);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : '기록을 저장하는 중 문제가 발생했어요.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-10">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-3xl overflow-hidden border border-[#EFE1D4] bg-[#FFF9F0] shrink-0">
            <MascotArtwork variant="diary" className="w-full h-full" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[#9A7B71]">두빈 커플의 추억 아카이브</p>
            <h2 className="text-3xl sm:text-4xl text-[#3A2823]">
              커플 데이트 다이어리
            </h2>
            <p className="text-sm text-[#755E57]">
              다녀온 서울·경기 맛집과 카페, 그날의 날씨와 솔직한 후기를 차곡차곡 남겨보세요.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openNewComposer}
          className="inline-flex items-center justify-center gap-1.5 px-5 py-3 text-sm font-semibold text-white bg-[#E55B73] rounded-2xl hover:bg-[#D14760] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          새 데이트 기록하기
        </button>
      </header>

      {/* Sync Notice for Local Mode */}
      {!isCloudSynced && (
        <div className="bg-[#FFFDF9] border border-[#EFE1D4] rounded-2xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[#6E5750]">
            <Cloud className="w-4 h-4 text-[#A89189] shrink-0" aria-hidden="true" />
            <span>
              현재 이 브라우저에 임시 저장 중이에요. Google 계정으로 로그인하면 커플 다이어리가
              클라우드에 안전하게 동기화됩니다.
            </span>
          </div>
          <button
            type="button"
            onClick={onSignInRequest}
            className="text-xs font-semibold text-[#E55B73] hover:text-[#C83D56] whitespace-nowrap shrink-0 cursor-pointer self-end sm:self-auto"
          >
            Google 로그인으로 동기화
          </button>
        </div>
      )}

      {/* Couple Diary Summary Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-6 py-5 border-y border-[#EFE1D4]">
        <div>
          <p className="text-xs text-[#8C7269] mb-1">기록한 데이트</p>
          <p className="font-rounded-display text-2xl text-[#3A2823] tabular-nums" data-testid="diary-total-count">
            {stats.totalCount}건
          </p>
        </div>
        <div>
          <p className="text-xs text-[#8C7269] mb-1">평균 만족도</p>
          <p className="font-rounded-display text-2xl text-[#3A2823] tabular-nums">
            {stats.totalCount > 0 ? `${stats.averageRating} / 5.0` : '-'}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#8C7269] mb-1">자주 찾은 지역</p>
          <p className="font-rounded-display text-xl text-[#3A2823] truncate">{stats.favoriteRegionLabel}</p>
        </div>
        <div>
          <p className="text-xs text-[#8C7269] mb-1">코스 유형 비중</p>
          <p className="font-rounded-display text-xl text-[#3A2823] tabular-nums">
            실내 {stats.indoorCount} · 야외 {stats.outdoorCount} · 복합 {stats.hybridCount}
          </p>
        </div>
      </section>

      {/* Inline Composer Panel */}
      {composerOpen && (
        <section
          aria-labelledby="diary-composer-title"
          className="bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-center justify-between">
            <h3 id="diary-composer-title" className="text-xl text-[#3A2823]">
              {editingId ? '데이트 기록 수정' : '새로운 데이트 기록 작성'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setComposerOpen(false);
                setEditingId(null);
                onClearInitialDraft();
              }}
              aria-label="작성 양식 닫기"
              className="p-2 text-[#A89189] hover:text-[#3A2823] rounded-xl cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleFormSubmit} noValidate className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label htmlFor="diary-title" className="block text-sm font-semibold text-[#3A2823]">
                  데이트 제목 *
                </label>
                <input
                  id="diary-title"
                  type="text"
                  maxLength={80}
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="예: 비 오는 날 서촌 파스타 & 찻집 데이트"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823] focus:outline-none focus:border-[#E55B73]"
                />
                {fieldErrors.title && (
                  <p role="alert" className="text-xs text-[#C83D56]">
                    {fieldErrors.title}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="diary-date" className="block text-sm font-semibold text-[#3A2823]">
                  방문 날짜 *
                </label>
                <input
                  id="diary-date"
                  type="date"
                  value={draft.visitedDate}
                  onChange={(e) => setDraft({ ...draft, visitedDate: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823] tabular-nums focus:outline-none focus:border-[#E55B73]"
                />
                {fieldErrors.visitedDate && (
                  <p role="alert" className="text-xs text-[#C83D56]">
                    {fieldErrors.visitedDate}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="diary-region-group" className="block text-sm font-semibold text-[#3A2823]">
                  권역
                </label>
                <select
                  id="diary-region-group"
                  value={draft.regionGroup}
                  onChange={(e) => setDraft({ ...draft, regionGroup: e.target.value as RegionGroup })}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823]"
                >
                  <option value="서울">서울</option>
                  <option value="경기">경기</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="diary-area" className="block text-sm font-semibold text-[#3A2823]">
                  세부 지역 *
                </label>
                <input
                  id="diary-area"
                  type="text"
                  maxLength={40}
                  value={draft.areaName}
                  onChange={(e) => setDraft({ ...draft, areaName: e.target.value })}
                  placeholder="예: 성수동, 수원 행궁동"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823] focus:outline-none focus:border-[#E55B73]"
                />
                {fieldErrors.areaName && (
                  <p role="alert" className="text-xs text-[#C83D56]">
                    {fieldErrors.areaName}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="diary-weather" className="block text-sm font-semibold text-[#3A2823]">
                  그날의 날씨
                </label>
                <select
                  id="diary-weather"
                  value={draft.weather}
                  onChange={(e) => setDraft({ ...draft, weather: e.target.value as WeatherCondition })}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823]"
                >
                  {(Object.keys(WEATHER_META) as WeatherCondition[]).map((w) => (
                    <option key={w} value={w}>
                      {WEATHER_META[w].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="diary-setting" className="block text-sm font-semibold text-[#3A2823]">
                  실내 · 야외
                </label>
                <select
                  id="diary-setting"
                  value={draft.setting}
                  onChange={(e) => setDraft({ ...draft, setting: e.target.value as SettingType })}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823]"
                >
                  <option value="indoor">실내 중심</option>
                  <option value="outdoor">야외 중심</option>
                  <option value="hybrid">실내·야외 함께</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="md:col-span-2 space-y-1.5">
                <label htmlFor="diary-places" className="block text-sm font-semibold text-[#3A2823]">
                  다녀온 맛집 · 카페 (쉼표로 구분) *
                </label>
                <input
                  id="diary-places"
                  type="text"
                  value={draft.placesText}
                  onChange={(e) => setDraft({ ...draft, placesText: e.target.value })}
                  placeholder="예: 연남 뇨끼 하우스, 경의선 숲길, 바이닐 카페"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823] focus:outline-none focus:border-[#E55B73]"
                />
                {fieldErrors.placesText && (
                  <p role="alert" className="text-xs text-[#C83D56]">
                    {fieldErrors.placesText}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <span className="block text-sm font-semibold text-[#3A2823]">커플 만족도 *</span>
                <div className="flex items-center gap-1.5 pt-1" role="group" aria-label="만족도 평점">
                  {[1, 2, 3, 4, 5].map((score) => (
                    <button
                      key={score}
                      type="button"
                      onClick={() => setDraft({ ...draft, rating: score })}
                      aria-label={`만족도 ${score}점`}
                      aria-pressed={draft.rating >= score}
                      className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-colors cursor-pointer ${
                        draft.rating >= score
                          ? 'bg-[#FFEBF0] border-[#F7C5CF] text-[#E55B73]'
                          : 'bg-[#FFFDF9] border-[#EAD8C9] text-[#D8C5B8] hover:text-[#A89189]'
                      }`}
                    >
                      <Heart
                        className="w-4 h-4"
                        fill={draft.rating >= score ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
                {fieldErrors.rating && (
                  <p role="alert" className="text-xs text-[#C83D56]">
                    {fieldErrors.rating}
                  </p>
                )}
              </div>
            </div>

            {/* Cover Photo Style Picker */}
            <div className="space-y-2">
              <span className="block text-sm font-semibold text-[#3A2823]">다이어리 커버 분위기</span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5" role="group" aria-label="커버 사진 선택">
                {(Object.keys(PHOTO_ASSETS) as PhotoKey[]).map((pKey) => {
                  const active = draft.photoKey === pKey;
                  return (
                    <button
                      key={pKey}
                      type="button"
                      onClick={() => setDraft({ ...draft, photoKey: pKey })}
                      className={`text-left rounded-2xl overflow-hidden border transition-all cursor-pointer ${
                        active
                          ? 'border-[#E55B73] ring-2 ring-[#E55B73]/20'
                          : 'border-[#EFE1D4] hover:border-[#DFC6B2]'
                      }`}
                    >
                      <div className="aspect-[4/3] bg-[#F6EAE0]">
                        <EditorialImage photoKey={pKey} className="w-full h-full" />
                      </div>
                      <p className="px-2 py-1.5 text-[11px] font-semibold text-[#5C443D] truncate">
                        {PHOTO_ASSETS[pKey].label}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="diary-memo" className="block text-sm font-semibold text-[#3A2823]">
                우리만의 추억 메모
              </label>
              <textarea
                id="diary-memo"
                rows={3}
                maxLength={1000}
                value={draft.memo}
                onChange={(e) => setDraft({ ...draft, memo: e.target.value })}
                placeholder="가장 맛있었던 메뉴, 좋았던 분위기, 다음에 또 오고 싶은 이유를 남겨보세요."
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFFDF9] border border-[#E9D9CA] rounded-2xl text-[#3A2823] focus:outline-none focus:border-[#E55B73] resize-y"
              />
              {fieldErrors.memo && (
                <p role="alert" className="text-xs text-[#C83D56]">
                  {fieldErrors.memo}
                </p>
              )}
            </div>

            {submitError && (
              <p role="alert" className="text-xs text-[#C83D56]">
                {submitError}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setComposerOpen(false);
                  setEditingId(null);
                  onClearInitialDraft();
                }}
                className="px-4 py-2.5 text-sm font-semibold text-[#5C443D] bg-[#F6EAE0] rounded-2xl hover:bg-[#EDE0D4] transition-colors cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-[#4A332D] rounded-2xl hover:bg-[#3A2823] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting ? '저장 중...' : editingId ? '수정 완료' : '다이어리 저장'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Region Filter + Diary Timeline */}
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div role="group" aria-label="다이어리 지역 필터" className="inline-flex items-center p-1 bg-[#F6EAE0] rounded-2xl">
            {(['전체', '서울', '경기'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRegionFilter(r)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  regionFilter === r
                    ? 'bg-[#FFFDF9] text-[#3A2823] shadow-xs'
                    : 'text-[#755E57] hover:text-[#3A2823]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <p className="text-xs text-[#8C7269] tabular-nums">
            {filteredEntries.length}개의 추억
          </p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2].map((n) => (
              <div key={n} className="h-72 bg-[#F6EAE0] rounded-3xl animate-pulse" />
            ))}
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl p-12 text-center space-y-4">
            <div className="mx-auto w-36 h-36 rounded-3xl overflow-hidden border border-[#F3E5D8] bg-[#FFF9F0]">
              <MascotArtwork variant="diary" className="w-full h-full" />
            </div>
            <p className="font-rounded-display text-xl text-[#3A2823]">아직 기록된 데이트가 없어요</p>
            <p className="text-sm text-[#755E57]">
              첫 번째 서울·경기 데이트 추억을 작성해 두빈 커플 다이어리를 채워보세요.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6" data-testid="diary-entries-list">
            {filteredEntries.map((entry) => (
              <article
                key={entry.id}
                className="bg-[#FFFDF9] border border-[#EFE1D4] rounded-3xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[16/9] bg-[#F6EAE0] overflow-hidden">
                    <EditorialImage
                      photoKey={entry.photoKey}
                      title={entry.title}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="p-6 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8C7269]">
                      <div className="flex items-center gap-1.5">
                        <span className="tabular-nums font-semibold text-[#5C443D]">
                          {entry.visitedDate}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {entry.regionGroup} {entry.areaName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{WEATHER_META[entry.weather].shortLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{SETTING_LABELS[entry.setting]}</span>
                      </div>

                      <div className="flex items-center gap-0.5 text-[#E55B73]" aria-label={`만족도 ${entry.rating}점`}>
                        {Array.from({ length: 5 }, (_, idx) => (
                          <Heart
                            key={idx}
                            className="w-3.5 h-3.5"
                            fill={idx < entry.rating ? 'currentColor' : 'none'}
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                    </div>

                    <h3 className="text-xl text-[#3A2823] leading-snug">{entry.title}</h3>

                    <p className="text-xs text-[#755E57]">
                      방문 코스 ·{' '}
                      <span className="text-[#3A2823] font-semibold">{entry.places.join(' → ')}</span>
                    </p>

                    {entry.memo && (
                      <p className="text-sm text-[#6E5750] leading-relaxed whitespace-pre-line pt-1">
                        {entry.memo}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-6 py-3.5 border-t border-[#F4E9DF] flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => openEditComposer(entry)}
                    aria-label={`'${entry.title}' 기록 수정`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#6E5750] hover:text-[#3A2823] rounded-xl hover:bg-[#F6EAE0] transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                    수정
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteEntry(entry.id)}
                    aria-label={`'${entry.title}' 기록 삭제`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#8C7269] hover:text-[#E55B73] rounded-xl hover:bg-[#FFF0F3] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    삭제
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
