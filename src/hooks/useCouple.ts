import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { DatePlan, DiaryEntry, PlannerState } from '../types';
import {
  acceptInvite,
  clearInvite,
  createInvite,
  deleteLink,
  deleteSharedPlan,
  endCouple,
  fetchInvite,
  fetchPlans,
  moveSharedPlan,
  renameMember,
  saveSharedPlan,
  setSharedFirstMet,
  watchCouple,
  watchLink,
  watchPlans,
  type Couple,
  type Invite,
} from '../services/coupleService';
import { watchDiary } from '../services/diaryService';
import { sendUnsentPhotos } from '../services/photoService';
import { announce } from '../services/pushService';
import { withTimeout } from '../utils/async';
import { isInviteCode } from '../utils/couple';
import { addPlan as addToPlanner } from '../utils/planner';

/** none: 연결 없음, waiting: 초대를 보내고 기다리는 중, active: 이어짐, failed: 상태를 읽지 못함, denied: 보안 규칙이 아직 배포되지 않음 */
export type CoupleStatus = 'loading' | 'none' | 'waiting' | 'active' | 'failed' | 'denied';

const PLAN_NOTICE = '일정을 함께 저장하지 못해서 이 기기에만 두었어요. 다음에 열 때 다시 올릴게요.';
const NO_PLANS: DatePlan[] = [];
const NO_ENTRIES: DiaryEntry[] = [];

interface Options {
  user: User | null;
  authReady: boolean;
  /** 내 기록과 찜을 다 불러온 뒤에만 일정을 옮긴다. */
  ready: boolean;
  planner: PlannerState;
  updatePlanner: (change: (state: PlannerState) => PlannerState) => void;
}

export function useCouple({ user, authReady, ready, planner, updatePlanner }: Options) {
  const uid = user?.uid ?? null;
  const [status, setStatus] = useState<CoupleStatus>('loading');
  const [couple, setCouple] = useState<Couple | null>(null);
  const [sharedPlans, setSharedPlans] = useState<DatePlan[]>(NO_PLANS);
  const [partnerEntries, setPartnerEntries] = useState<DiaryEntry[]>(NO_ENTRIES);
  const [notice, setNotice] = useState<string | null>(null);

  const justJoined = useRef(false);
  const moveFailed = useRef(false);
  const moving = useRef(false);
  const updatePlannerRef = useRef(updatePlanner);
  updatePlannerRef.current = updatePlanner;

  const coupleId = couple?.id ?? null;
  const active = status === 'active' && couple !== null && uid !== null;
  const partnerId = (active && couple.members.find((m) => m !== uid)) || null;

  // 내 표시 문서 → 연결 문서 순서로 지켜본다. 상대가 들어오거나 끊으면 바로 바뀐다.
  useEffect(() => {
    if (!authReady) return;
    if (!uid) {
      setStatus('none');
      setCouple(null);
      return;
    }
    let stopCouple = () => {};
    let watching: string | null | undefined;
    const closed = new Set<string>();
    const reset = (next: CoupleStatus) => {
      setCouple(null);
      setStatus(next);
    };

    async function onEnded(ended: Couple) {
      if (closed.has(ended.id)) return;
      closed.add(ended.id);
      // 끊긴 뒤에는 함께 쓰던 일정과 처음 만난 날을 각자 가져간다. 못 읽었으면 표시를 남겨 두고 다음에 열 때 다시 한다.
      const plans = await withTimeout(fetchPlans(ended.id)).catch(() => null);
      if (!plans) return;
      if (ended.members.length === 2) {
        setNotice(`연결이 끊겼어요.${plans.length > 0 ? ' 함께 잡아 둔 일정은 그대로 가져왔어요.' : ''}`);
      }
      updatePlannerRef.current((s) => {
        const have = new Set(s.plans.map((p) => p.id));
        return plans.filter((p) => !have.has(p.id)).reduce(addToPlanner, s);
      });
      await withTimeout(deleteLink(uid as string)).catch(() => undefined);
    }

    setStatus('loading');
    const stopLink = watchLink(
      uid,
      (id) => {
        if (id === watching) return;
        stopCouple();
        stopCouple = () => {};
        watching = id;
        if (!id) {
          reset('none');
          return;
        }
        stopCouple = watchCouple(
          id,
          (next) => {
            if (!next || next.status === 'ended') {
              stopCouple();
              reset('none');
              if (next) {
                if (next.firstMetDate) {
                  updatePlannerRef.current((s) => (s.firstMetDate ? s : { ...s, firstMetDate: next.firstMetDate }));
                }
                void onEnded(next);
              }
              return;
            }
            setCouple(next);
            setStatus(next.status);
          },
          (denied) => reset(denied ? 'denied' : 'failed'),
        );
      },
      (denied) => reset(denied ? 'denied' : 'failed'),
    );
    return () => {
      stopLink();
      stopCouple();
      setCouple(null);
      setNotice(null);
    };
  }, [uid, authReady]);

  useEffect(() => {
    if (!active || !coupleId || !partnerId) return;
    moveFailed.current = false;
    const stopPlans = watchPlans(coupleId, setSharedPlans, () => setNotice('함께 쓰는 일정을 불러오지 못했어요.'));
    let sent = false;
    const stopDiary = watchDiary(
      partnerId,
      (entries, settled) => {
        setPartnerEntries(entries);
        // 상대의 기록에 넣으려다 못 올린 사진이 있으면 처음 한 번 마저 올린다.
        if (settled && !sent) {
          sent = true;
          void sendUnsentPhotos(partnerId, false, entries).catch(() => undefined);
        }
      },
      () => setNotice('상대가 남긴 기록을 불러오지 못했어요.'),
    );
    return () => {
      stopPlans();
      stopDiary();
      setSharedPlans(NO_PLANS);
      setPartnerEntries(NO_ENTRIES);
    };
  }, [active, coupleId, partnerId]);

  // 이어지기 전에 혼자 잡아 둔 일정을 함께 쓰는 곳으로 옮긴다. 옮겨진 것만 내 쪽에서 지운다.
  useEffect(() => {
    if (!active || !ready || !coupleId || !uid || planner.plans.length === 0) return;
    if (moving.current || moveFailed.current) return;
    moving.current = true;
    void (async () => {
      // 다시 이어진 경우처럼 이미 올라가 있는 일정은 또 올리지 않는다.
      const already = await withTimeout(fetchPlans(coupleId)).catch(() => NO_PLANS);
      for (const plan of planner.plans) {
        try {
          if (!already.some((p) => p.id === plan.id)) await withTimeout(saveSharedPlan(coupleId, uid, plan));
          updatePlannerRef.current((s) => ({ ...s, plans: s.plans.filter((p) => p.id !== plan.id) }));
        } catch {
          moveFailed.current = true;
          setNotice(PLAN_NOTICE);
          break;
        }
      }
      moving.current = false;
    })();
  }, [active, ready, coupleId, uid, planner.plans]);

  // 다 쓴 초대 코드는 만든 쪽에서 지운다.
  const usedCode = active && couple.members[0] === uid ? couple.inviteCode : null;
  useEffect(() => {
    if (usedCode) void clearInvite(usedCode);
  }, [usedCode]);

  // 초대받은 쪽에만 처음 만난 날이 적혀 있으면 함께 쓰는 값으로 올린다.
  useEffect(() => {
    if (!active || !ready || !coupleId || !justJoined.current) return;
    justJoined.current = false;
    if (!couple.firstMetDate && planner.firstMetDate) setSharedFirstMet(coupleId, planner.firstMetDate).catch(() => undefined);
  }, [active, ready, coupleId, couple, planner.firstMetDate]);

  const plans = useMemo(() => {
    if (!active) return planner.plans;
    const ids = new Set(sharedPlans.map((p) => p.id));
    return [...sharedPlans, ...planner.plans.filter((p) => !ids.has(p.id))].sort((a, b) => a.date.localeCompare(b.date));
  }, [active, sharedPlans, planner.plans]);

  const isShared = (id: string) => active && sharedPlans.some((p) => p.id === id);

  function addPlan(plan: DatePlan): void {
    if (!active || !coupleId || !uid) {
      updatePlanner((s) => addToPlanner(s, plan));
      return;
    }
    withTimeout(saveSharedPlan(coupleId, uid, plan)).then(
      () => announce(coupleId, 'plans', plan.id),
      () => {
        moveFailed.current = true;
        updatePlanner((s) => addToPlanner(s, plan));
        setNotice(PLAN_NOTICE);
      },
    );
  }

  function movePlan(id: string, date: string): void {
    if (isShared(id) && coupleId) {
      withTimeout(moveSharedPlan(coupleId, id, date)).catch(() => setNotice('날짜를 바꾸지 못했어요. 다시 해주세요.'));
      return;
    }
    updatePlanner((s) => ({
      ...s,
      plans: s.plans.map((p) => (p.id === id ? { ...p, date } : p)).sort((a, b) => a.date.localeCompare(b.date)),
    }));
  }

  function removePlan(id: string): void {
    if (isShared(id) && coupleId) {
      withTimeout(deleteSharedPlan(coupleId, id)).catch(() => setNotice('일정을 지우지 못했어요. 다시 해주세요.'));
      return;
    }
    updatePlanner((s) => ({ ...s, plans: s.plans.filter((p) => p.id !== id) }));
  }

  function setFirstMet(date: string): void {
    updatePlanner((s) => ({ ...s, firstMetDate: date }));
    if (active && coupleId) {
      withTimeout(setSharedFirstMet(coupleId, date)).catch(() => setNotice('처음 만난 날을 함께 저장하지 못했어요.'));
    }
  }

  const invite = useCallback(
    async (name: string) => {
      if (!uid) return;
      await withTimeout(createInvite(uid, name, planner.firstMetDate)).catch(() => {
        throw new Error('초대 코드를 만들지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.');
      });
    },
    [uid, planner.firstMetDate],
  );

  const findInvite = useCallback(
    async (code: string): Promise<Invite> => {
      if (!isInviteCode(code)) throw new Error('코드는 여덟 글자예요. 다시 확인해주세요.');
      const found = await withTimeout(fetchInvite(code)).catch(() => {
        throw new Error('코드를 확인하지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.');
      });
      if (!found) throw new Error('없는 코드예요. 받은 코드와 같은지 확인해주세요.');
      if (found.ownerId === uid) throw new Error('내가 만든 코드예요. 상대가 자기 휴대폰에서 넣어야 해요.');
      if (found.expiresAtMs <= Date.now()) throw new Error('하루가 지난 코드예요. 새 코드를 받아주세요.');
      return found;
    },
    [uid],
  );

  const accept = useCallback(
    async (name: string, found: Invite) => {
      if (!uid) return;
      justJoined.current = true;
      await withTimeout(acceptInvite(uid, name, found)).catch(() => {
        justJoined.current = false;
        throw new Error('연결하지 못했어요. 이미 쓴 코드이거나 시간이 지났을 수 있어요. 새 코드를 받아주세요.');
      });
    },
    [uid],
  );

  const rename = useCallback(
    async (name: string) => {
      if (!uid || !couple || couple.status !== 'active') return;
      await withTimeout(renameMember(couple.id, uid, name)).catch((error: { code?: string }) => {
        throw new Error(
          error.code === 'permission-denied'
            ? '아직 이름을 바꿀 수 없어요. 앱의 보안 규칙(firestore.rules)을 배포하면 바로 바꿀 수 있어요.'
            : '이름을 바꾸지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.',
        );
      });
    },
    [uid, couple],
  );

  /** 기다리는 초대를 취소하거나, 이어진 연결을 끊는다. */
  const leave = useCallback(async () => {
    if (!couple) return;
    await withTimeout(endCouple(couple.id)).catch(() => {
      throw new Error('끊지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.');
    });
    if (couple.status === 'waiting') void clearInvite(couple.inviteCode);
  }, [couple]);

  return {
    status,
    couple,
    partnerId,
    myName: (active && couple.names[uid]) || '',
    partnerName: (partnerId && couple?.names[partnerId]) || '',
    partnerEntries,
    plans,
    firstMetDate: active ? couple.firstMetDate : planner.firstMetDate,
    notice,
    dismissNotice: () => setNotice(null),
    addPlan,
    movePlan,
    removePlan,
    setFirstMet,
    invite,
    findInvite,
    accept,
    rename,
    leave,
  };
}
