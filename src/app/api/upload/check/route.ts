import { NextRequest, NextResponse } from 'next/server';

import { getPublicUrl } from '@/lib/r2';
import { checkRequest, type CheckResponse } from '@/lib/uploadContract';
import { findConflicts, freeName, takenNames } from '@/lib/uploadRules';
import { listForChecks, readRequest } from '@/lib/uploadServer';

/** "Already posted?" for a batch, before any bytes are sent. Read-only. */
export async function POST(req: NextRequest) {
  const { data, response } = await readRequest(req, checkRequest);
  if (!data) return response;

  const existing = await listForChecks();
  // Names suggested earlier in the batch are spoken for too.
  const taken = takenNames(existing);
  const files = data.files.map((file) => {
    const { nameRow, renamedRow, sameShot } = findConflicts(existing, file);
    const holder = nameRow ?? renamedRow;
    const suggested = freeName(file.friendly_name, taken);
    taken.add(suggested);
    const matches = sameShot.length ? sameShot : holder ? [holder] : [];
    return {
      friendly_name: file.friendly_name,
      result: sameShot.length ? ('same_shot' as const) : holder ? ('name_taken' as const) : ('new' as const),
      suggested_name: suggested,
      matches: matches.map((p) => ({
        friendly_name: p.friendly_name,
        status: p.status,
        caption: p.caption,
        thumb_url: getPublicUrl(p.thumb_name),
      })),
    };
  });

  return NextResponse.json({ ok: true, files } satisfies CheckResponse);
}
