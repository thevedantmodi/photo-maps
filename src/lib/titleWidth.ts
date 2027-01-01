/**
 * How wide a photo's title runs on one line, in ems, so globals.css can size it to fit
 * without waiting for the browser to measure it (the title would jump after loading).
 */

// Advance widths in thousandths of an em for ASCII 32 to 126: for each character, the wider
// of Arial Bold (which Helvetica matches) and Geist Bold, as the face depends on the device.
// prettier-ignore
const WIDTHS = [
  278, 333, 474, 589, 670, 889, 722, 238, 333, 333, 422, 584, 278, 417, 278, 522,
  693, 556, 653, 650, 656, 671, 627, 556, 664, 631, 333, 333, 584, 584, 584, 611,
  975, 730, 722, 734, 722, 667, 611, 778, 722, 300, 627, 722, 611, 915, 750, 778,
  672, 778, 722, 681, 611, 722, 730, 1015, 688, 667, 611, 390, 501, 390, 584, 561,
  333, 594, 634, 598, 634, 605, 447, 634, 611, 281, 331, 647, 313, 900, 611, 618,
  634, 634, 425, 570, 445, 611, 609, 849, 650, 586, 583, 408, 294, 408, 584,
];

// Helvetica Neue Bold runs a little wider than Helvetica in places.
const MARGIN = 1.02;

export function titleWidth(title: string): number {
  let sum = 0;
  // Accents come off first: é is as wide as e. Anything else unknown counts as a full em.
  for (const ch of title.normalize('NFD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')) {
    sum += WIDTHS[ch.codePointAt(0)! - 32] ?? 1000;
  }
  return Math.ceil((sum / 1000) * MARGIN * 100) / 100;
}
