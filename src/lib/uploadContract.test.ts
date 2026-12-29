import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import * as c from './uploadContract';
import { fileText, findConflicts, freeName, isComplete, mergeOnReplace, refusal, titleSlug } from './uploadRules';

const dir = join(__dirname, '../../contract/upload/v1');
const load = (path: string) => JSON.parse(readFileSync(join(dir, path), 'utf8'));
const schemas = {
  'check-request': c.checkRequest,
  'check-response': c.checkResponse,
  'prepare-request': c.prepareRequest,
  'prepare-response': c.prepareResponse,
  'process-request': c.processRequest,
  'process-response': c.processResponse,
  'error-response': c.errorResponse,
} as const;

for (const name of readdirSync(join(dir, 'valid'))) {
  test(`accepts ${name}`, () => {
    const schema = schemas[name.replace(/\.json$/, '') as keyof typeof schemas];
    assert.ok(schema, `no schema for ${name}`);
    schema.parse(load(`valid/${name}`));
  });
}

for (const name of readdirSync(join(dir, 'invalid'))) {
  test(`rejects ${name}`, () => {
    const fixture = load(`invalid/${name}`);
    const result = c.parseRequest<unknown>(schemas[fixture.schema as keyof typeof schemas], fixture.body);
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.error, fixture.error);
  });
}

test('slugify and hash8', () => {
  assert.equal(c.slugify('20261104_181217_4A66885D.JPG'), '20261104-181217-4a66885d');
  assert.equal(c.slugify(`${'a'.repeat(79)} b.jpg`), 'a'.repeat(79));
  assert.equal(c.hash8('20261104_181217_4a66885d-2.jpg'), '4a66885d');
  assert.equal(c.hash8('IMG_1234.jpg'), null);
  assert.equal(c.contentTypeFor('a.HIF'), 'image/heic');
  assert.equal(c.contentTypeFor('a.mov'), null);
});

const posted = [{ friendly_name: 'kyoto', original_name: 'x_4a66885d.png' }];

test('a re-export is refused until the user chooses', () => {
  const found = findConflicts(posted, { friendly_name: 'new-name', original_name: 'x_4a66885d-2.jpg' });
  assert.equal(found.sameShot.length, 1);
  assert.equal(refusal(found, { if_exists: 'fail', if_same_shot: 'fail' }), 'same_shot');
  assert.equal(refusal(found, { if_exists: 'fail', if_same_shot: 'allow' }), null);
});

test('a taken name is refused unless replacing', () => {
  const found = findConflicts(posted, { friendly_name: 'kyoto', original_name: 'other.jpg' });
  assert.equal(refusal(found, { if_exists: 'fail', if_same_shot: 'fail' }), 'exists');
  assert.equal(refusal(found, { if_exists: 'replace', if_same_shot: 'allow' }), null);
});

test('freeName and mergeOnReplace', () => {
  assert.equal(freeName('a', new Set(['a', 'a-2'])), 'a-3');
  assert.equal(freeName('b'.repeat(80), new Set(['b'.repeat(80)])).length, 80);
  assert.equal(mergeOnReplace(true, 'old', 'file'), 'old');
  assert.equal(mergeOnReplace(false, 'old', 'file'), 'file');
  assert.equal(mergeOnReplace(false, 'old', null), 'old');
});

test('fileText reads plain and language-tagged values', () => {
  assert.deepEqual(fileText({ description: { lang: 'x-default', value: ' Dusk ' }, AltTextAccessibility: 'Gates' }), {
    caption: 'Dusk',
    alt_text: 'Gates',
  });
  assert.deepEqual(fileText(null), { caption: null, alt_text: null });
});

test('titleSlug turns the file’s title into a slug', () => {
  assert.equal(titleSlug({ title: { lang: 'x-default', value: 'San José: St. Helena' } }), 'san-jose-st-helena');
  assert.equal(titleSlug({ title: 'San Francisco Golden Gate Bridge' }), 'san-francisco-golden-gate-bridge');
  assert.equal(titleSlug({ title: ' — ' }), null);
  assert.equal(titleSlug(null), null);
});

test('isComplete needs title, caption, alt text, location and date', () => {
  const exif = { title: 'Gates', description: 'Dusk', AltTextAccessibility: 'Red gates' };
  const has = { location: true, date: true };
  assert.equal(isComplete(exif, has), true);
  for (const key of Object.keys(exif)) assert.equal(isComplete({ ...exif, [key]: ' ' }, has), false);
  assert.equal(isComplete(exif, { ...has, location: false }), false);
  assert.equal(isComplete(exif, { ...has, date: false }), false);
});
