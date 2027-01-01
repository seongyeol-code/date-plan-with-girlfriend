import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FirestoreSimulator, PermissionDenied, SERVER_TIME, timestamp, type Auth, type Doc, type Write } from './rules-test/simulator';

const rules = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');
const user = (uid: string, email_verified = true): Auth => ({ uid, token: { email_verified } });
const [me, partner, stranger] = [user('me'), user('partner'), user('stranger')];
const HOUR = 3_600_000;
const CODE = 'ABCD2345';

let db: FirestoreSimulator;
const allow = (run: () => unknown) => assert.doesNotThrow(run);
const deny = (run: () => unknown) => assert.throws(run, PermissionDenied);
const set = (auth: Auth | null, path: string, data: Doc) => db.commit(auth, [{ type: 'set', path, data }]);
const update = (auth: Auth | null, path: string, data: Doc) => db.commit(auth, [{ type: 'update', path, data }]);
const remove = (auth: Auth | null, path: string) => db.commit(auth, [{ type: 'delete', path }]);

const profile = (uid: string): Doc => ({ ownerId: uid, displayName: uid, createdAt: SERVER_TIME, updatedAt: SERVER_TIME });
const diary = (uid: string, more: Doc = {}): Doc => ({
  ownerId: uid, title: '서촌 데이트', visitedDate: '2026-12-24', regionGroup: '서울', areaName: '서촌', weather: 'cold',
  setting: 'indoor', places: ['대림미술관'], rating: 5, memo: '', photoKey: 'seochon', createdAt: SERVER_TIME, updatedAt: SERVER_TIME, ...more,
});
const photo = (uid: string, image = 'data:image/jpeg;base64,AA'): Doc => ({ ownerId: uid, image, updatedAt: SERVER_TIME });
const planner = (uid: string, more: Doc = {}): Doc => ({
  ownerId: uid, savedCourseIds: ['a'], plans: [], firstMetDate: '', taste: '', roulette: { 서울: [], 경기: [] }, updatedAt: SERVER_TIME, ...more,
});
const plan = (uid: string, more: Doc = {}): Doc => ({
  courseId: 'c', date: '2026-12-25', title: '서촌', regionGroup: '서울', areaName: '서촌', setting: 'indoor', photoKey: 'seochon',
  duration: '', tip: '', stops: [], createdBy: uid, updatedAt: SERVER_TIME, ...more,
});
const link = (uid: string, coupleId = 'c1'): Doc => ({ ownerId: uid, coupleId, updatedAt: SERVER_TIME });

const invitation = (uid: string, more: { couple?: Doc; invite?: Doc; code?: string; id?: string } = {}): Write[] => {
  const code = more.code ?? CODE;
  const id = more.id ?? 'c1';
  return [
    { type: 'set', path: `couples/${id}`, data: { members: [uid], names: { [uid]: '성열' }, status: 'waiting', inviteCode: code, firstMetDate: '', createdAt: SERVER_TIME, updatedAt: SERVER_TIME, ...more.couple } },
    { type: 'set', path: `invites/${code}`, data: { ownerId: uid, ownerName: '성열', coupleId: id, createdAt: SERVER_TIME, expiresAt: timestamp(db.now + 24 * HOUR), ...more.invite } },
    { type: 'set', path: `users/${uid}/couple/main`, data: link(uid, id) },
  ];
};
const joining = (uid: string, more: Doc = {}): Write[] => [
  { type: 'update', path: 'couples/c1', data: { members: ['me', uid], [`names.${uid}`]: '두빈', status: 'active', updatedAt: SERVER_TIME, ...more } },
  { type: 'set', path: `users/${uid}/couple/main`, data: link(uid) },
];
function connect() {
  db.commit(me, invitation('me'));
  db.commit(partner, joining('partner'));
}

beforeEach(() => {
  db = new FirestoreSimulator(rules);
  for (const u of [me, partner, stranger]) {
    set(u, `users/${u.uid}`, profile(u.uid));
    set(u, `users/${u.uid}/diaryEntries/d1`, diary(u.uid));
    set(u, `users/${u.uid}/diaryPhotos/d1`, photo(u.uid));
    set(u, `users/${u.uid}/planner/main`, planner(u.uid));
  }
});

test('내 기록: 나만 읽고 쓰며, 형식이 틀리면 거부한다', () => {
  allow(() => db.get(me, 'users/me/diaryEntries/d1'));
  allow(() => db.list(me, 'users/me/diaryEntries', { ownerId: 'me' }));
  deny(() => db.list(me, 'users/me/diaryEntries')); // 조건 없는 전체 조회
  for (const other of [null, stranger]) {
    deny(() => db.get(other, 'users/me/diaryEntries/d1'));
    deny(() => db.list(other, 'users/me/diaryEntries', { ownerId: 'me' }));
    deny(() => db.get(other, 'users/me'));
    deny(() => db.get(other, 'users/me/diaryPhotos/d1'));
    deny(() => db.get(other, 'users/me/planner/main'));
    deny(() => remove(other, 'users/me/diaryEntries/d1'));
    deny(() => set(other, 'users/me/diaryEntries/x', diary('me')));
  }
  const bad: Doc[] = [
    { ownerId: 'stranger' }, { isAdmin: true }, { createdAt: timestamp(0) }, { rating: 99 }, { rating: 4.5 }, { memo: 'a'.repeat(1001) },
    { places: Array(9).fill('a') }, { places: [] }, { places: [1] },
    { photoIds: Array(6).fill('a') }, { photoIds: ['a', 1] }, { photoIds: ['a', 'b', 'c', 'd', '../x'] }, { photoIds: [''] }, { photoIds: 'a' }, { photoIds: null }, { regionGroup: '부산' }, { visitedDate: '2026/12/17' }, { title: '' },
  ];
  for (const more of bad) deny(() => set(me, 'users/me/diaryEntries/x', diary('me', more)));
  deny(() => set(me, 'users/me/diaryEntries/evil!id', diary('me')));
  deny(() => set(user('me', false), 'users/me/diaryEntries/x', diary('me')));
  deny(() => set(user('new'), 'users/new/diaryEntries/x', diary('new'))); // 프로필 문서가 먼저 있어야 한다
  allow(() => update(me, 'users/me/diaryEntries/d1', { memo: '좋았다', updatedAt: SERVER_TIME }));
  deny(() => update(me, 'users/me/diaryEntries/d1', { createdAt: SERVER_TIME, updatedAt: SERVER_TIME, ownerId: 'partner' }));
  for (const more of [{ rating: 99 }, { title: '' }, { extra: 1 }, { updatedAt: timestamp(0) }] as Doc[]) {
    deny(() => update(me, 'users/me/diaryEntries/d1', { updatedAt: SERVER_TIME, ...more }));
  }
  deny(() => set(me, 'users/me/diaryEntries/x', diary('me', { updatedAt: timestamp(0) })));
  allow(() => remove(me, 'users/me/diaryEntries/d1'));
});

test('사진 여러 장: 5장까지 순서대로 적고, 이어진 상대만 볼 수 있다', () => {
  const five = ['d1', 'photo_1', 'photo_2', 'photo_3', 'photo-4'];
  for (const photoIds of [[], ['photo_1'], five]) allow(() => set(me, 'users/me/diaryEntries/x', diary('me', { photoIds })));
  allow(() => update(me, 'users/me/diaryEntries/d1', { photoIds: five, updatedAt: SERVER_TIME }));
  allow(() => update(me, 'users/me/diaryEntries/d1', { photoIds: five.toReversed(), updatedAt: SERVER_TIME }));
  deny(() => update(me, 'users/me/diaryEntries/d1', { photoIds: [...five, 'photo_5'], updatedAt: SERVER_TIME }));
  allow(() => set(me, 'users/me/diaryPhotos/photo_1', photo('me')));
  for (const other of [null, partner, stranger]) {
    deny(() => db.get(other, 'users/me/diaryPhotos/photo_1'));
    deny(() => update(other, 'users/me/diaryEntries/d1', { photoIds: [], updatedAt: SERVER_TIME }));
  }
  connect();
  allow(() => db.get(partner, 'users/me/diaryPhotos/photo_1'));
  deny(() => db.get(stranger, 'users/me/diaryPhotos/photo_1'));
});

test('찜과 사진: 크기 제한이 앱과 같다', () => {
  allow(() => set(me, 'users/me/diaryPhotos/d2', photo('me', 'a'.repeat(900_000))));
  deny(() => set(me, 'users/me/diaryPhotos/d2', photo('me', 'a'.repeat(900_001))));
  allow(() => set(me, 'users/me/planner/main', planner('me', { firstMetDate: '2026-01-01' })));
  deny(() => set(me, 'users/me/planner/other', planner('me')));
  deny(() => set(me, 'users/me/planner/main', planner('me', { firstMetDate: '작년' })));
  deny(() => set(me, 'users/me/planner/main', planner('me', { taste: 'a'.repeat(201) })));
  deny(() => set(me, 'users/me/planner/main', planner('me', { savedCourseIds: Array(61).fill('a') })));
  deny(() => set(me, 'users/me/planner/main', planner('me', { updatedAt: timestamp(0) })));
  deny(() => set(me, 'users/me/diaryPhotos/d2', { ...photo('me'), updatedAt: timestamp(0) }));
  deny(() => set(user('new'), 'users/new/planner/main', planner('new')));
  deny(() => set(user('new'), 'users/new/diaryPhotos/d1', photo('new')));
  allow(() => remove(me, 'users/me/diaryPhotos/d1'));
});

test('초대: 만든 사람만 코드를 만들고, 거짓 연결은 만들 수 없다', () => {
  allow(() => db.commit(me, invitation('me')));
  allow(() => db.get(partner, `invites/${CODE}`));
  deny(() => db.get(null, `invites/${CODE}`));
  deny(() => db.list(partner, 'invites', { ownerId: 'me' }));
  deny(() => db.list(partner, 'couples'));
  deny(() => db.get(partner, 'couples/c1')); // 들어오기 전에는 내용을 볼 수 없다
  deny(() => remove(partner, `invites/${CODE}`));
  deny(() => update(me, `invites/${CODE}`, { expiresAt: timestamp(db.now + 99 * HOUR) }));

  const other = { code: 'WXYZ6789', id: 'c2' };
  deny(() => db.commit(me, invitation('me', { ...other, couple: { members: ['me', 'stranger'] } })));
  deny(() => db.commit(me, invitation('me', { ...other, couple: { members: ['stranger'], names: { stranger: 'x' } } })));
  deny(() => db.commit(me, invitation('me', { ...other, couple: { status: 'active' } })));
  deny(() => db.commit(me, invitation('me', { ...other, invite: { expiresAt: timestamp(db.now + 26 * HOUR) } })));
  deny(() => db.commit(me, invitation('me', { ...other, invite: { coupleId: 'c1' } })));
  deny(() => db.commit(me, invitation('me', { ...other, code: 'short' })));
  const badCouples: Doc[] = [
    { extra: 1 }, { status: 'ended' }, { status: 'x' }, { firstMetDate: '작년' }, { createdAt: timestamp(0) }, { updatedAt: timestamp(0) },
    { names: { me: '' } }, { names: { me: 'a'.repeat(21) } }, { names: { me: '성열', partner: '두빈' } }, { names: {} }, { inviteCode: 'ABCD2345' },
  ];
  for (const couple of badCouples) deny(() => db.commit(me, invitation('me', { ...other, couple })));
  const badInvites: Doc[] = [
    { extra: 1 }, { ownerName: '' }, { ownerName: 'a'.repeat(21) }, { createdAt: timestamp(0) }, { expiresAt: timestamp(db.now - 1) }, { expiresAt: '내일' },
  ];
  for (const invite of badInvites) deny(() => db.commit(me, invitation('me', { ...other, invite })));
  deny(() => db.commit(me, invitation('me', { ...other, id: 'bad id!' })));
  deny(() => db.commit(me, invitation('me', other).slice(0, 1))); // 초대 없이 연결만
  deny(() => db.commit(me, invitation('me', other).slice(1))); // 연결 없이 초대만
  deny(() => set(me, 'invites/WXYZ6789', { ownerId: 'me', ownerName: '성열', coupleId: 'c1', createdAt: SERVER_TIME, expiresAt: timestamp(db.now + HOUR) })); // 한 연결에 두 번째 코드
  deny(() => db.commit(user('me', false), invitation('me', other)));
  deny(() => db.commit(user('new'), invitation('new', other))); // 프로필 문서가 먼저 있어야 한다
  allow(() => db.commit(stranger, invitation('stranger', other)));
  deny(() => set(stranger, 'users/me/couple/main', link('me', 'c2'))); // 남의 연결을 자기 쪽으로 돌리기
  for (const more of [{ ownerId: 'stranger' }, { extra: 1 }, { updatedAt: timestamp(0) }, { coupleId: '' }] as Doc[]) {
    deny(() => set(me, 'users/me/couple/main', { ...link('me'), ...more }));
  }
  deny(() => set(me, 'users/me/couple/second', link('me')));
  deny(() => remove(stranger, 'users/me/couple/main'));
  other.code = 'QRST6789';
  deny(() => db.commit(stranger, invitation('stranger', { ...other, id: 'c3', invite: { ownerId: 'me' } })));
  deny(() => set(stranger, 'invites/WXYZ6789', { ownerId: 'stranger', ownerName: 'x', coupleId: 'c1', createdAt: SERVER_TIME, expiresAt: timestamp(db.now + HOUR) }));
});

test('들어오기: 유효한 초대에 자기 자신만, 한 명만 들어온다', () => {
  db.commit(me, invitation('me'));
  deny(() => db.commit(me, joining('me')));
  deny(() => db.commit(stranger, joining('partner')));
  deny(() => db.commit(partner, joining('partner', { members: ['partner'] })));
  deny(() => db.commit(partner, joining('partner', { members: ['me', 'partner', 'stranger'] })));
  deny(() => db.commit(partner, joining('partner', { 'names.me': '바꿔치기' })));
  deny(() => db.commit(partner, joining('partner', { firstMetDate: '2020-01-01' })));
  deny(() => db.commit(partner, joining('partner', { status: 'waiting' })));
  deny(() => db.commit(partner, joining('partner', { status: 'ended' })));
  deny(() => db.commit(partner, joining('partner', { members: ['partner', 'me'] })));
  deny(() => db.commit(partner, joining('partner', { 'names.partner': '' })));
  deny(() => db.commit(partner, joining('partner', { updatedAt: timestamp(0) })));
  deny(() => db.commit(user('partner', false), joining('partner')));
  deny(() => update(partner, 'couples/c1', { status: 'ended', updatedAt: SERVER_TIME }));
  deny(() => set(partner, 'users/partner/couple/main', link('partner'))); // 들어오지 않고 가리키기만 하기

  const saved = db.now;
  db.now = saved + 25 * HOUR;
  deny(() => db.commit(partner, joining('partner')));
  db.now = saved + 23 * HOUR;
  allow(() => db.commit(partner, joining('partner')));
  deny(() => db.commit(stranger, joining('stranger')));
});

test('이어지면 서로의 다이어리와 사진을 볼 수 있다. 찜과 취향은 보이지 않는다', () => {
  deny(() => db.get(me, 'users/partner/diaryEntries/d1'));
  connect();
  for (const [a, b] of [[me, 'partner'], [partner, 'me']] as const) {
    allow(() => db.get(a, `users/${b}/diaryEntries/d1`));
    allow(() => db.list(a, `users/${b}/diaryEntries`, { ownerId: b }));
    allow(() => db.get(a, `users/${b}/diaryPhotos/d1`));
    deny(() => db.list(a, `users/${b}/diaryEntries`));
    deny(() => db.get(a, `users/${b}/planner/main`));
    deny(() => db.get(a, `users/${b}`));
    deny(() => db.get(a, `users/${b}/couple/main`));
  }
  for (const who of ['me', 'partner']) {
    deny(() => db.get(stranger, `users/${who}/diaryEntries/d1`));
    deny(() => db.list(stranger, `users/${who}/diaryEntries`, { ownerId: who }));
    deny(() => db.get(stranger, `users/${who}/diaryPhotos/d1`));
  }
  deny(() => db.get(stranger, 'couples/c1'));
});

test('이어진 상대는 기록을 고칠 수 있지만, 대신 쓰거나 지울 수는 없다', () => {
  const memo = { memo: '같이 고친 글', updatedAt: SERVER_TIME };
  deny(() => update(partner, 'users/me/diaryEntries/d1', memo)); // 이어지기 전
  connect();
  for (const [a, b] of [[me, 'partner'], [partner, 'me']] as const) {
    const entry = `users/${b}/diaryEntries/d1`;
    allow(() => update(a, entry, memo));
    allow(() => update(a, entry, { title: '새 제목', rating: 3, places: ['서촌'], visitedDate: '2026-12-25', updatedAt: SERVER_TIME }));
    allow(() => set(a, `users/${b}/diaryPhotos/photo_9`, photo(b)));
    allow(() => update(a, entry, { photoIds: ['photo_9', 'd1'], updatedAt: SERVER_TIME }));
    allow(() => set(a, `users/${b}/diaryPhotos/photo_9`, photo(b))); // 끊겼다가 다시 올릴 때
    allow(() => remove(a, `users/${b}/diaryPhotos/photo_9`));

    deny(() => set(a, `users/${b}/diaryEntries/new`, diary(b)));
    deny(() => remove(a, entry));
    const bad: Doc[] = [{ ownerId: a.uid }, { createdAt: timestamp(0) }, { updatedAt: timestamp(0) }, { rating: 99 }, { title: '' }, { extra: 1 }, { photoIds: Array(6).fill('a') }];
    for (const more of bad) deny(() => update(a, entry, { updatedAt: SERVER_TIME, ...more }));
    deny(() => set(a, `users/${b}/diaryPhotos/photo_9`, photo(a.uid)));
    deny(() => set(a, `users/${b}/diaryPhotos/photo_9`, photo(b, 'a'.repeat(900_001))));
    deny(() => update(user(a.uid, false), entry, memo));
    deny(() => update(stranger, entry, memo));
    deny(() => set(stranger, `users/${b}/diaryPhotos/photo_9`, photo(b)));
    deny(() => remove(stranger, `users/${b}/diaryPhotos/d1`));
  }
  allow(() => update(me, 'couples/c1', { status: 'ended', updatedAt: SERVER_TIME }));
  deny(() => update(partner, 'users/me/diaryEntries/d1', memo));
  deny(() => set(partner, 'users/me/diaryPhotos/photo_9', photo('me')));
  deny(() => remove(partner, 'users/me/diaryPhotos/d1'));
});

test('함께 쓰는 일정: 두 사람 모두 고치고 지우며, 남은 못 본다', () => {
  db.commit(me, invitation('me'));
  deny(() => set(me, 'couples/c1/plans/p0', plan('me'))); // 아직 혼자일 때
  db.commit(partner, joining('partner'));
  allow(() => set(me, 'couples/c1/plans/p1', plan('me')));
  allow(() => db.list(partner, 'couples/c1/plans'));
  allow(() => update(partner, 'couples/c1/plans/p1', { date: '2026-12-26', updatedAt: SERVER_TIME }));
  deny(() => update(partner, 'couples/c1/plans/p1', { createdBy: 'partner', updatedAt: SERVER_TIME }));
  deny(() => set(partner, 'couples/c1/plans/p2', plan('me')));
  deny(() => set(partner, 'couples/c1/plans/p2', plan('partner', { date: '내일' })));
  const badPlans: Doc[] = [
    { extra: 1 }, { title: '' }, { title: 'a'.repeat(81) }, { courseId: 'a'.repeat(81) }, { regionGroup: '부산' }, { areaName: 'a'.repeat(41) },
    { setting: 'x' }, { photoKey: 'x' }, { duration: 'a'.repeat(41) }, { tip: 'a'.repeat(401) }, { stops: Array(7).fill({}) }, { stops: 'x' }, { updatedAt: timestamp(0) },
  ];
  for (const more of badPlans) {
    deny(() => set(partner, 'couples/c1/plans/p2', plan('partner', more)));
    deny(() => update(partner, 'couples/c1/plans/p1', { updatedAt: SERVER_TIME, ...more }));
  }
  deny(() => set(partner, 'couples/c1/plans/bad!id', plan('partner')));
  for (const run of [
    () => db.list(stranger, 'couples/c1/plans'),
    () => db.get(stranger, 'couples/c1/plans/p1'),
    () => set(stranger, 'couples/c1/plans/p3', plan('stranger')),
    () => remove(stranger, 'couples/c1/plans/p1'),
  ]) deny(run);
  allow(() => remove(partner, 'couples/c1/plans/p1'));

  allow(() => update(partner, 'couples/c1', { firstMetDate: '2026-01-01', updatedAt: SERVER_TIME }));
  deny(() => update(partner, 'couples/c1', { firstMetDate: '언젠가', updatedAt: SERVER_TIME }));
  deny(() => update(partner, 'couples/c1', { members: ['partner'], updatedAt: SERVER_TIME }));
  deny(() => update(partner, 'couples/c1', { 'names.me': '바꿔치기', updatedAt: SERVER_TIME }));
  deny(() => update(partner, 'couples/c1', { status: 'waiting', updatedAt: SERVER_TIME }));
  deny(() => update(partner, 'couples/c1', { status: 'ended', firstMetDate: '2020-01-01', updatedAt: SERVER_TIME }));
  deny(() => update(partner, 'couples/c1', { firstMetDate: '2026-01-01', updatedAt: timestamp(0) }));
  deny(() => update(stranger, 'couples/c1', { firstMetDate: '2026-01-01', updatedAt: SERVER_TIME }));
  deny(() => update(stranger, 'couples/c1', { status: 'ended', updatedAt: SERVER_TIME }));
  deny(() => remove(me, 'couples/c1'));
});

test('끊으면 두 사람 모두 상대 기록을 바로 못 읽고, 일정만 가져갈 수 있다', () => {
  for (const [who, other] of [[me, partner], [partner, me]] as const) {
    db = new FirestoreSimulator(rules);
    for (const u of [me, partner]) {
      set(u, `users/${u.uid}`, profile(u.uid));
      set(u, `users/${u.uid}/diaryEntries/d1`, diary(u.uid));
    }
    connect();
    set(me, 'couples/c1/plans/p1', plan('me'));
    allow(() => update(who, 'couples/c1', { status: 'ended', updatedAt: SERVER_TIME }));
    for (const [a, b] of [[who, other], [other, who]] as const) {
      deny(() => db.get(a, `users/${b.uid}/diaryEntries/d1`));
      deny(() => db.list(a, `users/${b.uid}/diaryEntries`, { ownerId: b.uid }));
      allow(() => db.list(a, 'couples/c1/plans'));
      deny(() => set(a, 'couples/c1/plans/p2', plan(a.uid)));
    }
    deny(() => update(who, 'couples/c1', { status: 'active', updatedAt: SERVER_TIME }));
    deny(() => db.commit(partner, joining('partner')));
    allow(() => remove(who, `users/${who.uid}/couple/main`));
    deny(() => db.get(other, `users/${who.uid}/diaryEntries/d1`));
  }
});

const reaction = (uid: string, owner: string, more: Doc = {}): Doc => ({
  entryId: 'd1', entryOwnerId: owner, authorId: uid, emoji: '1f602', createdAt: SERVER_TIME, ...more,
});
const comment = (uid: string, owner: string, more: Doc = {}): Doc => ({
  entryId: 'd1', entryOwnerId: owner, authorId: uid, text: '또 가자', createdAt: SERVER_TIME, ...more,
});

test('이모지와 댓글: 이어진 두 사람만 서로의 기록에 남기고 읽는다', () => {
  connect();
  allow(() => set(partner, 'couples/c1/reactions/d1_partner_1f602', reaction('partner', 'me')));
  allow(() => set(partner, 'couples/c1/reactions/d1_partner_2764-fe0f', reaction('partner', 'me', { emoji: '2764-fe0f' })));
  allow(() => set(me, 'couples/c1/reactions/d1_me_1f602', reaction('me', 'me')));
  allow(() => set(partner, 'couples/c1/comments/m1', comment('partner', 'me')));
  allow(() => set(me, 'couples/c1/comments/m2', comment('me', 'partner', { text: '가'.repeat(300) })));
  for (const name of ['reactions', 'comments']) {
    allow(() => db.list(me, `couples/c1/${name}`));
    allow(() => db.list(partner, `couples/c1/${name}`));
    for (const other of [null, stranger]) deny(() => db.list(other, `couples/c1/${name}`));
  }
  deny(() => db.get(stranger, 'couples/c1/comments/m1'));
  deny(() => set(stranger, 'couples/c1/comments/m3', comment('stranger', 'me')));
  deny(() => set(stranger, 'couples/c1/reactions/d1_stranger_1f602', reaction('stranger', 'me')));
  deny(() => set(user('partner', false), 'couples/c1/comments/m3', comment('partner', 'me')));
});

test('이모지: 상대 이름으로 달거나, 형식이 틀리거나, 없는 기록에는 달 수 없다', () => {
  connect();
  const at = (emoji: string, entryId = 'd1') => `couples/c1/reactions/${entryId}_partner_${emoji}`;
  deny(() => set(partner, 'couples/c1/reactions/d1_me_1f602', reaction('me', 'me')));
  deny(() => set(partner, 'couples/c1/reactions/d1_me_1f602', reaction('partner', 'me')));
  deny(() => set(partner, at('1f602'), reaction('me', 'me')));
  deny(() => set(partner, 'couples/c1/reactions/anything', reaction('partner', 'me')));
  deny(() => set(partner, at('1f525'), reaction('partner', 'me'))); // 이름과 내용이 다른 이모지
  deny(() => set(partner, at('1f602'), reaction('partner', 'me', { extra: 1 })));
  deny(() => set(partner, at('1f602'), reaction('partner', 'me', { createdAt: timestamp(0) })));
  deny(() => set(partner, at('1f602', 'd9'), reaction('partner', 'me', { entryId: 'd9' })));
  deny(() => set(partner, at('1f602'), reaction('partner', 'stranger')));
  for (const emoji of ['', '😂', 'LIKE', '1f602-', '1', Array(13).fill('1f602').join('-')]) {
    deny(() => set(partner, at(emoji), reaction('partner', 'me', { emoji })));
  }
  deny(() => set(partner, 'couples/c1/reactions/d1_partner_5', reaction('partner', 'me', { emoji: 5 })));
});

test('댓글: 상대 이름으로 남기거나, 형식이 틀리거나, 없는 기록에는 달 수 없다', () => {
  connect();
  deny(() => set(partner, 'couples/c1/comments/m1', comment('me', 'me')));
  deny(() => set(partner, 'couples/c1/comments/m1', comment('partner', 'stranger')));
  for (const more of [
    { text: '' }, { text: '가'.repeat(301) }, { text: 1 }, { extra: 1 }, { likedBy: ['me'] }, { createdAt: timestamp(0) },
    { entryId: 'd9' }, { entryId: '../d1' }, { entryOwnerId: 5 },
  ] as Doc[]) {
    deny(() => set(partner, 'couples/c1/comments/m1', comment('partner', 'me', more)));
  }
  deny(() => set(partner, 'couples/c1/comments/나쁜이름', comment('partner', 'me')));
});

test('답글: 같은 기록에 달린 댓글에만 달 수 있다', () => {
  connect();
  set(me, 'users/me/diaryEntries/d2', diary('me'));
  set(partner, 'couples/c1/comments/m1', comment('partner', 'me'));
  set(partner, 'couples/c1/comments/other', comment('partner', 'me', { entryId: 'd2' }));
  allow(() => set(me, 'couples/c1/comments/r1', comment('me', 'me', { replyTo: 'm1' })));
  for (const replyTo of ['nothing', 'other', '', 1, null, '../m1'] as Doc[string][]) {
    deny(() => set(me, 'couples/c1/comments/r2', comment('me', 'me', { replyTo })));
  }
});

test('댓글 좋아요: 자기 것만 넣고 빼며, 글은 고칠 수 없다', () => {
  connect();
  const m1 = 'couples/c1/comments/m1';
  set(partner, m1, comment('partner', 'me'));
  deny(() => update(me, m1, { likedBy: ['partner'] }));
  deny(() => update(me, m1, { likedBy: ['me', 'partner'] }));
  deny(() => update(me, m1, { likedBy: 'me' }));
  deny(() => update(stranger, m1, { likedBy: ['stranger'] }));
  allow(() => update(me, m1, { likedBy: ['me'] }));
  allow(() => update(partner, m1, { likedBy: ['me', 'partner'] }));
  deny(() => update(me, m1, { likedBy: [] }));
  deny(() => update(me, m1, { likedBy: ['partner', 'me', 'me'] }));
  allow(() => update(me, m1, { likedBy: ['partner'] }));
  for (const who of [me, partner]) {
    deny(() => update(who, m1, { text: '바꿔치기' }));
    deny(() => update(who, m1, { likedBy: ['partner', who.uid], text: '바꿔치기' }));
    deny(() => update(who, m1, { createdAt: timestamp(0) }));
  }
});

test('이모지와 댓글: 쓴 사람과 기록 주인만 지운다', () => {
  connect();
  const mark = 'couples/c1/reactions/d1_partner_1f602';
  const write = () => {
    set(partner, 'couples/c1/comments/m1', comment('partner', 'me'));
    set(partner, mark, reaction('partner', 'me'));
  };
  write();
  for (const who of [me, partner]) deny(() => update(who, mark, { emoji: '1f525' }));
  for (const path of ['couples/c1/comments/m1', mark]) deny(() => remove(stranger, path));
  allow(() => remove(partner, 'couples/c1/comments/m1'));
  allow(() => remove(partner, mark));
  write();
  remove(me, 'users/me/diaryEntries/d1'); // 기록을 지운 뒤에도 딸린 것을 치울 수 있다.
  allow(() => remove(me, 'couples/c1/comments/m1'));
  allow(() => remove(me, mark));
  set(me, 'couples/c1/comments/m2', comment('me', 'partner'));
  allow(() => remove(partner, 'couples/c1/comments/m2'));
  set(me, 'users/me/diaryEntries/d1', diary('me'));
  set(me, 'couples/c1/comments/m3', comment('me', 'me'));
  deny(() => remove(partner, 'couples/c1/comments/m3'));
});

test('끊으면 이모지와 댓글을 읽거나 남길 수 없다', () => {
  connect();
  set(partner, 'couples/c1/comments/m1', comment('partner', 'me'));
  update(me, 'couples/c1', { status: 'ended', updatedAt: SERVER_TIME });
  for (const who of [me, partner]) {
    deny(() => db.list(who, 'couples/c1/comments'));
    deny(() => db.list(who, 'couples/c1/reactions'));
    deny(() => db.get(who, 'couples/c1/comments/m1'));
    deny(() => set(who, 'couples/c1/comments/m2', comment(who.uid, who.uid)));
    deny(() => update(who, 'couples/c1/comments/m1', { likedBy: [who.uid] }));
    deny(() => remove(who, 'couples/c1/comments/m1'));
  }
});

test('상대가 다른 연결로 옮겨 가면 예전 연결로는 읽을 수 없다', () => {
  connect();
  db.commit(me, invitation('me', { code: 'WXYZ6789', id: 'c2' }));
  deny(() => db.get(partner, 'users/me/diaryEntries/d1'));
});

test('이름 바꾸기: 이어져 있을 때 자기 이름만 바꾼다', () => {
  connect();
  const rename = (who: Auth, more: Doc) => () => update(who, 'couples/c1', { updatedAt: SERVER_TIME, ...more });
  allow(rename(me, { 'names.me': '덩열' }));
  assert.deepEqual(db.get(partner, 'couples/c1')?.names, { me: '덩열', partner: '두빈' });
  deny(rename(me, { 'names.partner': '바보' }));
  deny(rename(me, { 'names.me': '' }));
  deny(rename(me, { 'names.me': 'a'.repeat(21) }));
  deny(rename(me, { 'names.stranger': '나' }));
  deny(rename(me, { names: { me: '덩열' } }));
  deny(rename(me, { 'names.me': '덩열이', firstMetDate: '2026-01-01' }));
  deny(rename(stranger, { 'names.stranger': '나' }));
  deny(() => update(me, 'couples/c1', { 'names.me': '덩덩', updatedAt: timestamp(0) }));
  update(me, 'couples/c1', { status: 'ended', updatedAt: SERVER_TIME });
  deny(rename(me, { 'names.me': '덩덩' }));
});

test('휴대폰 알림: 이어진 두 사람만 읽고, 자기 이름으로만 휴대폰을 넣는다', () => {
  connect();
  const at = 'couples/c1/pushDevices';
  const prefs = { comments: true, reactions: true, entries: true, plans: true, eve: true, after: true, anniversary: true, showText: false };
  const device = (uid: string, more: Doc = {}): Doc => ({
    ownerId: uid, endpoint: 'https://fcm.googleapis.com/x', p256dh: 'k', auth: 'a', prefs, region: 'seongnam', updatedAt: SERVER_TIME, ...more,
  });
  allow(() => set(me, `${at}/x1`, device('me')));
  allow(() => set(partner, `${at}/x2`, device('partner')));
  allow(() => set(partner, `${at}/x1`, device('partner'))); // 같은 휴대폰에서 계정을 바꾼 경우
  for (const who of [me, partner]) {
    allow(() => db.list(who, at));
    allow(() => db.get(who, `${at}/x2`));
  }
  for (const who of [null, stranger]) {
    deny(() => db.list(who, at));
    deny(() => db.get(who, `${at}/x2`));
    deny(() => remove(who, `${at}/x2`));
    deny(() => set(who, `${at}/x3`, device(who?.uid ?? 'me')));
  }
  deny(() => set(user('me', false), `${at}/x3`, device('me')));
  deny(() => set(me, `${at}/x3`, device('partner')));
  deny(() => set(me, `${at}/x!3`, device('me')));
  for (const more of [{ endpoint: 'http://a.com' }, { endpoint: `https://${'a'.repeat(1000)}` }, { prefs: { admin: true } }, { prefs: 'x' }, { region: 7 }, { region: 'a'.repeat(21) }, { extra: 1 }, { updatedAt: timestamp(0) }, { p256dh: 'k'.repeat(121) }, { p256dh: 1 }, { auth: 'k'.repeat(41) }, { auth: 1 }] as Doc[]) {
    deny(() => set(me, `${at}/x3`, device('me', more)));
  }
  allow(() => remove(me, `${at}/x2`)); // 더는 쓸 수 없는 상대 휴대폰을 치운다
  update(me, 'couples/c1', { status: 'ended', updatedAt: SERVER_TIME });
  for (const who of [me, partner]) {
    deny(() => db.list(who, at));
    deny(() => set(who, `${at}/x4`, device(who.uid)));
    deny(() => remove(who, `${at}/x1`));
  }
});

test('정해 두지 않은 곳은 모두 막혀 있다', () => {
  for (const path of ['anything/x', 'users/me/secret/x', 'couples/c1/other/x']) {
    deny(() => db.get(me, path));
    deny(() => set(me, path, { a: 1 }));
  }
});
