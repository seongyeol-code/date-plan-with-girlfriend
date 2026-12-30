import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { DiaryDraft, DiaryEntry, PickedPhoto, PlannerState } from '../types';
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
  touchCloudDiary,
  updateCloudDiary,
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
  loadCloudPhoto,
  loadLocalPhoto,
  markUnsent,
  removePhotos,
  saveCloudPhoto,
  storePhotos,
  unsentPhotos,
} from '../services/photoService';
import { emptyPlanner, mergePlanner, sanitizePlanner } from '../utils/planner';
import { withTimeout } from '../utils/async';
import { photoIdsOf, validateDiary } from '../utils/diary';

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

/** 지난번에 못 올린 사진을 마저 올리고, 이제 어떤 기록에도 없는 사진은 치운다. */
async function sendUnsentPhotos(uid: string, inCloud: DiaryEntry[], onDevice: DiaryEntry[]): Promise<void> {
  const has = (id: string) => (entry: DiaryEntry) => photoIdsOf(entry).includes(id);
  for (const id of unsentPhotos(uid)) {
    const entry = inCloud.find(has(id));
    if (!entry) {
      if (!onDevice.some(has(id))) await removePhotos(uid, [id]);
      continue;
    }
    const data = await loadLocalPhoto(id);
    if (data) {
      await withTimeout(saveCloudPhoto(uid, id, data));
      void touchCloudDiary(uid, entry.id);
    }
    markUnsent(uid, [id], false);
  }
}

function toEntry(id: string, ownerId: string, draft: DiaryDraft, createdAtMs = Date.now()): DiaryEntry {
  return { ...draft, id, ownerId, createdAtMs, updatedAtMs: Date.now() };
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
    cloudIds.current = new Set();
    photoCache.current = new Map();
    diaryOnline.current = false;
    plannerOnline.current = false;
    plannerLoading.current = uid !== null;
    queued.current = [];
    setNotice(null);
    setLoading(true);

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
        void sendUnsentPhotos(account.uid, [...cloud, ...moved], left).catch(() => undefined);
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
   * photos가 null이면 사진은 그대로 둔다. 클라우드에 새로 올린 기록이면 그 id를 돌려준다.
   */
  const saveEntry = useCallback(
    async (
      draft: DiaryDraft,
      editingId: string | null,
      photos: PickedPhoto[] | null,
      onUpload: (now: number, of: number) => void,
    ): Promise<string | null> => {
      let added: string | null = null;
      const id = editingId ?? makeId('diary');
      const before = entriesNow.current.find((e) => e.id === id);
      const account = uid && (before ? cloudIds.current.has(id) : diaryOnline.current) ? uid : null;

      // 사진을 먼저 올려야 상대가 기록을 볼 때 사진이 빠져 있지 않다.
      const fresh = (photos ?? []).flatMap((p): [string, string][] => (p.data ? [[p.id, p.data]] : []));
      const { late, lost } = await storePhotos(account, fresh, onUpload);
      const photoIds = photos ? photos.map((p) => p.id).filter((x) => !lost.includes(x)) : draft.photoIds;
      const entry = toEntry(id, uid ?? 'local-guest', { ...draft, photoIds }, before?.createdAtMs);

      if (account && before) {
        try {
          await withTimeout(updateCloudDiary(account, id, entry));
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
      if (photos && before) void removePhotos(account, photoIdsOf(before).filter((x) => !photoIds?.includes(x)));
      if (lost.length > 0) setNotice(NOTICE.photoLost(lost.length));
      else if (late.length > 0 && cloudIds.current.has(id)) setNotice(NOTICE.photoLate(late.length));

      showEntries([entry, ...entriesNow.current.filter((e) => e.id !== id)]);
      return added;
    },
    [uid, keepOnDevice, showEntries],
  );

  const deleteEntry = useCallback(
    async (id: string): Promise<void> => {
      const entry = entriesNow.current.find((e) => e.id === id);
      const account = uid && cloudIds.current.has(id) ? uid : null;
      if (account) {
        try {
          await withTimeout(deleteCloudDiary(account, id));
        } catch {
          throw new Error('지우지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.');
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

  /** 상대가 올린 사진은 클라우드에서만 읽고 이 기기에 남기지 않는다. */
  const loadPhoto = useCallback(
    async (entry: Pick<DiaryEntry, 'id' | 'ownerId' | 'updatedAtMs'>, photoId: string): Promise<string | null> => {
      const { id, ownerId } = entry;
      const cache = photoCache.current;
      // 사진은 한번 올리면 바뀌지 않는다. 없던 사진은 기록이 바뀌면 다시 찾아본다.
      const missing = `${photoId}@${entry.updatedAtMs}`;
      const cached = cache.get(photoId) ?? cache.get(missing);
      if (cached !== undefined) return cached;
      const theirs = !entriesNow.current.some((e) => e.id === id);
      let data: string | null | undefined = theirs ? null : await loadLocalPhoto(photoId);
      if (!data && theirs) data = await loadCloudPhoto(ownerId, photoId);
      else if (!data && uid && cloudIds.current.has(id)) data = await loadCloudPhoto(uid, photoId);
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
