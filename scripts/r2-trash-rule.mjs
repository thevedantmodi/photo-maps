// Adds an R2 lifecycle rule that deletes everything under trash/ 30 days after it lands there
// (see scripts/r2-orphans.mjs --trash). Saving lifecycle rules replaces the whole set, so this
// reads the bucket's current rules and keeps them, adding or updating only its own.
//
// Run from the repo root:
//   node --env-file=.env.local scripts/r2-trash-rule.mjs          show the rules it would save
//   node --env-file=.env.local scripts/r2-trash-rule.mjs --yes    save them
import {
  GetBucketLifecycleConfigurationCommand,
  PutBucketLifecycleConfigurationCommand,
  S3Client,
} from '@aws-sdk/client-s3';

const { R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
if (!R2_ENDPOINT || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) {
  console.error('Missing R2_* variables. Pass the env file: node --env-file=.env.local scripts/r2-trash-rule.mjs');
  process.exit(1);
}

const RULE = {
  ID: 'delete-trash-after-30-days',
  Status: 'Enabled',
  Filter: { Prefix: 'trash/' },
  Expiration: { Days: 30 },
};

const r2 = new S3Client({
  region: 'auto',
  endpoint: R2_ENDPOINT,
  credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
});

function explainAccess(e) {
  if (e.name === 'AccessDenied' || e.$metadata?.httpStatusCode === 403) {
    console.error(
      '\nR2 refused: this API token can read and write files but not change bucket settings.\n' +
        'Add the rule in the dashboard instead (R2 > bucket > Settings > Object lifecycle rules),\n' +
        'or make a token with Admin Read & Write and run this with it.',
    );
    process.exit(1);
  }
  throw e;
}

let existing = [];
try {
  const res = await r2.send(new GetBucketLifecycleConfigurationCommand({ Bucket: R2_BUCKET }));
  existing = res.Rules ?? [];
} catch (e) {
  if (e.name !== 'NoSuchLifecycleConfiguration' && e.$metadata?.httpStatusCode !== 404) explainAccess(e);
}

const others = existing.filter((r) => r.ID !== RULE.ID);
const rules = [...others, RULE];
const describe = (r) => {
  const prefix = r.Filter?.Prefix ?? r.Prefix ?? '(whole bucket)';
  const what = [
    r.Expiration?.Days && `delete objects after ${r.Expiration.Days} days`,
    r.AbortIncompleteMultipartUpload?.DaysAfterInitiation &&
      `abort unfinished uploads after ${r.AbortIncompleteMultipartUpload.DaysAfterInitiation} days`,
    r.Transitions?.length && `${r.Transitions.length} storage-class transition(s)`,
  ].filter(Boolean).join(', ') || 'see dashboard';
  return `  ${r.ID ?? '(no name)'}  [${r.Status}]  prefix ${prefix}: ${what}`;
};

console.log(`\nBucket: ${R2_BUCKET}`);
console.log(`\nCurrent rules (${existing.length}):`);
console.log(existing.length ? existing.map(describe).join('\n') : '  none');
console.log(`\nRules after saving (${rules.length}):`);
console.log(rules.map(describe).join('\n'));

if (!process.argv.includes('--yes')) {
  console.log('\nNothing saved. Add --yes to save these rules.');
  process.exit(0);
}

try {
  await r2.send(new PutBucketLifecycleConfigurationCommand({ Bucket: R2_BUCKET, LifecycleConfiguration: { Rules: rules } }));
} catch (e) {
  explainAccess(e);
}
console.log('\nSaved. Files under trash/ are deleted 30 days after they were moved there.');
