// What the server decides about an upload, kept free of the database so it can be tested.
import { hash8, MAX_SLUG, slugifyText } from './uploadContract';

export interface ExistingPhoto {
  friendly_name: string;
  original_name: string;
  /** Names it was published under before: still its own (old links redirect there). */
  previous_names?: readonly string[];
}

export function findConflicts<P extends ExistingPhoto>(
  existing: readonly P[],
  file: { friendly_name: string; original_name: string },
) {
  const hash = hash8(file.original_name);
  const nameRow = existing.find((p) => p.friendly_name === file.friendly_name) ?? null;
  return {
    nameRow,
    /** The photo renamed away from this name. It can't be replaced under it, only avoided. */
    renamedRow: nameRow ? null : (existing.find((p) => p.previous_names?.includes(file.friendly_name)) ?? null),
    sameShot: hash ? existing.filter((p) => hash8(p.original_name) === hash) : [],
  };
}

/** Why this upload must not go ahead without the user choosing, or null. */
export function refusal(
  conflicts: ReturnType<typeof findConflicts>,
  choice: { if_exists: 'fail' | 'replace'; if_same_shot: 'fail' | 'allow' },
): 'exists' | 'same_shot' | null {
  if (conflicts.renamedRow) return 'exists';
  if (conflicts.nameRow && choice.if_exists === 'fail') return 'exists';
  if (conflicts.sameShot.length > 0 && choice.if_same_shot === 'fail') return 'same_shot';
  return null;
}

/** Every name a new photo may not use. */
export function takenNames(existing: readonly ExistingPhoto[]): Set<string> {
  return new Set(existing.flatMap((p) => [p.friendly_name, ...(p.previous_names ?? [])]));
}

/**
 * The old names to keep after a rename. A draft's name was never public, so only a
 * published one is remembered; going back to an earlier name takes it off the list.
 */
export function namesAfterRename(
  photo: { friendly_name: string; previous_names: readonly string[]; status: string },
  name: string,
): string[] {
  const kept = photo.previous_names.filter((n) => n !== name);
  return photo.status === 'published' ? [...kept, photo.friendly_name] : kept;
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

function text(value: unknown): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  const s = typeof v === 'object' && v !== null ? (v as { value?: unknown }).value : v;
  return typeof s === 'string' && s.trim() ? s.trim() : null;
}

/** The slug from the file's Title (Lightroom's Metadata panel), or null if it gives none. */
export function titleSlug(exif: Record<string, unknown> | null | undefined): string | null {
  return slugifyText(text(exif?.title) ?? '') || null;
}

/**
 * Whether the file itself says all a published photo needs: title, caption, alt text,
 * location and date. A token upload of such a file is published; the rest stay drafts.
 */
export function isComplete(
  exif: Record<string, unknown> | null | undefined,
  has: { location: boolean; date: boolean },
): boolean {
  const { caption, alt_text } = fileText(exif);
  return !!(titleSlug(exif) && caption && alt_text && has.location && has.date);
}

/**
 * Caption and alt text stored in the file (Lightroom's Metadata panel), as exifr returns
 * them: XMP values may be a plain string or {lang, value}.
 */
export function fileText(exif: Record<string, unknown> | null | undefined) {
  return {
    caption: text(exif?.description) ?? text(exif?.Caption),
    alt_text: text(exif?.AltTextAccessibility),
  };
}
