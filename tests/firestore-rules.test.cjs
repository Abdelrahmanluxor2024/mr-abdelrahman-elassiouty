const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');

test('Firestore rules have no expiring blanket access or public writes', () => {
  assert.match(rules, /function isAdmin\(\)/);
  assert.match(rules, /function canAccessCourse\(courseId\)/);
  assert.match(rules, /function hasPaidEnrollment\(courseId\)/);
  assert.doesNotMatch(rules, /request\.time\s*</);
  assert.doesNotMatch(rules, /allow\s+read\s*,\s*write\s*:\s*if\s+true\s*;/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if isAdmin\(\);/);
});

test('student-owned records are scoped to the authenticated uid', () => {
  assert.match(rules, /resource\.data\.studentId == request\.auth\.uid/);
  assert.match(rules, /function isOwner\(uid\)/);
  assert.match(rules, /resource\.data\.studentId == request\.auth\.uid/);
  assert.match(rules, /allow write: if isAdmin\(\)/);
});
