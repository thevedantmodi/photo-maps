import { test } from 'node:test';
import assert from 'node:assert/strict';

import { cameraLine, extractCamera } from './camera';

test('a lens known by its model code is named, at read and on photos already saved', () => {
  assert.equal(extractCamera({ LensModel: 'E 28-75mm F2.8 A063' }).lens, 'Tamron 28-75mm F2.8 G2');
  assert.equal(cameraLine({ lens: 'E 28-75mm F2.8 A063' }), 'Tamron 28-75mm F2.8 G2');
});

test('any other lens stays as the file wrote it', () => {
  assert.equal(extractCamera({ LensModel: 'FE 40mm F2.5 G' }).lens, 'FE 40mm F2.5 G');
  assert.equal(extractCamera({}).lens, null);
});
