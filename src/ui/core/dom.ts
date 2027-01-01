/** Tiny DOM helpers and formatters. */
import { setImageSrc } from '../../core/assets-io';

type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, any> | null | undefined;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K | `${K}.${string}`, attrs?: Attrs, ...kids: Child[]): HTMLElementTagNameMap[K];
export function h(tag: string, attrs?: Attrs, ...kids: Child[]): HTMLElement;
export function h(tag: string, attrs?: Attrs, ...kids: Child[]): HTMLElement {
  const dot = tag.indexOf('.');
  const el = document.createElement(dot < 0 ? tag : tag.slice(0, dot) || 'div');
  if (dot >= 0) el.className = tag.slice(dot + 1).split('.').join(' ');
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class' || k === 'className') el.className = (el.className ? el.className + ' ' : '') + v;
    else if (k === 'style') { if (typeof v === 'string') el.style.cssText = v; else for (const [p, x] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, String(x)) : ((el.style as any)[p] = x); }
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = String(v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'src' && typeof v === 'string' && el.tagName === 'IMG') setImageSrc(el, v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, kids);
  return el;
}
export function append(el: Node, kids: Child[]) {
  for (const c of kids) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c); else el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
  return el;
}
/** Element from an HTML/SVG string. */
export function frag(html: string): SVGElement & HTMLElement { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as any; }
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Setters that skip redundant DOM writes. */
export function text(el: Element, v: string | number) { const s = String(v); if (el.textContent !== s) el.textContent = s; }
export function toggle(el: Element, cls: string, on: boolean) { if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on); }
export function show(el: HTMLElement, on: boolean) { const d = on ? '' : 'none'; if (el.style.display !== d) el.style.display = d; }
export function attr(el: Element, k: string, v: string) { if (el.getAttribute(k) !== v) el.setAttribute(k, v); }

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
/** 1:23.456 */
export function fmtTime(sec: number | null | undefined, digits = 3): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '--:--.' + '-'.repeat(digits);
  const unit = 10 ** digits, t = Math.round(Math.max(0, sec) * unit);
  const m = Math.floor(t / (60 * unit)), s = Math.floor(t / unit) % 60;
  return `${m}:${pad(s)}` + (digits ? '.' + pad(t % unit, digits) : '');
}
export const fmtDelta = (d: number, digits = 2) => `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(digits)}`;
export function suffix(n: number) { const t = n % 100; if (t >= 11 && t <= 13) return 'th'; return ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'; }
export const ordinal = (n: number) => `${n}${suffix(n)}`;
export const fmtDist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);
export function timeLabel(h?: number) { if (h === undefined) return ''; return h < 5.5 || h >= 20 ? 'Night' : h < 8 ? 'Dawn' : h < 11 ? 'Morning' : h < 14 ? 'Midday' : h < 17.5 ? 'Afternoon' : h < 19 ? 'Golden hour' : 'Dusk'; }
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Fits world x/z points into a w×h box, north up. */
export function fitOutline(pts: { x: number; z: number }[], w: number, hh: number, margin = 8) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  if (!pts.length) { x0 = z0 = -1; x1 = z1 = 1; }
  const k = Math.min((w - 2 * margin) / Math.max(1, x1 - x0), (hh - 2 * margin) / Math.max(1, z1 - z0));
  const ox = w / 2 - ((x0 + x1) / 2) * k, oz = hh / 2 - ((z0 + z1) / 2) * k;
  return { scale: k, X: (x: number) => ox + x * k, Y: (z: number) => oz + z * k };
}
export function outlinePath(pts: { x: number; z: number }[], f: { X(x: number): number; Y(z: number): number }, closed = true) {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${f.X(p.x).toFixed(1)} ${f.Y(p.z).toFixed(1)}`).join('') + (closed && pts.length ? 'Z' : '');
}
