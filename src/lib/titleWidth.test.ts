import { test } from 'node:test';
import assert from 'node:assert/strict';

import { titleWidth } from './titleWidth';

test('wide letters count for more than narrow ones', () => {
  assert.ok(titleWidth('WWWW') > titleWidth('illi') * 2);
});

test('an accent adds no width', () => {
  assert.equal(titleWidth('São Miguel'), titleWidth('Sao Miguel'));
  assert.equal(titleWidth('Sa\u0303o Miguel'), titleWidth('Sao Miguel'));
});

test('other scripts count a full em a character', () => {
  assert.equal(titleWidth('京都'), 2.04);
});
