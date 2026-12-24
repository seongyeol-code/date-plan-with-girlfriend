import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
const activeRulesFile = fs.existsSync(rulesPath) ? rulesPath : draftPath;
const rulesContent = fs.readFileSync(activeRulesFile, 'utf8');

test('Dirty Dozen security invariants are enforced in Firestore security rules', () => {
  // 1. Default-deny catch-all at top
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);

  // 2. Email verified check for writes
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);

  // 3. Strict ID validation regex
  assert.match(rulesContent, /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);

  // 4. Master gate parent check on subcollections
  assert.match(rulesContent, /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\)/);

  // 5. Shadow field protection with hasAll + hasOnly
  assert.match(rulesContent, /data\.keys\(\)\.hasAll\(/);
  assert.match(rulesContent, /data\.keys\(\)\.hasOnly\(/);

  // 6. Strict server timestamp checks
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt == request\.time/);

  // 7. Immutable ownerId & createdAt on updates
  assert.match(rulesContent, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);

  // 8. Action-based affectedKeys().hasOnly() on updates
  assert.match(rulesContent, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(/);

  // 9. Secure list queries explicitly evaluate resource.data / existing()
  assert.match(rulesContent, /allow list:[\s\S]*existing\(\)\.ownerId == request\.auth\.uid/);

  // 10. Bounded array & element type check for places
  assert.match(rulesContent, /data\.places\.size\(\) <= 8/);
  assert.match(rulesContent, /data\.places\[0\] is string/);

  // 11. Rating bounds 1..5
  assert.match(rulesContent, /data\.rating >= 1[\s\S]*data\.rating <= 5/);

  // 새 컬렉션도 본인만 읽고 쓰며 크기 제한이 앱과 같다
  assert.match(rulesContent, /match \/planner\/\{docId\}[\s\S]*isValidPlanner\(incoming\(\), userId\)/);
  assert.match(rulesContent, /match \/diaryPhotos\/\{entryId\}[\s\S]*isValidDiaryPhoto\(incoming\(\), userId\)/);
  assert.match(rulesContent, new RegExp(`data\\.image\\.size\\(\\) <= ${900_000}`));

  // 12. Valid date regex YYYY-MM-DD
  assert.match(rulesContent, /data\.visitedDate\.matches\('\^\[0-9\]\{4\}-\[0-9\]\{2\}-\[0-9\]\{2\}\$'\)/);
});
