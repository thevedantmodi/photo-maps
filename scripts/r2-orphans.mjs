// Which files in the R2 bucket nothing points at, checked against the database.
// Read-only: it lists objects and runs SELECTs, and deletes nothing.
// Run from the repo root: node --env-file=.env.local scripts/r2-orphans.mjs
import { ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { neon } from '@neondatabase/serverless';

const { R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, DATABASE_URL } = process.env;
if (!R2_ENDPOINT || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !DATABASE_URL) {
  console.error('Missing R2_* or DATABASE_URL. Pass the env file: node --env-file=.env.local scripts/r2-orphans.mjs');
  process.exit(1);
}

const r2 = new S3Client({
  region: 'auto',
  endpoint: R2_ENDPOINT,
  credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
});
const sql = neon(DATABASE_URL);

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

const objects = [];
let token;
do {
  const page = await r2.send(new ListObjectsV2Command({ Bucket: R2_BUCKET, ContinuationToken: token }));
  for (const { Key, Size = 0 } of page.Contents ?? []) objects.push({ Key, Size });
  token = page.IsTruncated ? page.NextContinuationToken : undefined;
} while (token);

const present = new Set(objects.map((o) => o.Key));
const orphans = objects.filter((o) => !referenced.has(o.Key) && !settingsText.includes(o.Key));
const mb = (b) => (b / 1e6).toFixed(1) + ' MB';

console.log(`\n${rows.length} photos in the database, ${objects.length} files in R2.\n`);

// Group orphans by naming pattern, so "photos/*.png" shows as one line.
const groups = new Map();
for (const o of orphans) {
  const pattern = o.Key.replace(/^([^/]+\/)?.*?(_[a-z0-9]{6,10})?(_thumb|_large|_share(_\w+)?)?(\.\w+)$/, (_, dir = '', ver, kind = '', _t, ext) =>
    `${dir}*${ver ? '_<version>' : ''}${kind}${ext}`);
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
