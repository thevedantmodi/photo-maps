// An upload that is never processed, or fails before its row is saved, leaves the original
// (GPS and all) in R2. The admin lists these so they can be deleted by hand.
export const STRAY_PREFIX = 'originals/';
/** Younger than this may still be uploading. */
export const STRAY_MIN_AGE_MS = 60 * 60 * 1000;

export interface Stray {
  key: string;
  size: number;
  last_modified: string;
}
