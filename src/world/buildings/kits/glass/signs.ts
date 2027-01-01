// Crown word marks. Layout depends only on the mapped footprint, so every LOD draws the same marks.
import { clamp } from '../../core/geom';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, frameBetween, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Hex, Vec2 } from '../../core/types';
import { estimateAspect } from '../../text/measure';
import type { T } from './common';
import { showSide } from './form';

/** Anchor tenants known for a skyline mark. */
const TENANTS: [RegExp, string, string][] = [
  [/Financial Centre Tower 3/i, 'DBS', '#ff3b30'],
  [/Singapore Land/i, 'SINGAPORELAND', '#f4f6ff'], [/^Maybank/i, 'Maybank', '#ffc21a'],
];
const GENERIC = /^(tower|towers|building|cent(re|er)|place|plaza|offices?|house|point|hotel|complex|south|north|east|west)$/i;
const off = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** Short word mark for a tower crown, from its tenant or its name. */
export function markOf(name: string, given: boolean): [string, string] | null {
  name = name.trim(); if (!name) return null;
  const k = TENANTS.find((q) => q[0].test(name));
  if (given) return name.length <= 22 ? [name, k?.[2] ?? '#f0f0ec'] : null;
  if (k) return [k[1], k[2]];
  if (/^\d|^(One|Six|The) |Road|Quay|Street|Link|Complex|Sands|Flyer|SkyPark|Financial/i.test(name)) return null;
  const w = name.split(',')[0].split(/\s+/), cut = w.findIndex((q) => GENERIC.test(q)), m = /^[A-Z]{2,6}$/.test(w[0]) ? w[0] : (cut > 0 ? w.slice(0, cut) : w).join(' ');
  return m.length > 1 && m.length <= 14 && cut !== 0 ? [m, /UOB|OCBC/.test(m) ? '#ff5a48' : '#f0f0ec'] : null;
}

/** Whether this part carries the tower's marks. */
export function signed(t: T): [string, Hex, boolean] | null {
  const { p, ctx, form } = t, given = ctx.b.override?.label !== undefined;
  if (form.mark && !given) return t.hero ? [form.mark, form.ink ?? '#f0f0ec', false] : null;
  if (t.podium || !(form.sign?.top ? t.part.top >= ctx.b.h - 0.5 && t.part.area > 300 : t.hero)) return null;
  if (!given && (ctx.b.h < 90 || form.plain || (t.rich && !form.ink && !TENANTS.some((q) => q[0].test(p.label))))) return null;
  const mark = markOf(p.label, given); if (!mark) return null;
  if (!given && !t.glow && !/^[A-Z]{2,6}$/.test(mark[0]) && t.seed % 3) return null;
  return [mark[0], form.ink ?? mark[1], given];
}

/** One flat board tangent to the footprint, facing `bearing`, for curved or faceted fronts. */
function tangent(poly: Vec2[], bearing: number, y: number, share: number): Frame {
  const a = (bearing * Math.PI) / 180, n: Vec2 = [Math.sin(a), -Math.cos(a)], r: Vec2 = [n[1], -n[0]];
  let front = -Infinity, lo = Infinity, hi = -Infinity;
  for (const q of poly) { const u = q[0] * r[0] + q[1] * r[1]; front = Math.max(front, q[0] * n[0] + q[1] * n[1]); lo = Math.min(lo, u); hi = Math.max(hi, u); }
  const c = (lo + hi) / 2, w = ((hi - lo) * share) / 2, P = (u: number): Vec2 => [r[0] * u + n[0] * front, r[1] * u + n[1] * front];
  return frameBetween(P(c - w), P(c + w), y);
}

/** `top` is the absolute height under which marks hang; it must not depend on the LOD. */
export function crownSigns(t: T, top: number) {
  const m = signed(t); if (!m) return;
  const { p, ctx, g, form, part } = t, [name, col, given] = m, o = form.sign ?? {}, gy = ctx.b.groundY;
  const y0 = part.onGround ? t.v0 : part.y0;
  if (top - y0 < 25) return;
  const short = name.length <= 5, h0 = o.h ?? (short ? clamp(ctx.b.h * 0.035, 3.5, 5.5) : clamp(ctx.b.h * 0.028, 3.5, 5));
  const aspect = estimateAspect(name, undefined, 'bold'), y = top - (o.drop ?? 0.8) + (o.lift ?? 0);
  const d = Math.max(form.spine?.[0][2] ? form.spine[0][2] + 0.2 : 0.8, Math.min(p.fins[1], 2) + 0.1, Math.min(p.ledge, 1.5) + 0.1, (form.ledge ?? 0) + 0.1, (form.lip ?? 0) + 0.1);
  let frames: Frame[];
  if (o.span) frames = (o.faces ?? [form.face ?? showSide(part.obb.c)]).map((b) => tangent(part.poly, b, y, o.span!));
  else {
    const face = form.face ?? showSide(part.obb.c), ok = part.edges.filter((e) => e.len > (form.ink ? 14 : 18) && gy + e.ctx.abut < y - h0 - 2);
    const es = o.faces ? o.faces.map((b) => ok.filter((e) => off(e.bearing, b) < 40).sort((a, c) => c.len - a.len)[0]).filter((e) => !!e)
      : ok.sort((a, c) => (t.rich ? off(a.bearing, face) - a.len - (off(c.bearing, face) - c.len) : c.len * (0.5 + c.rank) - a.len * (0.5 + a.rank))).slice(0, 3);
    // one mark per side, so neighbouring facets of a curved front don't repeat it
    const one: typeof es = []; for (const e of es) if (!one.some((q) => off(q.bearing, e.bearing) < 60)) one.push(e);
    frames = one.map((e) => frameOf(e, y));
  }
  for (const f of frames) {
    const pad = form.board ? h0 * 0.22 : 0, margin = o.span ? 0 : 1.5, w = Math.min((o.span || o.h ? f.len : f.len * (short ? 0.5 : 0.8)) - 2 * margin - 2 * pad, h0 * aspect), h = w / aspect;
    if (h < 2) continue;
    const at = o.at ?? (f.len - w < 10 || t.seed % 3 === 0 ? 0.5 : t.seed % 2 ? 0 : 1), inset = o.span ? pad : Math.max(margin, Math.min(3, (f.len - w) / 2));
    const s0 = inset + (f.len - 2 * inset - w) * at;
    if (form.board) {
      const b0 = s0 - pad * 1.6, b1 = s0 + w + pad * 1.6, dd = o.span ? 0.3 : d;
      // a solid frontispiece carries the board across a faceted front
      if (o.span) { g.surf('paint', form.capCol ?? p.wall); g.box(f, b0 - 1.2, -h - pad - 1, -6, b1 + 0.8, pad + 1.2, 0, F_FRONT | F_TOP | F_LEFT | F_RIGHT | F_BOTTOM); }
      g.surf({ mat: 'paint', color: form.board, glow: 0.6 });
      g.rect(f, b0, -h - pad, b1, pad, dd);
      g.sign(f, s0, -h, s0 + w, 0, dd + 0.08, { text: name, cutout: true, fg: col, glow: 0.05, face: 'bold' });
    } else g.sign(f, s0, -h, s0 + w, 0, d, { text: name, cutout: true, fg: col, glow: given ? 1.1 : 1, face: 'bold' });
  }
}
