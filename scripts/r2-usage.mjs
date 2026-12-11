// How much is in the R2 bucket, by kind of file. Read-only: it only lists objects.
// Run from the repo root: node --env-file=.env.local scripts/r2-usage.mjs
import { ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';

const { R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
if (!R2_ENDPOINT || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) {
  console.error('Missing R2_* variables. Pass the env file: node --env-file=.env.local scripts/r2-usage.mjs');
  process.exit(1);
}

const r2 = new S3Client({
  region: 'auto',
  endpoint: R2_ENDPOINT,
  credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
});

// Same naming as src/app/api/admin/process/route.ts and src/lib/shareCardStore.ts.
const KINDS = [
  ['Thumbnails (300px)', (k) => /_thumb\.jpg$/.test(k)],
  ['Map copies (1600px)', (k) => /_large\.jpg$/.test(k)],
  ['Share cards', (k) => /_share(_\w+)?\.png$/.test(k)],
  ['Wallpapers', (k) => k.startsWith('wallpapers/')],
  ['Other (leftover uploads?)', () => true],
];

const stats = new Map(KINDS.map(([name]) => [name, { count: 0, bytes: 0 }]));
const others = [];
let token;
do {
  const page = await r2.send(new ListObjectsV2Command({ Bucket: R2_BUCKET, ContinuationToken: token }));
  for (const { Key, Size = 0 } of page.Contents ?? []) {
    const [name] = KINDS.find(([, test]) => test(Key));
    const s = stats.get(name);
    s.count += 1;
    s.bytes += Size;
    if (name.startsWith('Other')) others.push({ Key, Size });
  }
  token = page.IsTruncated ? page.NextContinuationToken : undefined;
} while (token);

const mb = (b) => (b / 1e6).toFixed(1).padStart(9) + ' MB';
let total = 0;
let files = 0;
console.log(`\nBucket: ${R2_BUCKET}\n`);
for (const [name, { count, bytes }] of stats) {
  total += bytes;
  files += count;
  const avg = count ? (bytes / count / 1e3).toFixed(0) + ' KB avg' : '';
  console.log(`${name.padEnd(28)} ${String(count).padStart(6)} files ${mb(bytes)}   ${avg}`);
}
console.log(`${'Total'.padEnd(28)} ${String(files).padStart(6)} files ${mb(total)}`);
console.log(`Free tier left: ${((10e9 - total) / 1e9).toFixed(2)} GB of 10 GB`);

if (others.length) {
  console.log('\nLargest "other" files (originals that were never deleted would show up here):');
  for (const { Key, Size } of others.sort((a, b) => b.Size - a.Size).slice(0, 15)) {
    console.log(`  ${mb(Size)}  ${Key}`);
  }
}
