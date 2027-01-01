/** Browser and device detection from the navigator alone. Safe to import before the engine loads. */

export interface NavLike {
  userAgent?: string;
  vendor?: string;
  maxTouchPoints?: number;
  userAgentData?: { mobile?: boolean; platform?: string };
}

const nav = (): NavLike => (typeof navigator === 'undefined' ? {} : (navigator as NavLike));

/** iPhone, iPod or iPad, including iPads that present themselves as a Mac. */
export function isIos(n: NavLike = nav()): boolean {
  const ua = n.userAgent ?? '';
  return /\b(iPhone|iPad|iPod)\b/i.test(ua) || (/Macintosh/i.test(ua) && (n.maxTouchPoints ?? 0) > 1);
}

/** The one place that decides whether this is a phone or tablet. */
export function isMobileDevice(n: NavLike = nav()): boolean {
  const ua = n.userAgent ?? '', hints = n.userAgentData;
  // Windows laptops and Chromebooks in desktop mode often have touch screens.
  if (/\b(Windows NT|CrOS)\b|\(PC; OpenHarmony/i.test(ua)) return false;
  if (isIos(n) || /\b(Android|(Open)?Harmony(OS)?|Mobi(le)?|Silk|Kindle|Windows Phone)\b/i.test(ua)) return true;
  // Android tablets ask for desktop sites by default; the client hints may still name the system.
  return !!hints?.mobile || /android/i.test(hints?.platform ?? '');
}

/** Safari and every browser on iOS. */
export function isWebKit(n: NavLike = nav()): boolean {
  if (isIos(n)) return true;
  const ua = n.userAgent ?? '';
  if (/Apple/i.test(n.vendor ?? '')) return true;
  return /AppleWebKit/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/i.test(ua);
}
