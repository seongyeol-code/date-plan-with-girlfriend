import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { DiaryDraft, DiaryEntry, PhotoEdit, PlannerState } from '../types';
import {
  byNewest,
  createCloudDiary,
  deleteCloudDiary,
  ensureUserProfile,
  fetchCloudDiary,
  loadLegacyRouletteLabels,
  loadLocalDiary,
  makeId,
  saveLocalDiary,
  updateCloudDiary,
  watchDiary,
} from '../services/diaryService';
import {
  clearGuestPlanner,
  fetchCloudPlanner,
  hasUnsyncedPlanner,
  loadLocalPlanner,
  saveCloudPlanner,
  saveLocalPlanner,
} from '../services/plannerService';
import {
  deleteLocalPhoto,
  loadCloudPhoto,
  loadLocalPhoto,
  markUnsent,
  removePhotos,
  sendUnsentPhotos,
  storePhotos,
} from '../services/photoService';
import { emptyPlanner, mergePlanner, sanitizePlanner } from '../utils/planner';
import { withTimeout } from '../utils/async';
import { changedFields, mergePhotoIds, photoIdsOf, validateDiary } from '../utils/diary';

const NOTICE = {
  diaryOffline: '클라우드에 올리지 못한 기록은 이 기기에 두었어요. 다음에 열 때 다시 올릴게요.',
  diaryUnavailable: '계정에 있는 기록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해주세요.',
  plannerOffline: '찜과 일정은 아직 이 기기에만 저장돼요.',
  photoLate: (count: number) => `사진 ${count}장은 이 기기에만 저장했두.`,
  photoLost: (count: number) => `기록은 남겼지만 사진 ${count}장은 저장하지 못했어요.`,
};

function withLegacyRoulette(state: PlannerState): PlannerState {
  const labels = loadLegacyRouletteLabels();
  if (labels.length === 0) return state;
  const pick = (region: string) => labels.filter((x) => x.regionGroup === region).map((x) => x.label);
  return sanitizePlanner({
    ...state,
    roulette: {
      서울: [...state.roulette.서울, ...pick('서울')],
      경기: [...state.roulette.경기, ...pick('경기')],
    },
  });
}

export interface SaveRequest {
  draft: DiaryDraft;
  /** 고치기 시작할 때의 기록. 새로 쓰는 중이면 null */
  base: DiaryEntry | null;
  /** 그동안 상대가 고쳤을 수도 있는, 지금의 기록 */
  live: DiaryEntry | null;
  /** 사진을 손대지 않았으면 null */
  photoEdit: PhotoEdit | null;
  onUpload: (now: number, of: number) => void;
}

export function useCoupleData(user: User | null, authReady: boolean) {
  const uid = user?.uid ?? null;
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [planner, setPlanner] = useState<PlannerState>(emptyPlanner);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const plannerNow = useRef(planner);
  const entriesNow = useRef(entries);
  const cloudIds = useRef(new Set<string>());
  const deleting = useRef<string | null>(null);
  const diaryOnline = useRef(false);
  const plannerOnline = useRef(false);
  const plannerLoading = useRef(false);
  const queued = useRef<((state: PlannerState) => PlannerState)[]>([]);
  const photoCache = useRef(new Map<string, string | null>());

  const showEntries = useCallback((next: DiaryEntry[]) => {
    const sorted = [...next].sort(byNewest);
    entriesNow.current = sorted;
    setEntries(sorted);
  }, []);

  const showPlanner = useCallback((next: PlannerState) => {
    plannerNow.current = next;
    setPlanner(next);
  }, []);

  useEffect(() => {
    if (!authReady) return;
    let alive = true;
    let stopWatching = () => {};
    cloudIds.current = new Set();
    photoCache.current = new Map();
    diaryOnline.current = false;
    plannerOnline.current = false;
    plannerLoading.current = uid !== null;
    queued.current = [];
    setNotice(null);
    setLoading(true);

    /** 상대가 내 기록을 고치거나 내가 다른 기기에서 쓰면 바로 보여준다. 이 기기에만 있는 기록은 그대로 둔다. */
    function onCloudChange(cloud: DiaryEntry[], settled: boolean) {
      if (!settled) return;
      const ids = new Set(cloud.map((e) => e.id));
      const others = entriesNow.current.filter(
        (e) => !ids.has(e.id) && (!cloudIds.current.has(e.id) || e.id === deleting.current),
      );
      cloudIds.current = ids;
      showEntries([...cloud, ...others]);
    }

    async function loadDiary(account: User) {
      const local = loadLocalDiary();
      try {
        await withTimeout(ensureUserProfile(account));
        const cloud = await withTimeout(fetchCloudDiary(account.uid));
        if (!alive) return;
        diaryOnline.current = true;
        cloudIds.current = new Set(cloud.map((e) => e.id));

        // 로그인 전에 쓴 기록을 계정으로 옮긴다. 하나씩 올리고, 올라간 것만 이 기기 목록에서 뺀다.
        const moved: DiaryEntry[] = [];
        const left: DiaryEntry[] = [];
        for (const entry of local) {
          if (cloudIds.current.has(entry.id)) continue;
          const { clean } = validateDiary(entry);
          const safeId = /^[\w-]{1,128}$/.test(entry.id);
          try {
            if (!clean || !safeId) throw new Error('entry cannot be uploaded');
            await withTimeout(createCloudDiary(account.uid, entry.id, clean));
            cloudIds.current.add(entry.id);
            moved.push({ ...entry, ...clean, ownerId: account.uid });
            markUnsent(account.uid, photoIdsOf(entry), true);
          } catch {
            left.push(entry);
          }
        }
        if (local.length > 0) saveLocalDiary(left);
        if (!alive) return;
        showEntries([...cloud, ...moved, ...left]);
        void sendUnsentPhotos(account.uid, true, [...cloud, ...moved], left).catch(() => undefined);
        stopWatching = watchDiary(account.uid, onCloudChange, () => undefined);
        if (left.length > 0) setNotice(NOTICE.diaryOffline);
      } catch {
        if (!alive) return;
        showEntries(local);
        setNotice(NOTICE.diaryUnavailable);
      }
    }

    async function loadPlanner(account: User) {
      const guest = loadLocalPlanner(null);
      const onDevice = loadLocalPlanner(account.uid);
      const cached = mergePlanner(onDevice, guest);
      showPlanner(cached);
      let synced = false;
      try {
        const cloud = await withTimeout(fetchCloudPlanner(account.uid));
        let next = cloud ? mergePlanner(cloud, guest) : withLegacyRoulette(cached);
        if (cloud && hasUnsyncedPlanner(account.uid)) next = mergePlanner(cached, cloud);
        // 불러오는 동안 누른 찜이나 일정도 빠뜨리지 않는다.
        next = queued.current.reduce((state, change) => change(state), next);
        await withTimeout(saveCloudPlanner(account.uid, next));
        if (!alive) return;
        synced = true;
        plannerOnline.current = true;
        showPlanner(next);
      } catch {
        if (!alive) return;
        setNotice((prev) => prev ?? NOTICE.plannerOffline);
      }
      plannerLoading.current = false;
      saveLocalPlanner(account.uid, plannerNow.current, !synced);
      clearGuestPlanner();
    }

    async function load() {
      if (!user) {
        showEntries(loadLocalDiary());
        showPlanner(withLegacyRoulette(loadLocalPlanner(null)));
      } else {
        await loadDiary(user);
        if (alive) await loadPlanner(user);
      }
      if (alive) setLoading(false);
    }

    void load();
    return () => {
      alive = false;
      stopWatching();
    };
    // 이름이나 사진만 바뀐 같은 계정이면 다시 불러오지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, uid, showEntries, showPlanner]);

  const updatePlanner = useCallback(
    (change: (state: PlannerState) => PlannerState) => {
      const next = change(plannerNow.current);
      showPlanner(next);
      if (!uid) {
        saveLocalPlanner(null, next);
        return;
      }
      if (plannerLoading.current) {
        queued.current.push(change);
        return;
      }
      saveLocalPlanner(uid, next, !plannerOnline.current);
      if (plannerOnline.current) {
        saveCloudPlanner(uid, next).catch(() => {
          saveLocalPlanner(uid, plannerNow.current, true);
          setNotice(NOTICE.plannerOffline);
        });
      }
    },
    [uid, showPlanner],
  );

  const keepOnDevice = useCallback((entry: DiaryEntry) => {
    const local = loadLocalDiary().filter((e) => e.id !== entry.id);
    saveLocalDiary([entry, ...local]);
  }, []);

  /**
   * 새 기록은 클라우드에 못 올리면 이 기기에 남긴다. 이미 클라우드에 있던 기록을 고치다 실패하면 예외를 던진다.
   * 상대의 기록을 고치면 상대의 계정에 저장한다. 클라우드에 새로 올린 기록이면 그 id를 돌려준다.
   */
  const saveEntry = useCallback(
    async ({ draft, base, live, photoEdit, onUpload }: SaveRequest): Promise<string | null> => {
      let added: string | null = null;
      const id = base?.id ?? makeId('diary');
      const theirs = base !== null && !entriesNow.current.some((e) => e.id === id);
      const inCloud = theirs || (base ? cloudIds.current.has(id) : diaryOnline.current);
      const account = uid && inCloud ? (theirs ? base.ownerId : uid) : null;
      const photosNow = live ? photoIdsOf(live) : [];

      // 사진을 먼저 올려야 상대가 기록을 볼 때 사진이 빠져 있지 않다.
      const picked = photoEdit?.photos ?? [];
      const fresh = picked.flatMap((p): [string, string][] => (p.data ? [[p.id, p.data]] : []));
      const { late, lost } = await storePhotos(account, fresh, onUpload);
      const pickedIds = picked.map((p) => p.id).filter((x) => !lost.includes(x));
      const photoIds = photoEdit ? mergePhotoIds(photoEdit.from, pickedIds, photosNow) : base?.photoIds;
      const changes = base ? changedFields(base, { ...draft, photoIds }) : { ...draft, photoIds };
      const entry: DiaryEntry = {
        ...draft,
        ...live,
        ...changes,
        id,
        ownerId: base?.ownerId ?? uid ?? 'local-guest',
        createdAtMs: base?.createdAtMs ?? Date.now(),
        updatedAtMs: Date.now(),
      };

      if (account && base) {
        try {
          if (Object.keys(changes).length > 0) await withTimeout(updateCloudDiary(account, id, changes));
        } catch (error) {
          markUnsent(account, fresh.map(([x]) => x), true);
          const denied = (error as { code?: string }).code === 'permission-denied';
          throw new Error(
            denied
              ? '앱의 보안 규칙(firestore.rules)을 배포한 뒤 다시 눌러주세요.'
              : '클라우드에 저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.',
          );
        }
      } else if (account) {
        try {
          await withTimeout(createCloudDiary(account, id, entry));
          cloudIds.current.add(id);
          added = id;
        } catch {
          keepOnDevice(entry);
          setNotice(NOTICE.diaryOffline);
        }
      } else {
        keepOnDevice(entry);
      }

      for (const [x, data] of fresh) photoCache.current.set(x, data);
      if (photoEdit && base) {
        const before = [...new Set([...photoEdit.from, ...photosNow])];
        void removePhotos(account, before.filter((x) => !photoIds?.includes(x)));
      }
      if (theirs) for (const [x] of fresh) if (!late.includes(x)) void deleteLocalPhoto(x);
      if (lost.length > 0) setNotice(NOTICE.photoLost(lost.length));
      else if (late.length > 0 && (theirs || cloudIds.current.has(id))) setNotice(NOTICE.photoLate(late.length));

      // 상대의 기록은 지켜보고 있던 목록이 스스로 바뀐다.
      if (!theirs) showEntries([entry, ...entriesNow.current.filter((e) => e.id !== id)]);
      return added;
    },
    [uid, keepOnDevice, showEntries],
  );

  const deleteEntry = useCallback(
    async (id: string): Promise<void> => {
      const entry = entriesNow.current.find((e) => e.id === id);
      const account = uid && cloudIds.current.has(id) ? uid : null;
      if (account) {
        // 지우는 동안에는 목록에서 먼저 사라지지 않게 해서, 고치던 화면이 그대로 있게 한다.
        deleting.current = id;
        try {
          await withTimeout(deleteCloudDiary(account, id));
        } catch {
          throw new Error('지우지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.');
        } finally {
          deleting.current = null;
        }
        cloudIds.current.delete(id);
      } else {
        saveLocalDiary(loadLocalDiary().filter((e) => e.id !== id));
      }
      if (entry) await removePhotos(account, photoIdsOf(entry));
      showEntries(entriesNow.current.filter((e) => e.id !== id));
    },
    [uid, showEntries],
  );

  /** 상대의 기록에 있는 사진은 클라우드에서 읽는다. 이 기기에는 내가 넣었지만 아직 못 올린 사진만 있다. */
  const loadPhoto = useCallback(
    async (entry: Pick<DiaryEntry, 'id' | 'ownerId' | 'updatedAtMs'>, photoId: string): Promise<string | null> => {
      const { id, ownerId } = entry;
      const cache = photoCache.current;
      // 사진은 한번 올리면 바뀌지 않는다. 없던 사진은 기록이 바뀌면 다시 찾아본다.
      const missing = `${photoId}@${entry.updatedAtMs}`;
      const cached = cache.get(photoId) ?? cache.get(missing);
      if (cached !== undefined) return cached;
      const theirs = !entriesNow.current.some((e) => e.id === id);
      let data: string | null | undefined;
      if (theirs) data = (await loadCloudPhoto(ownerId, photoId)) || (await loadLocalPhoto(photoId));
      else {
        data = await loadLocalPhoto(photoId);
        if (!data && uid && cloudIds.current.has(id)) data = await loadCloudPhoto(uid, photoId);
      }
      if (data !== undefined) cache.set(data ? photoId : missing, data);
      return data ?? null;
    },
    [uid],
  );

  return {
    entries,
    planner,
    loading,
    notice,
    dismissNotice: () => setNotice(null),
    updatePlanner,
    saveEntry,
    deleteEntry,
    loadPhoto,
  };
}
