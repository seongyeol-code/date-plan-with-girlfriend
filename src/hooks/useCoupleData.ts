import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { DiaryDraft, DiaryEntry, PlannerState } from '../types';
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
  deleteCloudPhoto,
  deleteLocalPhoto,
  loadCloudPhoto,
  loadLocalPhoto,
  saveCloudPhoto,
  saveLocalPhoto,
} from '../services/photoService';
import { emptyPlanner, mergePlanner, sanitizePlanner } from '../utils/planner';
import { withTimeout } from '../utils/async';
import { validateDiary } from '../utils/diary';

const NOTICE = {
  diaryOffline: '클라우드에 올리지 못한 기록은 이 기기에 두었어요. 다음에 열 때 다시 올릴게요.',
  diaryUnavailable: '계정에 있는 기록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해주세요.',
  plannerOffline: '찜과 일정은 아직 이 기기에만 저장돼요.',
  photoOffline: '사진은 이 기기에만 저장했어요.',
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

/** 사진이 바뀌면 기록의 수정 시각도 새로 적어서, 보고 있던 상대 화면이 사진을 다시 읽게 한다. */
async function uploadPhoto(uid: string, id: string, data: string): Promise<void> {
  await withTimeout(saveCloudPhoto(uid, id, data));
  void touchCloudDiary(uid, id);
}

function toEntry(id: string, ownerId: string, draft: DiaryDraft, createdAtMs = Date.now()): DiaryEntry {
  return { ...draft, id, ownerId, createdAtMs, updatedAtMs: Date.now() };
}

export type PhotoChange = { type: 'keep' } | { type: 'remove' } | { type: 'set'; data: string };

export function useCoupleData(user: User | null, authReady: boolean) {
  const uid = user?.uid ?? null;
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [planner, setPlanner] = useState<PlannerState>(emptyPlanner);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [photoVersion, setPhotoVersion] = useState(0);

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
            const photo = await loadLocalPhoto(entry.id);
            if (photo) await uploadPhoto(account.uid, entry.id, photo).catch(() => undefined);
          } catch {
            left.push(entry);
          }
        }
        if (local.length > 0) saveLocalDiary(left);
        if (!alive) return;
        showEntries([...cloud, ...moved, ...left]);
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
   * 클라우드에 새로 올린 기록이면 그 id를 돌려준다.
   */
  const saveEntry = useCallback(
    async (draft: DiaryDraft, editingId: string | null, photo: PhotoChange): Promise<string | null> => {
      let added: string | null = null;
      const id = editingId ?? makeId('diary');
      const before = entriesNow.current.find((e) => e.id === id);
      const entry = toEntry(id, uid ?? 'local-guest', draft, before?.createdAtMs);

      if (before && cloudIds.current.has(id) && uid) {
        try {
          await withTimeout(updateCloudDiary(uid, id, draft));
        } catch {
          throw new Error('클라우드에 저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.');
        }
      } else if (!before && uid && diaryOnline.current) {
        try {
          await withTimeout(createCloudDiary(uid, id, draft));
          cloudIds.current.add(id);
          added = id;
        } catch {
          keepOnDevice(entry);
          setNotice(NOTICE.diaryOffline);
        }
      } else {
        keepOnDevice(entry);
      }

      if (photo.type === 'set') {
        photoCache.current.set(id, photo.data);
        const onDevice = await saveLocalPhoto(id, photo.data).then(() => true, () => false);
        let inCloud = false;
        if (uid && cloudIds.current.has(id)) {
          inCloud = await uploadPhoto(uid, id, photo.data).then(() => true, () => false);
          if (onDevice && !inCloud) setNotice(NOTICE.photoOffline);
        }
        if (!onDevice && !inCloud) setNotice('기록은 남겼지만 사진은 저장하지 못했어요.');
      } else if (photo.type === 'remove') {
        photoCache.current.set(id, null);
        await deleteLocalPhoto(id);
        if (uid && cloudIds.current.has(id)) {
          await deleteCloudPhoto(uid, id);
          void touchCloudDiary(uid, id);
        }
      }

      setPhotoVersion((n) => n + 1);
      showEntries([entry, ...entriesNow.current.filter((e) => e.id !== id)]);
      return added;
    },
    [uid, keepOnDevice, showEntries],
  );

  const deleteEntry = useCallback(
    async (id: string): Promise<void> => {
      if (uid && cloudIds.current.has(id)) {
        try {
          await withTimeout(deleteCloudDiary(uid, id));
        } catch {
          throw new Error('지우지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.');
        }
        cloudIds.current.delete(id);
        void deleteCloudPhoto(uid, id);
      } else {
        saveLocalDiary(loadLocalDiary().filter((e) => e.id !== id));
      }
      photoCache.current.delete(id);
      await deleteLocalPhoto(id);
      showEntries(entriesNow.current.filter((e) => e.id !== id));
    },
    [uid, showEntries],
  );

  /** 상대가 올린 사진은 클라우드에서만 읽고 이 기기에 남기지 않는다. */
  const loadPhoto = useCallback(
    async (entry: Pick<DiaryEntry, 'id' | 'ownerId' | 'updatedAtMs'>): Promise<string | null> => {
      const { id, ownerId } = entry;
      const theirs = !entriesNow.current.some((e) => e.id === id);
      const cache = photoCache.current;
      const key = theirs ? `${id}@${entry.updatedAtMs}` : id;
      const cached = cache.get(key);
      if (cached !== undefined) return cached;
      let data = theirs ? await loadCloudPhoto(ownerId, id) : await loadLocalPhoto(id);
      if (!data && !theirs && uid && cloudIds.current.has(id)) data = await loadCloudPhoto(uid, id);
      cache.set(key, data);
      return data;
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
    photoVersion,
  };
}
