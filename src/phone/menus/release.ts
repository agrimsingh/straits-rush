/** Letting go of menu images, canvases and caches. Imports nothing, so any UI module may use it. */

/** `loading`: a race starts loading behind the loading screen. `closed`: no menu is left on screen. */
export type ReleaseWhen = 'loading' | 'closed';
type Releaser = (when: ReleaseWhen) => void;
const releasers = new Set<Releaser>();

/** Register a cache to empty whenever the menus give way to a race. */
export function onMenuRelease(fn: Releaser): () => void {
  releasers.add(fn);
  return () => { releasers.delete(fn); };
}

export function releaseMenus(when: ReleaseWhen = 'closed') {
  for (const fn of releasers) try { fn(when); } catch (e) { console.warn('[menus] release', e); }
}

/** Drop the pixels behind an image element that will not be shown again. */
export function freeImage(img: HTMLImageElement) {
  img.onload = img.onerror = null;
  img.removeAttribute('srcset');
  img.removeAttribute('src');
}

export function freeCanvas(c: { width: number; height: number }) { c.width = c.height = 0; }

/** Free every image and canvas inside a subtree that has left the page for good. */
export function freeTree(root: ParentNode) {
  for (const img of root.querySelectorAll('img')) freeImage(img);
  for (const c of root.querySelectorAll('canvas')) freeCanvas(c);
}

export interface Held { img: HTMLImageElement | null; done: Promise<boolean>; ok?: boolean }

/**
 * A few recently decoded images, so the element that shows one next finds it ready.
 * Outcomes outlive the pixels: a known image answers at once.
 */
export class ImageShelf {
  private held = new Map<string, Held>();
  private known = new Map<string, boolean>();
  constructor(private load: (src: string, img: HTMLImageElement) => Promise<boolean>, private max = 6) {}

  get size() { return this.held.size; }

  get(src: string): Held {
    const hit = this.held.get(src);
    if (hit) { this.held.delete(src); this.held.set(src, hit); return hit; }
    const was = this.known.get(src);
    if (was !== undefined) return { img: null, ok: was, done: Promise.resolve(was) };
    const img = new Image();
    const e: Held = { img, done: Promise.resolve(false) };
    e.done = this.load(src, img).catch(() => false).then((ok) => {
      e.ok = ok; this.known.set(src, ok);
      if (this.held.get(src) !== e) { this.drop(e); return ok; }
      if (!ok) { this.held.delete(src); this.drop(e); }
      this.trim();
      return ok;
    });
    this.held.set(src, e);
    return e;
  }

  private trim() {
    for (const [k, e] of this.held) {
      if (this.held.size <= this.max) break;
      if (e.ok === undefined) continue;
      this.held.delete(k); this.drop(e);
    }
  }
  private drop(e: Held) { if (e.img) freeImage(e.img); e.img = null; }

  clear() {
    // Loads under way still answer their callers, then let go.
    for (const e of this.held.values()) if (e.ok !== undefined) this.drop(e);
    this.held.clear();
  }
}
