# Security Specification — 오늘어디 (Oneul Eodi)

## 1. Data Invariants

1. **Strict Ownership Isolation**: Every document in `/users/{userId}`, `/users/{userId}/diaryEntries/{entryId}`, and `/users/{userId}/rouletteItems/{itemId}` belongs exclusively to `request.auth.uid == userId` and must carry `ownerId == userId`.
2. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Master Gate Consistency**: Creating a `DiaryEntry` or `RouletteCandidate` under `/users/{userId}` requires the parent `/users/{userId}` document to exist.
4. **Immutable Fields**: `ownerId` and `createdAt` can never be changed on `update`.
5. **Temporal Integrity**: `createdAt == request.time` on `create`, and `updatedAt == request.time` on `create` and `update`.
6. **Strict Schema & Size Guards**: Every string has bounded length (`maxLength`), every array is bounded (`1..8`), all IDs match `^[a-zA-Z0-9_\-]+$`, and no unapproved shadow fields are accepted (`hasOnly`).

7. **Planner**: `/users/{userId}/planner/main` holds saved courses, upcoming dates, the first-met date, taste and roulette pool. Only the owner can read or write it, list sizes are bounded, and no other document id is accepted.
8. **Diary Photos**: `/users/{userId}/diaryPhotos/{entryId}` stores one resized photo per diary entry. Only the owner can read, write or delete it, and `image` is limited to 900,000 characters.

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
11. **Unbounded Array Injection**: `CREATE /users/uid1/diaryEntries/e1` with `places` length 9 or non-string first item.
12. **Invalid Enum / Date Format**: `CREATE /users/uid1/diaryEntries/e1` with `regionGroup: "부산"` or `visitedDate: "2026/12/17"`.
