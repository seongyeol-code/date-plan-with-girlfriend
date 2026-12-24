import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, logFirestoreError } from '../firebase';
import type { PlannerState } from '../types';
import { emptyPlanner, sanitizePlanner } from '../utils/planner';

const GUEST_KEY = 'duvin_planner_v1';

function keyFor(uid: string | null): string {
  return uid ? `${GUEST_KEY}:${uid}` : GUEST_KEY;
}

export function loadLocalPlanner(uid: string | null): PlannerState {
  try {
    const raw = window.localStorage.getItem(keyFor(uid));
    return raw ? sanitizePlanner(JSON.parse(raw)) : emptyPlanner();
  } catch {
    return emptyPlanner();
  }
}

/** unsynced: 계정에 올리지 못한 변경이 이 기기에 남아 있다는 표시 */
export function saveLocalPlanner(uid: string | null, state: PlannerState, unsynced = false): void {
  try {
    window.localStorage.setItem(keyFor(uid), JSON.stringify(state));
    if (uid && unsynced) window.localStorage.setItem(`${keyFor(uid)}:unsynced`, '1');
    else if (uid) window.localStorage.removeItem(`${keyFor(uid)}:unsynced`);
  } catch {
    // 저장 공간이 막힌 브라우저에서는 이번에 보는 동안만 유지된다.
  }
}

export function hasUnsyncedPlanner(uid: string): boolean {
  try {
    return window.localStorage.getItem(`${keyFor(uid)}:unsynced`) === '1';
  } catch {
    return false;
  }
}

export function clearGuestPlanner(): void {
  try {
    window.localStorage.removeItem(GUEST_KEY);
  } catch {
    // 지우지 못해도 다음 로그인 때 같은 내용이 다시 합쳐질 뿐이다.
  }
}

function plannerRef(uid: string) {
  return doc(db, 'users', uid, 'planner', 'main');
}

/** 계정에 저장된 내용. 아직 없으면 null, 읽지 못하면 예외를 던진다. */
export async function fetchCloudPlanner(uid: string): Promise<PlannerState | null> {
  try {
    const snap = await getDoc(plannerRef(uid));
    return snap.exists() ? sanitizePlanner(snap.data()) : null;
  } catch (error) {
    logFirestoreError(error, 'get', `users/${uid}/planner/main`);
    throw error;
  }
}

export async function saveCloudPlanner(uid: string, state: PlannerState): Promise<void> {
  try {
    await setDoc(plannerRef(uid), { ...sanitizePlanner(state), ownerId: uid, updatedAt: serverTimestamp() });
  } catch (error) {
    logFirestoreError(error, 'write', `users/${uid}/planner/main`);
    throw error;
  }
}
