/** Pictures for the event screen: backdrop, thumbnails and the route map. */
import { phoneThumb } from '../../phone/menus/art';
import { isPhone } from '../../phone/mode';
import { courseOf } from '../brand/course';
import { coursePhotos, fetchPhoto, loadCourses, type CoursePhoto } from '../brand/courseArt';
import type { TrackInfo } from '../core/catalog';
import { fitOutline, h, outlinePath } from '../core/dom';
import type { Ui } from '../core/types';
import { courseShot, frameOf, M, plate, preload, url, type Frame } from './plates';

type XZ = { x: number; z: number };
const n1 = (v: number) => v.toFixed(1);
const closedOf = (t: TrackInfo) => t.layout !== 'sprint' && t.layout !== 'open';

function plateId(t: TrackInfo) { return frameOf('course-' + t.id) || !t.artId ? 'course-' + t.id : 'course-' + t.artId; }

export interface Backdrop { frame: Frame; shot: CoursePhoto }

export interface Driver { racerId: string; kartId: string }
const usable = async (f: Frame) => (await Promise.all([preload(f.src), f.patch ? preload(f.patch) : true])).every(Boolean);

/** Time and weather a frame was shot in, so the tint can follow later choices. */
async function shotOf(ui: Ui, f: Frame, t: TrackInfo): Promise<CoursePhoto> {
  const p = Object.values(M.plates).find((v) => url(v.file) === f.src);
  if (p) return { src: f.src, timeOfDay: p.time ?? (p.light === 'night' ? 21 : t.timeOfDay) };
  await loadCourses(ui);
  const c = coursePhotos(t, true).find((x) => x.src === f.src);
  return { ...c, src: f.src, timeOfDay: c?.timeOfDay ?? t.timeOfDay };
}

/** Where the cut-out kart sits in a road plate, as fractions of the image, for framing in CSS. */
export function aimAtKart(stage: HTMLElement) {
  const [x, y, w, h] = M.roadCrop ?? [0, 0, 1920, 1080];
  stage.style.setProperty('--kart-x', ((x + w / 2) / 1920).toFixed(3));
  stage.style.setProperty('--kart-y', ((y + h / 2) / 1080).toFixed(3));
  stage.style.setProperty('--kart-w', (w / 1920).toFixed(3));
}

/** Best available backdrop: the course shot with the chosen driver, then its preview, then the mode's plate. */
export async function backdropFor(ui: Ui, t: TrackInfo | undefined, mode: string, who?: Driver): Promise<Backdrop | null> {
  if (t) {
    const first = await courseShot(ui, plateId(t).slice('course-'.length), who);
    // Find the frame the stage will show, for the tint, and hand over the original with its fallbacks.
    for (let f = first; f; f = (await f.fallback?.()) ?? null) if (await usable(f)) return { frame: first!, shot: await shotOf(ui, f, t) };
    await loadCourses(ui);
    for (const c of coursePhotos(t, true)) if (await preload(c.src)) return { frame: { key: t.id, src: c.src, x: t.start.x, z: t.start.z }, shot: { ...c, timeOfDay: c.timeOfDay ?? t.timeOfDay } };
  }
  for (const id of ['mode-' + mode, 'title']) {
    const f = frameOf(id);
    if (f && (await usable(f))) return { frame: f, shot: { src: f.src, timeOfDay: plate(id)?.time } };
  }
  return null;
}

const isNight = (v: number) => v >= 19.5 || v < 6;
/** Tint that lets one photograph follow a chosen time and weather. */
export function moodOf(shot: CoursePhoto | undefined, time?: number, weather?: string) {
  const was = shot?.timeOfDay;
  let sky = '';
  if (time !== undefined && was !== undefined) {
    if (isNight(time) && !isNight(was)) sky = 'night';
    else if (!isNight(time) && isNight(was)) sky = 'day';
    else if (time >= 17.5 && time < 19.5 && was < 17.5 && was >= 6) sky = 'dusk';
    else if (time >= 6 && time < 8 && was >= 8 && was < 19.5) sky = 'dawn';
  }
  const wet = weather && weather !== 'clear' && weather !== (shot?.weather ?? 'clear') ? (weather === 'rain' || weather === 'storm' ? 'rain' : 'grey') : '';
  return { sky, wet };
}

/** Course thumbnail. Without a photograph it shows the outline on asphalt. */
export function thumb(ui: Ui, t: TrackInfo | undefined) {
  const el = h('span.ev-thumb');
  if (!t) return el;
  const closed = closedOf(t);
  if (t.outline.length > 1) {
    const { pts } = courseOf(t, closed);
    el.innerHTML = `<svg viewBox="0 -4 160 124" aria-hidden="true"><path d="${outlinePath(pts, fitOutline(pts, 160, 90, 14), closed)}"/></svg>`;
  }
  void (async () => {
    const tries: string[] = [];
    const f = frameOf(plateId(t));
    if (f) tries.push(isPhone() ? phoneThumb(f.src) : f.src);
    const show = async (src: string) => {
      if (!(await fetchPhoto(src).done)) return false;
      el.replaceChildren(h('img', { src, alt: '', draggable: 'false', decoding: 'async' }));
      el.classList.add('has-photo');
      return true;
    };
    for (const s of tries) if (await show(s)) return;
    await loadCourses(ui);
    for (const c of coursePhotos(t, false)) if (await show(c.src)) return;
  })();
  return el;
}

let seq = 0;
/** Heavy route map with direction chevrons, water stretches and start and finish marks. */
export function routeMap(t: TrackInfo | undefined): HTMLElement | null {
  if (!t || t.outline.length < 2) return null;
  const closed = closedOf(t), { pts, wet } = courseOf(t, closed);
  if (pts.length < 2) return null;
  const W = 360, H = 300, f = fitOutline(pts, W, H, 26), d = outlinePath(pts, f, closed);
  const P = pts.map((p) => [f.X(p.x), f.Y(p.z)] as const);
  const ring = closed ? [...P, P[0]] : P;
  const run = [0];
  for (let i = 1; i < ring.length; i++) run.push(run[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
  const total = run[run.length - 1] || 1;
  const at = (k: number) => {
    const s = Math.max(0, Math.min(total, k * total));
    let i = 1; while (i < ring.length - 1 && run[i] < s) i++;
    const a = ring[i - 1], b = ring[i], u = (s - run[i - 1]) / Math.max(0.001, run[i] - run[i - 1]);
    return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u };
  };
  const place = (k: number) => {
    const p = at(k), a = at(Math.max(0, k - 0.012)), b = at(Math.min(1, k + 0.012));
    return `translate(${n1(p.x)} ${n1(p.y)}) rotate(${n1(Math.atan2(b.y - a.y, b.x - a.x) * 57.3)})`;
  };
  let water = '';
  for (let i = 0; i < pts.length; i++) {
    if (!wet[i]) continue;
    let j = i; while (j + 1 < pts.length && wet[j + 1]) j++;
    const seg: XZ[] = pts.slice(i, j + 2);
    if (closed && j === pts.length - 1) seg.push(pts[0]);
    if (seg.length > 1) water += outlinePath(seg, f, false);
    i = j;
  }
  const id = 'evchk' + ++seq;
  const bar = (k: number) => `<g transform="${place(k)}"><rect x="-7" y="-17" width="14" height="34" class="ev-m-bar"/><rect x="-5" y="-15" width="10" height="30" fill="url(#${id})"/></g>`;
  let marks = '';
  for (const k of [0.25, 0.5, 0.75]) marks += `<path class="ev-m-chev" transform="${place(k)}" d="M-3 -4.5L2 0L-3 4.5"/>`;
  const arrow = Math.min(0.2, 34 / total);
  const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]), x0 = Math.min(...xs) - 28, y0 = Math.min(...ys) - 28;
  const box = [x0, y0, Math.max(...xs) + 30 - x0, Math.max(...ys) + 32 - y0].map(n1).join(' ');
  const svg = `<svg viewBox="${box}" role="img" aria-label="Route map of ${t.name.replace(/[<>&"]/g, '')}">
<defs><pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="#F4F0E6"/><path d="M0 0h5v5H0zM5 5h5v5H5z" fill="#111"/></pattern></defs>
<path class="ev-m-shadow" d="${d}" transform="translate(4 7)"/>
<path class="ev-m-edge" d="${d}"/>
<path class="ev-m-line" d="${d}" pathLength="1"/>
${water ? `<path class="ev-m-water" d="${water}"/><path class="ev-m-ripple" d="${water}"/>` : ''}
<path class="ev-m-run" d="${d}" pathLength="1"/>
${marks}${bar(0)}${closed ? '' : bar(1)}
<path class="ev-m-start" transform="${place(arrow)}" d="M15 0L-11 -13L-5 0L-11 13z"/>
</svg>`;
  return h('div.ev-route', { html: svg });
}
