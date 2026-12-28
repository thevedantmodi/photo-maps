import { NextRequest, NextResponse } from 'next/server';

import { getUploadUrl } from '@/lib/r2';
import { originalKey, prepareRequest, UPLOAD_URL_SECONDS, type PrepareResponse } from '@/lib/uploadContract';
import { findConflicts, refusal } from '@/lib/uploadRules';
import { listForChecks, readRequest, uploadError } from '@/lib/uploadServer';

export async function POST(req: NextRequest) {
  const { data, response } = await readRequest(req, prepareRequest);
  if (!data) return response;

  const refused = refusal(findConflicts(await listForChecks(), data), data);
  if (refused === 'exists') return uploadError('exists', `"${data.friendly_name}" is already used.`);
  if (refused === 'same_shot') return uploadError('same_shot', 'This shot is already posted.');

  // The server picks the key, so a caller can't overwrite a thumbnail or share card.
  const key = originalKey(data.friendly_name, data.content_type);
  return NextResponse.json({
    upload_url: await getUploadUrl(key, data.content_type),
    key,
    expires_in: UPLOAD_URL_SECONDS,
  } satisfies PrepareResponse);
}
