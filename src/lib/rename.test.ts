import { test } from 'node:test';
import assert from 'node:assert/strict';

import { findConflicts, namesAfterRename, refusal, takenNames } from './uploadRules';

const posted = [{ friendly_name: 'kyoto', previous_names: ['kyto'], original_name: 'a.jpg' }];

test('a published photo remembers its old name, a draft does not', () => {
  const photo = { friendly_name: 'kyto', previous_names: [], status: 'published' };
  assert.deepEqual(namesAfterRename(photo, 'kyoto'), ['kyto']);
  assert.deepEqual(namesAfterRename({ ...photo, status: 'draft' }, 'kyoto'), []);
});

test('renaming back takes the name off the old list', () => {
  const photo = { friendly_name: 'kyoto', previous_names: ['kyto'], status: 'published' };
  assert.deepEqual(namesAfterRename(photo, 'kyto'), ['kyoto']);
});

test('an old name stays taken, even for a replace', () => {
  const conflicts = findConflicts(posted, { friendly_name: 'kyto', original_name: 'b.jpg' });
  assert.equal(conflicts.renamedRow?.friendly_name, 'kyoto');
  assert.equal(refusal(conflicts, { if_exists: 'replace', if_same_shot: 'allow' }), 'exists');
  assert.ok(takenNames(posted).has('kyto'));
});
