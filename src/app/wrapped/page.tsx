import { notFound, redirect } from 'next/navigation';

import { wrappedYears } from '@/lib/wrappedDates';

export const dynamic = 'force-dynamic';

/** /wrapped goes to the newest year whose story is open. */
export default function WrappedIndex() {
  const [latest] = wrappedYears();
  if (latest === undefined) notFound();
  redirect(`/wrapped/${latest}`);
}
