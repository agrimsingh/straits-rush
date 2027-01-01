/** Full-bleed stage behind the menus, with distinct moves for entering, browsing and confirming. */
import { assetImageUrl } from '../../core/assets-io';
import { phoneArt } from '../../phone/menus/art';
import { freeTree, ImageShelf, onMenuRelease } from '../../phone/menus/release';
import { isPhone } from '../../phone/mode';
import { coursePhotos, loadCourses } from '../brand/courseArt';
import { h } from '../core/dom';
import type { Ui } from '../core/types';
import manifest from './plates.json';

/** `look` picks a grade: 'golden', 'dusk', 'night', 'garage' or 'course'. Daylight is the default. */
export interface PlateInfo { file: string; place: string; x: number; z: number; time: number; look?: string; /** Which set of road cut-outs matches this clean plate. */ light?: 'day' | 'night' | 'water'; /** Flip the road cut-out to face the other way. */ mirror?: boolean; /** Bright daylight: the menus keep their shade off the sky. */ sun?: boolean }
interface Manifest { plates: Record<string, PlateInfo>; crop: number[]; combos: Record<string, string[]>; reactions: string[]; hero?: string[]; heroCrop?: number[]; /** Patches are transparent cut-outs. */ cutout?: boolean; /** Crop of the road cut-outs. */ roadCrop?: number[]; /** File prefix of the road cut-outs. */ roadSet?: string; /** Prefixes that replace `roadSet` for one light. */ roadSets?: Partial<Record<NonNullable<PlateInfo['light']>, string>> }
export const M = manifest as unknown as Manifest;
const BASE = '/__cursor/assets/ui/impact/';
export const url = (f: string) => (isPhone() ? phoneArt(BASE + f) : BASE + f);
export const plate = (id: string): PlateInfo | undefined => M.plates[id];
export const hasCombo = (r: string, k: string) => !!M.combos[r]?.includes(k);

const loaded = new Map<string, Promise<boolean>>();
let shelf: ImageShelf | null = null;
const discard = (e: Element) => { if (isPhone()) freeTree(e); e.remove(); };
export function preload(src: string) {
  if (isPhone()) {
    if (!shelf) { const s = (shelf = new ImageShelf((u, i) => assetImageUrl(u, i).then(() => true))); onMenuRelease(() => s.clear()); }
    return shelf.get(src).done;
  }
  let p = loaded.get(src);
  if (!p) { const i = new Image(); p = assetImageUrl(src, i).then(() => true, () => false); loaded.set(src, p); }
  return p;
}

export interface Frame { key: string; src: string; patch?: string; x?: number; z?: number; look?: string; /** Tried when this frame's images are missing. */ fallback?: () => Frame | null | Promise<Frame | null> }
/** `in`/`out` change screens, `left`/`right` browse, `swap` trades the kart in place, `react` changes pose, `cut` skips motion. */
export type Move = 'left' | 'right' | 'in' | 'out' | 'fade' | 'swap' | 'react' | 'cut';

export async function courseFrame(ui: Ui, id: string): Promise<Frame | null> {
  const t = ui.catalog.track(id); if (!t) return null;
  await loadCourses(ui);
  const c = coursePhotos(t, true)[0];
  if (c && plate('course-' + id)?.sun) sunny.add(c.src);
  return c ? { key: id, src: c.src, x: t.start.x, z: t.start.z } : null;
}
export function frameOf(id: string, patch?: string): Frame | null {
  const p = plate(id); return p ? { key: id + (patch ?? ''), src: url(p.file), patch: patch && url(patch), x: p.x, z: p.z, look: p.look } : null;
}
const roadPrefix = (light: PlateInfo['light'] = 'day') => `${M.roadSets?.[light] ?? M.roadSet ?? 'road'}-`;
const roadPrefixes = [...new Set([M.roadSet ?? 'road', ...Object.values(M.roadSets ?? {})])].map((s) => url(s + '-'));
const sunny = new Set(Object.values(M.plates).filter((p) => p.sun).map((p) => url(p.file)));
const mirrored = new Set(Object.values(M.plates).filter((p) => p.mirror).map((p) => url(p.file)));
/**
 * The action plate of a course, falling back to its preview photo. With `who`, that driver and kart
 * ride on a clean plate of the course; a combination without a cut-out gets the clean plate alone.
 */
export function courseShot(ui: Ui, id: string, who?: { racerId: string; kartId: string }): Frame | Promise<Frame | null> {
  const f = frameOf('course-' + id);
  const plain: Frame | null = f && { ...f, fallback: () => courseFrame(ui, id) };
  const back = () => plain ?? courseFrame(ui, id);
  const road = who && plate('road-' + id), clean = road && frameOf('road-' + id);
  if (!who || !road || !clean) return back();
  const empty: Frame = { ...clean, fallback: back };
  if (!M.roadCrop || !hasCombo(who.racerId, who.kartId)) return empty;
  const cut = frameOf('road-' + id, `${roadPrefix(road.light)}${road.light ?? 'day'}.${who.racerId}.${who.kartId}.webp`)!;
  return { ...cut, fallback: () => empty };
}
/** A driver seated in a kart on the garage set. Null when that combination was not captured. */
export function comboFrame(r: string, k: string, react = false): Frame | null {
  if (!hasCombo(r, k)) return null;
  return frameOf('racer-' + r, react && M.reactions.includes(`${r}.${k}`) ? `${r}.${k}.react.webp` : `${r}.${k}.webp`);
}
/** Clock time of a plate, such as '19:30'. */
export function clock(t: number) { const m = Math.round(t * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }

const SNAP = 'cubic-bezier(.1,.9,.2,1)', GLIDE = 'cubic-bezier(.16,.8,.24,1)', SWEEP = 'cubic-bezier(.45,0,.15,1)';
// Photos and karts stay sharp and rigid in motion: no blur, skew, squash or overshoot.
const SLANT = 8;
/** Slanted band between two horizontal positions, in percent of the stage. */
const band = (a: number, b: number) => `polygon(${a + SLANT}% 0, ${b + SLANT}% 0, ${b - SLANT}% 100%, ${a - SLANT}% 100%)`;
const nudge = (el: Element, from: string, to: string, o: KeyframeAnimationOptions) => el.animate([{ transform: from }, { transform: to }], { ...o, composite: 'add' });

export class Stage {
  private wipe = [h('i.im-wipe'), h('i.im-wipe.is-alt')];
  private grade = h('i.im-grade');
  el = h('div.im-stage', null, this.grade, ...this.wipe);
  private cur: { f: Frame; el: HTMLElement } | null = null;
  private want = '';
  private token = {};
  constructor(private ui: Ui) {}
  private get calm() { return this.ui.settings.value.reducedMotion; }
  /** Key of the frame on stage. */
  get current() { return this.cur?.f.key ?? ''; }

  /** Resolves true when the frame is showing. A missing frame leaves the previous one up. */
  async show(f: Frame | null | Promise<Frame | null>, move: Move = 'fade'): Promise<boolean> {
    const token = (this.token = {});
    const first = await f;
    if (token !== this.token || !first) return false;
    let fr: Frame = first;
    if (fr.key === this.want) { if (this.held && fr.key === this.current) this.settle(); return true; }
    for (;;) {
      this.want = fr.key;
      const ok = (await Promise.all([preload(fr.src), fr.patch ? preload(fr.patch) : true])).every(Boolean);
      if (token !== this.token) { if (this.want === fr.key) this.want = this.current; return false; }
      if (ok) break;
      const next: Frame | null = (await fr.fallback?.()) ?? null;
      if (token !== this.token) return false;
      if (!next) { this.want = this.current; return false; }
      fr = next;
    }
    // Road cut-outs and their mirroring are recognised by file name, so a copied frame keeps them fixed to the ground.
    const key = fr.key, road = !!M.roadCrop && roadPrefixes.some((s) => fr.patch?.startsWith(s)), hero = M.hero?.some((id) => key.startsWith(id)), [cx, cy, cw, ch] = road && M.roadCrop ? M.roadCrop : hero && M.heroCrop ? M.heroCrop : M.crop;
    const cut = !!(M.cutout && fr.patch) && !road;
    const patch = fr.patch ? h('img.im-patch', { src: fr.patch, alt: '', style: `left:${cx / 19.2}%;top:${cy / 10.8}%;width:${cw / 19.2}%;height:${ch / 10.8}%${road && mirrored.has(fr.src) ? ';scale:-1 1' : ''}` }) : null;
    const prev = this.cur, same = !!prev && prev.f.src === fr.src;
    const dx = move === 'right' ? 1 : move === 'left' ? -1 : 0;

    if (prev && same && cut && patch && prev.f.patch) {
      await patch.decode().catch(() => {});
      if (token !== this.token) { if (this.want === key) this.want = this.current; return false; }
      if (this.held) this.settle();
      const host = prev.el.firstElementChild!, still = this.calm || move === 'react' || move === 'fade', d = dx || 1;
      // The incoming kart is opaque from the first frame and covers the outgoing one, which leaves behind it.
      const olds = [...host.querySelectorAll<HTMLElement>('.im-patch')];
      olds.forEach((old, i) => {
        if (still || i < olds.length - 1) { discard(old); return; }
        old.getAnimations().forEach((x) => x.cancel());
        const o = old.animate([{ opacity: 1, transform: 'none' }, { opacity: 1, offset: 0.3 }, { opacity: 0, transform: `translateX(${d * -8}%)` }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
        o.onfinish = () => discard(old);
      });
      host.appendChild(patch); prev.f = fr;
      if (!still) patch.animate([{ transform: `translateX(${d * (move === 'swap' ? 5 : 10)}%)` }, { transform: 'none' }], { duration: 280, easing: GLIDE });
      return true;
    }

    const inner = h('div.im-drift', null, h('img', { src: fr.src, alt: '' }), patch);
    const el = h(road ? 'div.im-frame.is-road' : cut ? 'div.im-frame.is-cut' : hero ? 'div.im-frame.is-hero' : fr.patch ? 'div.im-frame.is-lift' : 'div.im-frame', { 'data-look': fr.look }, inner);
    if (sunny.has(fr.src)) el.classList.add('is-sun');
    this.cur = { f: fr, el }; this.held = null;
    this.el.dataset.look = fr.look ?? 'day';
    this.el.insertBefore(el, this.grade);
    if (move === 'cut') { for (const e of this.el.querySelectorAll('.im-frame')) if (e !== el) discard(e); return true; }
    if (this.calm) { if (prev) discard(prev.el); return true; }
    if (isPhone()) {
      // One short fade: no clip-path wipe or zoom over a full-screen picture.
      for (const e of this.el.querySelectorAll('.im-frame')) if (e !== el && e !== prev?.el) discard(e);
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
      if (prev) setTimeout(() => discard(prev.el), 190);
      return true;
    }
    if (cut && patch && (move === 'in' || move === 'out')) patch.animate([{ transform: 'translateX(16%)' }, { transform: 'none' }], { duration: 380, easing: GLIDE });
    if (!prev) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); return true; }
    if (same) { const a = prev.el.firstElementChild!.getAnimations()[0], b = inner.getAnimations()[0]; if (a && b) b.currentTime = a.currentTime; }
    let D = 160;
    if (same || move === 'fade' || move === 'swap' || move === 'react') {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: D });
    } else {
      // An opaque slanted shutter: quick and plain when browsing, led by two stripes between screens.
      const dir = dx || (move === 'out' ? -1 : 1), from = dir > 0 ? 114 : -14, to = dir > 0 ? -20 : 120;
      const open = (x: number) => (dir > 0 ? band(x, 160) : band(-60, x));
      D = dx ? 260 : 360;
      const o = { duration: D, easing: dx ? GLIDE : SWEEP };
      el.animate([{ clipPath: open(from) }, { clipPath: open(to) }], o);
      nudge(inner, `translateX(${dir * 2.5}%) scale(1.06)`, 'none', { duration: D + 80, easing: GLIDE });
      nudge(prev.el.firstElementChild!, 'none', `translateX(${dir * -2.5}%) scale(1.06)`, { ...o, fill: 'forwards' });
      const stripes = dx ? [[0, 0.6]] : [[0, 3.2], [3.2, 4.8]];
      this.wipe.forEach((w, i) => {
        w.getAnimations().forEach((x) => x.cancel());
        const k = stripes[i]; if (!k) return;
        const at = (x: number) => (dir > 0 ? band(x - k[1], x - k[0] + 0.1) : band(x + k[0] - 0.1, x + k[1]));
        w.animate([{ clipPath: at(from) }, { clipPath: at(to) }], o);
      });
    }
    setTimeout(() => prev.el.remove(), D + 30);
    return true;
  }
  /** Empty the stage, leaving its plain ground. */
  clear() { this.token = {}; this.want = ''; this.cur = null; this.el.querySelectorAll('.im-frame').forEach(discard); delete this.el.dataset.look; }
  private held: Animation | null = null;
  /** Ease back out of a held push or kick. */
  private settle() {
    if (!this.cur || !this.held) return;
    const from = getComputedStyle(this.cur.el).transform;
    this.release();
    if (!this.calm) this.cur.el.animate([{ transform: from, transformOrigin: '65% 55%' }, { transform: 'none', transformOrigin: '65% 55%' }], { duration: 320, easing: GLIDE });
  }
  push() { if (this.calm || isPhone()) return; this.held = this.cur?.el.animate([{ transform: 'none', transformOrigin: '65% 55%' }, { transform: 'scale(1.12)', transformOrigin: '65% 55%' }], { duration: 300, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'forwards' }) ?? null; }
  kick() { if (this.calm || isPhone()) return; this.held = this.cur?.el.animate([{ transform: 'none', transformOrigin: '65% 55%' }, { transform: 'scale(1.08)', transformOrigin: '65% 55%' }], { duration: 260, easing: SNAP, fill: 'forwards' }) ?? null; }
  /** A short confirmation punch that settles back. */
  bump() {
    if (this.calm || !this.cur || isPhone()) return;
    this.cur.el.animate([{ transform: 'scale(1.04)', transformOrigin: '65% 55%' }, { transform: 'none', transformOrigin: '65% 55%' }], { duration: 280, easing: SNAP });
  }
  release() { this.held = null; this.cur?.el.getAnimations().forEach((a) => a.cancel()); }
}
export const stageOf = (ui: Ui) => ui.ext<Stage>('impact')!;
