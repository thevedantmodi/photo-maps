// What the server decides about an upload, kept free of the database so it can be tested.
import { hash8, MAX_SLUG } from './uploadContract';

export interface ExistingPhoto {
  friendly_name: string;
  original_name: string;
}

export function findConflicts<P extends ExistingPhoto>(
  existing: readonly P[],
  file: { friendly_name: string; original_name: string },
) {
  const hash = hash8(file.original_name);
  return {
    nameRow: existing.find((p) => p.friendly_name === file.friendly_name) ?? null,
    sameShot: hash ? existing.filter((p) => hash8(p.original_name) === hash) : [],
  };
}

/** Why this upload must not go ahead without the user choosing, or null. */
export function refusal(
  conflicts: ReturnType<typeof findConflicts>,
  choice: { if_exists: 'fail' | 'replace'; if_same_shot: 'fail' | 'allow' },
): 'exists' | 'same_shot' | null {
  if (conflicts.nameRow && choice.if_exists === 'fail') return 'exists';
  if (conflicts.sameShot.length > 0 && choice.if_same_shot === 'fail') return 'same_shot';
  return null;
}

/** `name` if it is free, else name-2, name-3, … within the slug length limit. */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  for (let i = 2; ; i++) {
    const suffix = `-${i}`;
    const candidate = name.slice(0, MAX_SLUG - suffix.length).replace(/-$/, '') + suffix;
    if (!taken.has(candidate)) return candidate;
  }
}

/** For a replace: the old value when it is the same shot, else the new file's first. */
export function mergeOnReplace<T>(sameShot: boolean, existing: T | null, fromFile: T | null): T | null {
  return sameShot ? (existing ?? fromFile) : (fromFile ?? existing);
}

/**
 * Caption and alt text stored in the file (Lightroom's Metadata panel), as exifr returns
 * them: XMP values may be a plain string or {lang, value}.
 */
export function fileText(exif: Record<string, unknown> | null | undefined) {
  const text = (value: unknown): string | null => {
    const v = Array.isArray(value) ? value[0] : value;
    const s = typeof v === 'object' && v !== null ? (v as { value?: unknown }).value : v;
    return typeof s === 'string' && s.trim() ? s.trim() : null;
  };
  return {
    caption: text(exif?.description) ?? text(exif?.Caption),
    alt_text: text(exif?.AltTextAccessibility),
  };
}
