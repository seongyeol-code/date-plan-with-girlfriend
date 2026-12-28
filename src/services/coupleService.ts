import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type DocumentSnapshot,
} from 'firebase/firestore';
import { db, logFirestoreError } from '../firebase';
import type { DatePlan } from '../types';
import { makeCoupleId, makeInviteCode } from '../utils/couple';
import { toPlan } from '../utils/planner';

const INVITE_HOURS = 24;

export interface Couple {
  id: string;
  members: string[];
  names: Record<string, string>;
  status: 'waiting' | 'active' | 'ended';
  inviteCode: string;
  firstMetDate: string;
  createdAtMs: number;
}

export interface Invite {
  code: string;
  coupleId: string;
  ownerId: string;
  ownerName: string;
  expiresAtMs: number;
}

const linkRef = (uid: string) => doc(db, 'users', uid, 'couple', 'main');
const coupleRef = (id: string) => doc(db, 'couples', id);
const inviteRef = (code: string) => doc(db, 'invites', code);
const planRef = (coupleId: string, planId: string) => doc(db, 'couples', coupleId, 'plans', planId);

const toMs = (value: unknown) => (value instanceof Timestamp ? value.toMillis() : 0);

/** 인터넷이 끊긴 채로 열면 "문서 없음"이 먼저 온다. 서버가 답한 것이 아니므로 믿지 않는다. */
const isGuess = (snap: DocumentSnapshot) => snap.metadata.hasPendingWrites || (snap.metadata.fromCache && !snap.exists());

/** 규칙이 아직 배포되지 않았으면 서버가 거부한다. 인터넷 문제와 구분해서 알려준다. */
const isDenied = (error: { code?: string }) => error.code === 'permission-denied';

/** 내가 이어진 연결의 id. 없으면 null. 아직 서버에 저장되지 않은 값은 알리지 않는다. */
export function watchLink(uid: string, onChange: (coupleId: string | null) => void, onError: (denied: boolean) => void) {
  return onSnapshot(
    linkRef(uid),
    { includeMetadataChanges: true },
    (snap) => {
      if (isGuess(snap)) return;
      const id: unknown = snap.data()?.coupleId;
      onChange(typeof id === 'string' ? id : null);
    },
    (error) => {
      logFirestoreError(error, 'get', 'users/{me}/couple/main');
      onError(isDenied(error));
    },
  );
}

export function watchCouple(id: string, onChange: (couple: Couple | null) => void, onError: (denied: boolean) => void) {
  return onSnapshot(
    coupleRef(id),
    { includeMetadataChanges: true },
    (snap) => {
      if (isGuess(snap)) return;
      const data = snap.data();
      if (!data) {
        onChange(null);
        return;
      }
      onChange({
        id,
        members: Array.isArray(data.members) ? data.members.map(String) : [],
        names: (data.names ?? {}) as Record<string, string>,
        status: data.status,
        inviteCode: String(data.inviteCode ?? ''),
        firstMetDate: String(data.firstMetDate ?? ''),
        createdAtMs: toMs(data.createdAt),
      });
    },
    (error) => {
      logFirestoreError(error, 'get', `couples/${id}`);
      onError(isDenied(error));
    },
  );
}

function readPlans(docs: { id: string; data: () => unknown }[]): DatePlan[] {
  // 상대 기기에서 온 값도 그대로 믿지 않고 모양을 확인한다.
  return docs.flatMap((d) => toPlan({ ...(d.data() as object), id: d.id }) ?? []);
}

/** sure가 false면 인터넷이 끊겨 서버의 답을 받지 못한 빈 목록이다. */
export function watchPlans(coupleId: string, onChange: (plans: DatePlan[], sure: boolean) => void, onError: () => void) {
  return onSnapshot(
    collection(db, 'couples', coupleId, 'plans'),
    { includeMetadataChanges: true },
    (snap) => onChange(readPlans(snap.docs), !snap.metadata.fromCache),
    (error) => {
      logFirestoreError(error, 'list', `couples/${coupleId}/plans`);
      onError();
    },
  );
}

export async function fetchPlans(coupleId: string): Promise<DatePlan[]> {
  return readPlans((await getDocs(collection(db, 'couples', coupleId, 'plans'))).docs);
}

/** 연결, 초대 코드, 내 쪽 표시를 한 번에 만든다. 하나라도 거부되면 아무것도 남지 않는다. */
export async function createInvite(uid: string, name: string, firstMetDate: string): Promise<void> {
  const id = makeCoupleId();
  const code = makeInviteCode();
  const now = serverTimestamp();
  const batch = writeBatch(db);
  batch.set(coupleRef(id), {
    members: [uid],
    names: { [uid]: name },
    status: 'waiting',
    inviteCode: code,
    firstMetDate,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(inviteRef(code), {
    ownerId: uid,
    ownerName: name,
    coupleId: id,
    createdAt: now,
    expiresAt: Timestamp.fromMillis(Date.now() + INVITE_HOURS * 3_600_000),
  });
  batch.set(linkRef(uid), { ownerId: uid, coupleId: id, updatedAt: now });
  await batch.commit();
}

export async function fetchInvite(code: string): Promise<Invite | null> {
  const snap = await getDoc(inviteRef(code));
  const data = snap.data();
  if (!data) return null;
  return {
    code,
    coupleId: String(data.coupleId),
    ownerId: String(data.ownerId),
    ownerName: String(data.ownerName),
    expiresAtMs: toMs(data.expiresAt),
  };
}

export async function acceptInvite(uid: string, name: string, invite: Invite): Promise<void> {
  const now = serverTimestamp();
  const batch = writeBatch(db);
  batch.update(coupleRef(invite.coupleId), {
    members: [invite.ownerId, uid],
    [`names.${uid}`]: name,
    status: 'active',
    updatedAt: now,
  });
  batch.set(linkRef(uid), { ownerId: uid, coupleId: invite.coupleId, updatedAt: now });
  await batch.commit();
}

export async function endCouple(id: string): Promise<void> {
  await updateDoc(coupleRef(id), { status: 'ended', updatedAt: serverTimestamp() });
}

export async function setSharedFirstMet(id: string, date: string): Promise<void> {
  await updateDoc(coupleRef(id), { firstMetDate: date, updatedAt: serverTimestamp() });
}

/** 상대에게 보이는 내 이름을 바꾼다. 예전 댓글과 기록에도 새 이름이 나온다. */
export async function renameMember(id: string, uid: string, name: string): Promise<void> {
  await updateDoc(coupleRef(id), { [`names.${uid}`]: name, updatedAt: serverTimestamp() });
}

export async function deleteLink(uid: string): Promise<void> {
  await deleteDoc(linkRef(uid));
}

/** 다 쓴 초대 코드를 지운다. 남아 있어도 더는 쓸 수 없는 코드라 실패해도 괜찮다. */
export async function clearInvite(code: string): Promise<void> {
  try {
    if ((await getDoc(inviteRef(code))).exists()) await deleteDoc(inviteRef(code));
  } catch (error) {
    logFirestoreError(error, 'delete', 'invites/{code}');
  }
}

export async function saveSharedPlan(coupleId: string, uid: string, plan: DatePlan): Promise<void> {
  const { id, ...data } = plan;
  await setDoc(planRef(coupleId, id), { ...data, createdBy: uid, updatedAt: serverTimestamp() });
}

export async function moveSharedPlan(coupleId: string, planId: string, date: string): Promise<void> {
  await updateDoc(planRef(coupleId, planId), { date, updatedAt: serverTimestamp() });
}

export async function deleteSharedPlan(coupleId: string, planId: string): Promise<void> {
  await deleteDoc(planRef(coupleId, planId));
}
