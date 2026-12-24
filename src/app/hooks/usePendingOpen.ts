'use client';

import { useCallback, useEffect, useRef, useTransition } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Pushes a photo's page and, until it arrives, marks the thumbnail tapped (data-pending,
 * styled as a skeleton in globals.css). A route skeleton would cover the thumbnail the
 * photo is about to grow out of.
 */
export function usePendingOpen() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const tapped = useRef<Element | null>(null);

  useEffect(() => {
    const el = tapped.current;
    if (!pending || !el) return;
    el.setAttribute('data-pending', 'true');
    return () => el.removeAttribute('data-pending');
  }, [pending]);

  return useCallback(
    // scroll: whether to start the new page at its top, rather than keep the place.
    (href: string, el: Element, scroll = false) => {
      tapped.current = el;
      startTransition(() => router.push(href, { scroll }));
    },
    [router],
  );
}
