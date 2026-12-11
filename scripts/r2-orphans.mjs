// Which files in the R2 bucket nothing points at, checked against the database, and a
// reversible way to clear them out: move them under trash/, where an R2 lifecycle rule
// deletes them after 30 days.
//
// Run from the repo root:
//   node --env-file=.env.local scripts/r2-orphans.mjs                 report only (default)
//   node --env-file=.env.local scripts/r2-orphans.mjs --trash         list what would move to trash/
//   node --env-file=.env.local scripts/r2-orphans.mjs --trash --yes   move it
//   node --env-file=.env.local scripts/r2-orphans.mjs --restore [text] [--yes]
//                                                   move files back out of trash/ (only keys containing text)
//
// Nothing is ever deleted outright: a move is copy, check the copy's size, then delete the
// original. Without --yes, --trash and --restore only print what they would do.
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { neon } from '@neondatabase/serverless';

const { R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, DATABASE_URL } = process.env;
if (!R2_ENDPOINT || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !DATABASE_URL) {
  console.error('Missing R2_* or DATABASE_URL. Pass the env file: node --env-file=.env.local scripts/r2-orphans.mjs');
  process.exit(1);
}

const args = process.argv.slice(2);
const MODE = args.includes('--restore') ? 'restore' : args.includes('--trash') ? 'trash' : 'report';
const CONFIRMED = args.includes('--yes');
const FILTER = args.find((a) => !a.startsWith('--')) ?? '';
const TRASH = 'trash/';

const r2 = new S3Client({
  region: 'auto',
  endpoint: R2_ENDPOINT,
  credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
});
const sql = neon(DATABASE_URL);
const mb = (b) => (b / 1e6).toFixed(1) + ' MB';

async function listAll(prefix) {
  const out = [];
  let token;
  do {
    const page = await r2.send(
      new ListObjectsV2Command({ Bucket: R2_BUCKET, Prefix: prefix, ContinuationToken: token }),
    );
    for (const { Key, Size = 0, LastModified } of page.Contents ?? []) out.push({ Key, Size, LastModified });
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return out;
}

// Copy, confirm the copy is there at the same size, then delete the source.
async function move(from, to, size) {
  // CopySource is "bucket/key" with the key URL-encoded, slashes kept.
  const source = `${R2_BUCKET}/${encodeURIComponent(from).replace(/%2F/g, '/')}`;
  await r2.send(new CopyObjectCommand({ Bucket: R2_BUCKET, Key: to, CopySource: source }));
  const head = await r2.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key: to }));
  if (head.ContentLength !== size) {
    throw new Error(`copy of ${from} is ${head.ContentLength} bytes, expected ${size}; original kept`);
  }
  await r2.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: from }));
}

async function moveAll(items, target, verb) {
  let done = 0;
  const failed = [];
  for (const o of items) {
    try {
      await move(o.Key, target(o.Key), o.Size);
      done += 1;
      process.stdout.write(`\r  ${verb} ${done}/${items.length}`);
    } catch (e) {
      failed.push(`${o.Key}: ${e.message}`);
    }
  }
  console.log(`\n\n${verb} ${done} of ${items.length} files.`);
  if (failed.length) {
    console.log(`\n${failed.length} failed (left where they were):`);
    for (const f of failed) console.log(`  ${f}`);
    process.exitCode = 1;
  }
}

// --- Restore: the way back, and the only part that doesn't need the database. -------------
if (MODE === 'restore') {
  const items = (await listAll(TRASH)).filter((o) => o.Key.includes(FILTER));
  if (!items.length) {
    console.log(`Nothing in ${TRASH}${FILTER ? ` matching "${FILTER}"` : ''}.`);
    process.exit(0);
  }
  console.log(`\n${items.length} files in ${TRASH}${FILTER ? ` matching "${FILTER}"` : ''}:\n`);
  for (const o of items.slice(0, 20)) console.log(`  ${o.Key}  ->  ${o.Key.slice(TRASH.length)}`);
  if (items.length > 20) console.log(`  … and ${items.length - 20} more`);
  if (!CONFIRMED) {
    console.log('\nNothing moved. Add --yes to move these back.');
    process.exit(0);
  }
  await moveAll(items, (k) => k.slice(TRASH.length), 'Restored');
  process.exit();
}

// --- Report: what the database uses vs. what R2 holds. -------------------------------------
// Every key the app can serve, from the same sources the code uses:
// photos.thumb_name / large_name (src/lib/photos.ts) and the share cards
// `${friendly_name}_share_${theme}.png` (src/lib/shareCardStore.ts).
const rows = await sql`SELECT friendly_name, thumb_name, large_name FROM photos`;
const THEMES = ['dark', 'light'];
const referenced = new Map(); // key -> what uses it
for (const r of rows) {
  referenced.set(r.thumb_name, `thumbnail of ${r.friendly_name}`);
  referenced.set(r.large_name, `map copy of ${r.friendly_name}`);
  for (const t of THEMES) referenced.set(`${r.friendly_name}_share_${t}.png`, `${t} share card of ${r.friendly_name}`);
}
// Settings are free-form JSON: count a key as used if its name appears anywhere in them.
const settingsText = JSON.stringify(await sql`SELECT key, value FROM settings`);
const isUsed = (key) => referenced.has(key) || settingsText.includes(key);

const all = await listAll('');
const inTrash = all.filter((o) => o.Key.startsWith(TRASH));
const objects = all.filter((o) => !o.Key.startsWith(TRASH));
const present = new Set(objects.map((o) => o.Key));
const orphans = objects.filter((o) => !isUsed(o.Key));

// What --trash may move. Deliberately narrow: only the kinds of leftover we have confirmed
// nothing links to. Anything with a version code (name_<code>_large.jpg) is never moved,
// because emails already sent link to those exact files.
const DAY = 24 * 60 * 60 * 1000;
const TRASHABLE = [
  ['Old-style photos from before the current naming', (o) => /^photos\/[^/]+_(thumb|large)\.(png|jpg)$/.test(o.Key)],
  ['Old single-theme share cards', (o) => /^[^/]+_share\.png$/.test(o.Key)],
  // An upload is processed within minutes; a day-old one in originals/ never finished.
  ['Uploads that never finished processing', (o) => /^originals\/[^/]+$/.test(o.Key) && Date.now() - o.LastModified > DAY],
];
const kindOf = (o) => TRASHABLE.find(([, test]) => test(o))?.[0];

console.log(`\n${rows.length} photos in the database, ${objects.length} files in R2` +
  (inTrash.length ? ` (plus ${inTrash.length} in ${TRASH}, ${mb(inTrash.reduce((s, o) => s + o.Size, 0))})` : '') + '.\n');

if (MODE === 'report') {
  // Group orphans by naming pattern, so "photos/*.png" shows as one line.
  const groups = new Map();
  for (const o of orphans) {
    const pattern = o.Key.replace(
      /^([^/]+\/)?.*?(_[a-z0-9]{6,10})?(_thumb|_large|_share(_\w+)?)?(\.\w+)$/,
      (_, dir = '', ver, kind = '', _t, ext) => `${dir}*${ver ? '_<version>' : ''}${kind}${ext}`,
    );
    const g = groups.get(pattern) ?? { count: 0, bytes: 0, examples: [] };
    g.count += 1;
    g.bytes += o.Size;
    if (g.examples.length < 3) g.examples.push(o.Key);
    groups.set(pattern, g);
  }

  if (!orphans.length) {
    console.log('Every file in R2 is used by the database. Nothing to clean up.');
  } else {
    console.log(`Not used by anything: ${orphans.length} files, ${mb(orphans.reduce((s, o) => s + o.Size, 0))}\n`);
    for (const [pattern, g] of [...groups].sort((a, b) => b[1].bytes - a[1].bytes)) {
      console.log(`  ${String(g.count).padStart(5)} files ${mb(g.bytes).padStart(10)}   ${pattern}`);
      for (const e of g.examples) console.log(`        e.g. ${e}`);
    }
  }

  // The other direction: things the database expects that aren't in R2.
  const missing = [...referenced].filter(([k]) => !present.has(k));
  const missingCards = missing.filter(([, what]) => what.includes('share card'));
  const missingImages = missing.filter(([, what]) => !what.includes('share card'));
  console.log(`\nShare cards not generated yet: ${missingCards.length} (the site draws these live instead)`);
  if (missingImages.length) {
    console.log(`\nMISSING image files the site needs (${missingImages.length}):`);
    for (const [k, what] of missingImages) console.log(`  ${k}  (${what})`);
  }
  process.exit();
}

// --- Trash: move confirmed leftovers under trash/. ------------------------------------------
const toTrash = orphans.filter((o) => kindOf(o) && o.Key.includes(FILTER));
const kept = orphans.filter((o) => !kindOf(o));

if (!toTrash.length) {
  console.log('Nothing to move to trash.');
  process.exit(0);
}

console.log(`Will move to ${TRASH}: ${toTrash.length} files, ${mb(toTrash.reduce((s, o) => s + o.Size, 0))}\n`);
for (const [name] of TRASHABLE) {
  const items = toTrash.filter((o) => kindOf(o) === name);
  if (!items.length) continue;
  console.log(`  ${name}: ${items.length} files, ${mb(items.reduce((s, o) => s + o.Size, 0))}`);
  for (const o of items) console.log(`      ${o.Key}`);
}
if (kept.length) {
  console.log(`\nUnused but left alone (${kept.length}): not one of the kinds above.`);
  for (const o of kept) console.log(`      ${o.Key}`);
}

if (!CONFIRMED) {
  console.log('\nNothing moved. Add --yes to move these.');
  process.exit(0);
}

await moveAll(toTrash, (k) => TRASH + k, 'Moved');
console.log(`
To undo:      node --env-file=.env.local scripts/r2-orphans.mjs --restore [part of a name] --yes
Auto-delete:  node --env-file=.env.local scripts/r2-trash-rule.mjs --yes
              (or add the rule in the dashboard: bucket > Settings > Object lifecycle rules)`);
