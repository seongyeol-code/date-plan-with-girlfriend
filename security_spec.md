# Security Specification — 오늘어디 (Oneul Eodi)

## 1. Data Invariants

1. **Strict Ownership Isolation**: Every document in `/users/{userId}`, `/users/{userId}/diaryEntries/{entryId}`, and `/users/{userId}/rouletteItems/{itemId}` can be written only by `request.auth.uid == userId` and must carry `ownerId == userId`. The one exception is the linked partner (see 9), who can read diary entries and photos, update an existing diary entry, and add or remove its photos. The partner can never create or delete an entry, or change its `ownerId` or `createdAt`.
2. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Master Gate Consistency**: Creating a `DiaryEntry` or `RouletteCandidate` under `/users/{userId}` requires the parent `/users/{userId}` document to exist.
4. **Immutable Fields**: `ownerId` and `createdAt` can never be changed on `update`.
5. **Temporal Integrity**: `createdAt == request.time` on `create`, and `updatedAt == request.time` on `create` and `update`.
6. **Strict Schema & Size Guards**: Every string has bounded length (`maxLength`), every array is bounded (`1..8`), all IDs match `^[a-zA-Z0-9_\-]+$`, and no unapproved shadow fields are accepted (`hasOnly`).

7. **Planner**: `/users/{userId}/planner/main` holds saved courses, upcoming dates, the first-met date, taste and roulette pool. Only the owner can read or write it, list sizes are bounded, and no other document id is accepted.
8. **Diary Photos**: `/users/{userId}/diaryPhotos/{photoId}` stores one resized photo. A diary entry lists its photos, up to 5, in the optional `photoIds`, and every id there must be a valid document id. Entries written before that field keep their only photo under the entry's own id. Only the owner and the linked partner can read, write or delete it, and `image` is limited to 900,000 characters.
9. **Couple Link**: Two accounts share data only after both agree. The inviter creates `/couples/{coupleId}` (`waiting`), `/invites/{code}` and their own `/users/{uid}/couple/main` in one batch. The invited account joins with the code, which sets `active` and writes their own link in the same batch. Partner reads and edits require the owner's link to point at an `active` couple that contains both uids, so ending the couple stops access at once.
10. **Invites**: Codes are 8 characters from a 32-letter alphabet, expire within a day, cannot be listed, and work once. A couple never has more than two members, and nobody can add another account.
11. **Shared Plans**: Only the two members of an `active` couple can add, change or remove `/couples/{coupleId}/plans/{planId}`. After the couple ends the plans stay readable to both members so each can keep a copy.
12. **Reactions and Comments**: `/couples/{coupleId}/reactions/{entryId_uid_emoji}` and `/couples/{coupleId}/comments/{commentId}` can be read only by the two members of an `active` couple. They can be left only in the member's own name, on a diary entry that exists and belongs to one of the two members. A reply must point at a comment on the same entry. Comment text (1 to 300 characters) is never edited: the only allowed update adds or removes the member's own uid in `likedBy`. The author can remove a reaction or comment, and so can the owner of the diary entry.
 While the couple is `active`, each member can also change their own shown name in `names`, and nobody else's.
13. **Phone Notifications**: `/couples/{coupleId}/pushDevices/{deviceId}` holds the phones that receive notifications. Only the two members of an `active` couple can read them, and a member can register a phone only in their own name. Either member can delete one, so the sender can clear a phone that no longer exists. A push address is useless without the key derived from `PUSH_SECRET`, which never leaves the server.
14. **Push Server**: `/api/push/*` passes the caller's Firebase ID token to Firestore, so these rules decide what the caller can touch. The text of a notification is built on the server from the stored document, which must be the caller's own and less than 10 minutes old. Only `/api/push/cron/{eve|after|anniversary}`, which cron-job.org calls without a signed-in user, reads with the Cloud Run service account. It requires `CRON_KEY` (32 characters or more, separate from `PUSH_SECRET`) in the `x-cron-key` header. The key cannot choose a date, a recipient or a text: the server decides them from its own clock and the stored data, sends each kind once a day within its own hours, and returns counts, never contents. `/api/push/test` also makes one read with that account to report whether timed notifications can be sent.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)

1. **Unauthenticated Read**: `GET /users/uid1/diaryEntries/e1` with `auth = null`.
2. **Cross-User Read (PII/Private Leak)**: `GET /users/uid1/diaryEntries/e1` authenticated as `uid2`.
3. **Unverified Email Write**: `CREATE /users/uid1/diaryEntries/e1` with `email_verified = false`.
4. **Identity Spoofing on Create**: `CREATE /users/uid1/diaryEntries/e1` with `ownerId: "uid2"`.
5. **Shadow Field Injection**: `CREATE /users/uid1/diaryEntries/e1` including extra `"isAdmin": true`.
6. **Orphaned Subcollection Write**: `CREATE /users/uid1/diaryEntries/e1` when `/users/uid1` does not exist.
7. **ID Poisoning**: `CREATE /users/uid1/diaryEntries/../../evil!id` or 200-char ID.
8. **Client-Spoofed Timestamp**: `CREATE /users/uid1/diaryEntries/e1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
9. **Immutable Field Tampering**: `UPDATE /users/uid1/diaryEntries/e1` modifying `ownerId` or `createdAt`.
10. **Value Poisoning on Update**: `UPDATE /users/uid1/diaryEntries/e1` setting `rating: 99` or `memo` > 1000 chars.
11. **Unbounded Array Injection**: `CREATE /users/uid1/diaryEntries/e1` with `places` length 9 or non-string first item, or `photoIds` length 6 or holding anything but valid ids.
12. **Invalid Enum / Date Format**: `CREATE /users/uid1/diaryEntries/e1` with `regionGroup: "부산"` or `visitedDate: "2026/12/17"`.
13. **Self-Invited Join**: `UPDATE /couples/c1` adding `uid3` without a matching, unexpired invite, or when the couple already has two members.
14. **Forced Link**: `UPDATE /couples/c1` by the inviter to add `uid2`, who never entered the code.
15. **Read Or Edit After Leaving**: `GET` or `UPDATE /users/uid1/diaryEntries/e1`, or any write to `/users/uid1/diaryPhotos/p1`, as `uid2` once the couple is `ended`.
16. **Invite Enumeration**: `LIST /invites` by any account.
17. **Speaking For The Partner**: `CREATE /couples/c1/comments/x` or `/reactions/d1_uid2_1f602` as `uid1` with `authorId: "uid2"`, or `UPDATE` a comment putting `uid2` in `likedBy`.
18. **Comment On Someone Else's Entry**: `CREATE /couples/c1/comments/x` pointing at an entry of `uid3`, or at an entry that does not exist.
19. **Renaming The Partner**: `UPDATE /couples/c1` as `uid1` changing `names.uid2`.
20. **Reading Someone's Phone**: `LIST /couples/c1/pushDevices` as `uid3`, or as a former member once the couple is `ended`.
21. **Registering For Someone Else**: `CREATE /couples/c1/pushDevices/x` as `uid1` with `ownerId: "uid2"`.
22. **Deleting Or Forging A Partner's Entry**: `DELETE /users/uid1/diaryEntries/e1`, `CREATE /users/uid1/diaryEntries/e2`, or `UPDATE` changing `ownerId` or `createdAt`, as the linked `uid2`.
