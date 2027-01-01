// Ground-floor fronts the kit draws itself: traditional solid fronts and deep open shop interiors.
import { bevelBox, revealBox, sillLip } from '../../core/detail';
import { Rng, clamp, hexToRgb, mixHex, shadeHex } from '../../core/geom';
import { wallWithHoles } from '../../core/shapes';
import type { Opening } from '../../core/shapes';
import { at } from '../../core/sink';
import type { FontFace, Frame, Sink } from '../../core/sink';
import type { Frontage, Hex } from '../../core/types';
import type { BuildCtx } from '../../core/kit';
import { estimateAspect } from '../../text/measure';
import { laneGain } from '../../rooms/kits';
import { roomsLive } from '../../rooms/pin';
import { catOf, hanOnly, hasHan, hasTamil, signCopy, zoneAt } from '../storefronts/copy';
import type { SignCopy } from '../storefronts/copy';
import { TRADES, inventTrade, isFood } from '../storefronts/names';
import { shortName } from '../storefronts/signs';
import { across, archivolt, bar, boss, fv, hash, intrados, m, quadI, spandrel, wall } from './draw';
import type { Job } from './draw';
import { fitDepth, fitOf, furnish, isEatery, lookOf, shell, slotOf } from './fitout';
import type { Fit } from './fitout';
import { levelOf, liveOn, roomFor, roomPane } from './interiors';
import type { RoomName } from './interiors';
import { fill } from './props';
import { fanlight, keystone, majolica, sash, vent } from './ornament';
import { charOf } from './styles';
import { isQuiet } from './survey';
import type { Unit } from './styles';

export type FrontKind = 'solid' | 'hall';

/** Surveyed fronts stay open, as photographed. */
const kept = new Set<string>();

/** Which fronts the kit takes over from the shared storefront layer. */
export function ownKind(j: Job, f: Frontage, u: Unit): FrontKind | null {
  const x = j.part.p.x;
  if ((x.storefront && x.storefront !== 'auto') || f.kind === 'service' || f.kind === 'lobby') return null;
  const w = f.opening.to - f.opening.from;
  if (w < 2.8 || w > 8 || f.opening.top < 2.4 || j.ctx.frontages.length > 14) return null;
  if (f.kind === 'residence') return 'solid';
  if (u.house) kept.add(f.id);
  if (u.style === 'godown' || f.brand) return null;
  const ch = charOf(u.zone), roll = hash(f.seed, 71);
  const old = u.style === 'late' || u.style === 'transitional' || u.style === 'early';
  if (!u.row && f.kind === 'shop' && old && roll < ch.solid * (f.name ? 0.6 : 1.2)) return 'solid';
  return f.maxDepth >= 3.5 ? 'hall' : null;
}

const BOARDS: [Hex, Hex][] = [['#1e1c1a', '#f0cc78'], ['#7c2422', '#f6e2b0'], ['#24402f', '#f4eedc'], ['#ece8de', '#1a1a1a'], ['#22304a', '#f4ecd8'], ['#34201a', '#f0c868'], ['#d8a82e', '#3a100a'], ['#2e7a44', '#f2f0e8'], ['#a82a28', '#f4ece0'], ['#e4e0d6', '#a82a28'], ['#2a4a8a', '#f0d060'], ['#5a3a2a', '#f0e4cc'], ['#e8e6e0', '#2a5a3a'], ['#6a2a4a', '#f0e0c8']];
const EVENING = TRADES.filter((t) => (t.cat === 'bar' || t.cat === 'pub') && t.copy.face === 'condensed');
export interface Tenant { copy: SignCopy; fit: Fit; room: RoomName }
const tenants = new Map<string, Tenant>();

/** Survey record for a front on the street face of its house. */
export const seenAt = (ctx: BuildCtx, f: Frontage, u: Unit) => (u.house && !f.brand && (f.street === ctx.b.src.street || (u.row === 'quay' && f.street === 'Boat Quay')) ? u.house : undefined);

/** The business behind a front: the recorded one, or an invented trade that suits the district. */
export function tenantOf(ctx: BuildCtx, f: Frontage, u: Unit): Tenant {
  const key = `${f.id}|${f.seed}|${f.name}|${u.zone}|${u.style}|${u.house?.name ?? ''}|${u.house?.room ?? ''}|${roomsLive()}`;
  const lot = Math.floor((f.a[0] * f.t[0] + f.a[2] * f.t[1]) / 5.2) + 3000;
  let t = tenants.get(key); if (t) return t;
  if (tenants.size > 4000) tenants.clear();
  const S = seenAt(ctx, f, u);
  if (S?.name) {
    t = { copy: { main: S.name, sub: S.sub, lang: hasHan(S.name) ? 'zh' : null, generic: false, face: S.face ?? 'serif' }, fit: S.fit ?? 'office', room: roomFor(S.fit ?? 'office', `${S.name} ${S.sub ?? ''}`, lot, S.room, undefined, u.zone) };
    tenants.set(key, t);
    return t;
  }
  const r = new Rng(f.seed ^ 0x7e11), quay = u.style === 'riverside' || u.zone === 'quay' || u.zone === 'circular';
  const zone = zoneAt(ctx.b.src.district, f.a[0], f.a[2]);
  let copy = signCopy(f, zone, false, r), cat = catOf(f.category);
  if (!copy) {
    const tr = quay && r.chance(0.45) ? r.pick(EVENING) : inventTrade(zone ?? 'city', r, f.kind === 'food' || quay);
    copy = tr.copy; cat = tr.cat;
  }
  const food = f.kind === 'food' || isFood(cat) || (quay && !f.name);
  const text = `${copy.main} ${copy.sub ?? ''} ${f.cuisine ?? ''}`, fit = S?.fit ?? fitOf(cat, text, food, lot, quay);
  t = { copy, fit, room: roomFor(fit, text, lot, S?.room, S?.fit ? undefined : cat, u.zone) };
  tenants.set(key, t);
  return t;
}
export function nameOf(ctx: BuildCtx, f: Frontage, u: Unit): string {
  if (!f.name && !u.house?.name && hash(f.seed, 73) > 0.95) return '';
  return tenantOf(ctx, f, u).copy.main;
}
export const boardOf = (f: Frontage, u?: Unit) => (u?.house?.board && !f.brand ? u.house.board : BOARDS[(f.seed >>> 4) % BOARDS.length]);

const lum = (c: Hex) => { const [r, g, b] = hexToRgb(c); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };

/** Fitted lettering on a board. */
export function letters(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, fg: Hex, glow: number, face: FontFace = 'serif', sub?: string, far = false, keep = false) {
  let w = s1 - s0, h = h1 - h0; if (w < 0.2 || h < 0.1 || !text) return;
  let asp = clamp(estimateAspect(text, sub, face) * 1.04, 0.5, 30);
  if (!keep && !sub && !hasHan(text) && w / h < asp * 0.75 && face !== 'condensed') { face = 'condensed'; asp = clamp(estimateAspect(text, sub, face) * 1.04, 0.5, 30); }
  if (w / h > asp) w = h * asp; else h = Math.min(h, (w / asp) * (!sub && w / h < asp / 1.6 ? 2 : 1.1));
  const cx = (s0 + s1) / 2, cy = (h0 + h1) / 2;
  g.sign(f, cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, d, { text, sub, face, fg, glow, cutout: true, far });
}

/** Lettering laid on a canopy that falls from (h, 0) to (h - drop, depth). */
export function slopeLetters(g: Sink, f: Frame, s0: number, s1: number, h: number, depth: number, drop: number, text: string, fg: Hex, glow: number, face: FontFace) {
  const L = Math.hypot(depth, drop), v0 = g.vertexCount, cy = drop / L, cz = depth / L;
  letters(g, f, s0, L * 0.15, s1, L * 0.7, 0, text, fg, glow, face, undefined, false, true);
  const { pos, nrm } = g.raw();
  for (let v = v0; v < g.vertexCount; v++) {
    const t = (pos[v * 3 + 1] - f.y) / L, o = depth * (1 - t) + cy * 0.02;
    pos[v * 3] += f.nx * o; pos[v * 3 + 2] += f.nz * o; pos[v * 3 + 1] = f.y + h - drop * (1 - t) + cz * 0.02;
    nrm[v * 4] = f.nx * cy * 127; nrm[v * 4 + 1] = cz * 127; nrm[v * 4 + 2] = f.nz * cy * 127;
  }
}

export function board(j: Job, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, copy: SignCopy, fr: Frontage, on: boolean, u?: Unit) {
  const g = j.g, [bg, fg] = boardOf(fr, u), pale = lum(bg) > 0.5, h = h1 - h0;
  const face = copy.face ?? (fr.seed % 3 ? 'serif' : 'bold'), sub = h > 0.6 && j.q ? copy.sub : undefined;
  const lit = 0.55 + 0.65 * hash(fr.seed, 83);
  m(j, 'paint', bg, 1, on ? (pale ? 0.55 : 0.15) * lit : 0);
  if (j.q) g.box(f, s0, h0, d, s1, h1, d + 0.08, 45); else g.rect(f, s0, h0, s1, h1, d + 0.08);
  const glow = on ? (pale ? 0.1 : 1.3) * lit : 0, y0 = h0 + h * 0.09, y1 = h1 - h * 0.09, W = s1 - s0 - 0.2, th = y1 - y0;
  const one = estimateAspect(copy.main, undefined, face) * th;
  if (sub && copy.generic && one < W * 0.62) {
    // a short name shares one line with its category word, so both stay large
    const sh = th * 0.8, two = Math.min(W - one - 0.4, estimateAspect(sub, undefined, face) * sh), x = (s0 + s1 - one - 0.4 - two) / 2;
    letters(g, f, x, y0, x + one, y1, d + 0.1, copy.main, fg, glow, face);
    letters(g, f, x + one + 0.4, y0 + (th - sh) / 2, x + one + 0.4 + two, y1 - (th - sh) / 2, d + 0.1, sub, fg, glow, face);
  } else letters(g, f, s0 + 0.1, y0, s1 - 0.1, y1, d + 0.1, copy.main, fg, glow, face, copy.generic ? undefined : sub, !j.q);
  if (j.q > 1) { m(j, 'paint', mixHex(fg, bg, 0.4), 1, on ? 0.2 : 0); for (const y of [h0, h1 - 0.04]) g.rect(f, s0, y, s1, y + 0.04, d + 0.09); for (const x of [s0, s1 - 0.04]) g.rect(f, x, h0 + 0.04, x + 0.04, h1 - 0.04, d + 0.09); }
}

export function bladeText(copy: SignCopy) {
  const t = copy.vertical ?? shortName(copy);
  if (hasHan(t)) return [...hanOnly(t)].slice(0, 4).join('');
  if (hasTamil(t)) return '';
  const words = t.replace(/[^A-Za-z ]/g, '').split(' ').filter((w) => w.length >= 3 && w.length <= 6 && !/^(the|and|new|old|big|little|one|kedai|restoran)$/i.test(w));
  return (words[0] ?? '').toUpperCase();
}

/** Double-sided vertical blade sign projecting from the facade. */
export function bladeSign(j: Job, f: Frame, s: number, h0: number, H: number, text: string, fr: Frontage, on: boolean, u?: Unit) {
  const g = j.g, [bg, fg] = u?.house?.bladeC ?? boardOf(fr, u), pale = lum(bg) > 0.5, L = u?.house ? 0.68 : 0.7 + 0.2 * hash(fr.seed, 84), lit = 0.55 + 0.65 * hash(fr.seed, 85);
  m(j, 'metal', '#2c2c2c'); for (const y of [h0 + 0.2, h0 + H - 0.2]) g.box(f, s - 0.02, y, 0, s + 0.02, y + 0.04, 0.3, 4 | 8 | 32);
  m(j, 'paint', bg, 1, on ? (pale ? 0.7 : 0.35) * lit : 0); g.box(f, s - 0.06, h0, 0.28, s + 0.06, h0 + H, 0.28 + L, 47, 1);
  for (const dir of [1, -1] as const) {
    const a = across(f, s + dir * 0.06, 0.28, L, dir);
    g.sign(a, 0.07, h0 + 0.1, L - 0.07, h0 + H - 0.1, 0.02, { text, vertical: true, face: 'bold', fg, glow: on ? (pale ? 0.1 : 1.2) * lit : 0, cutout: true });
  }
}

const infill = (g: Sink, id: string, role: 'door' | 'glass', fn: () => void) => { g.beginInfill(id, role); fn(); g.endInfill(); };

export const frontOn = (f: Frontage, kind: FrontKind) => (kind === 'hall' && kept.has(f.id)) || hash(f.seed, 74) < (kind === 'hall' ? (f.name ? 0.9 : 0.82) : f.name ? 0.6 : 0.4);

/** Brightness of one shop's interior. */
export const gainOf = (f: Frontage) => { const x = kept.has(f.id) ? 0.5 : hash(f.seed, 75); return x < 0.25 ? 1.25 : x < 0.7 ? 0.9 : 0.6; };

/** f: frame on the recessed plane at floor level. */
export function drawFront(j: Job, fr: Frontage, u: Unit, kind: FrontKind, wallC: Hex) {
  const g = j.g, f: Frame = { x: fr.a[0] - fr.normal[0] * fr.recess, y: fr.floorY, z: fr.a[2] - fr.normal[1] * fr.recess, tx: fr.t[0], tz: fr.t[1], nx: fr.normal[0], nz: fr.normal[1], len: fr.width };
  const o = fr.opening, on = frontOn(fr, kind), r = new Rng(fr.seed ^ 0x3c1);
  const tone = r.int(0, 2);
  if (!j.q) {
    if (kind === 'hall' && on && liveOn(g)) { const T = tenantOf(j.ctx, fr, u); roomPane(g, f, j.room(isEatery(T.fit) ? 4 : 3), o.from, 0, o.to, o.top, 0.05, T.room, roomOpts(f, fr, T.fit)); }
    else if (kind === 'hall') g.pane(f, j.room(on ? (isEatery(tenantOf(j.ctx, fr, u).fit) ? 4 : 3) : -1), o.from, 0, o.to, o.top, 0.05, { seed: fr.seed % 250 });
    else { const c = fr.width / 2; m(j, 'paint', shadeHex(u.frame, 0.8)); g.rect(f, c - 0.65, 0, c + 0.65, 2.4, 0.05); g.pane(f, j.room(on ? tone : -1), o.from + 0.3, 0.9, c - 1, 2.3, 0.05); g.pane(f, j.room(on ? tone : -1), c + 1, 0.9, o.to - 0.3, 2.3, 0.05); }
    return;
  }
  const glow = on ? 0.12 : 0.03;
  if (kind === 'solid') solid(j, f, fr, u, wallC, on, tone, r, glow); else hall(j, f, fr, u, on, r);
}

function solid(j: Job, f: Frame, fr: Frontage, u: Unit, wallC: Hex, on: boolean, tone: number, r: Rng, glow: number) {
  const g = j.g, o = fr.opening, c = fr.doors[0]?.along ?? fr.width / 2, top = o.top;
  const dw = Math.min(0.68, (fr.doors[0]?.width ?? 1.4) / 2), arch = u.style === 'late' || r.chance(0.4);
  const dh = Math.min(top - 0.15, 2.75), rise = arch ? Math.min(dw, 0.55) : 0, sp = dh - rise;
  const wood = r.chance(0.6) ? u.frame : r.pick(['#5a3a28', '#2f4a40', '#6a2a24', '#3a3a3c']);
  const tk = r.int(0, 5), tiled = u.style === 'late' || u.zone === 'blair', shut = r.chance(0.5), pint = u.zone !== 'quay' && r.chance(0.6);
  const side = Math.min(c - dw - o.from, o.to - c - dw), ww = clamp(side - 0.6, 0.5, 1.2);
  const wins: Opening[] = side > 1.0 ? [c - dw - side / 2, c + dw + side / 2].map((x) => ({ s0: x - ww / 2, s1: x + ww / 2, h0: 0.85, h1: Math.min(2.45, top - 0.2) })) : [];
  const door: Opening = { s0: c - dw, s1: c + dw, h0: 0, h1: dh };
  const room = j.room(on ? tone : -1), rec = 0.2;
  const holes = wins.length ? [wins[0], door, wins[1]] : [door];
  // wall around the door stays in the 'glass' role; the strip over the door too
  infill(g, fr.id, 'glass', () => {
    const back = fr.recess > 0.05, wm = (c: Hex, ao = 1) => (back ? fill(g, 'plaster', c, (isQuiet(fr.street) ? 0.05 : 0.25) + glow, ao) : m(j, 'plaster', c, ao, glow));
    wm(wallC);
    wallWithHoles(j.ctx, f, o.from, 0, o.to, top, holes, 0, (a, b, cc, e) => wall(g, f, a, b, cc, e, 0, 0.85, 0.85, 0.78));
    if (arch) { spandrel(g, f, c, sp, dw, rise, dh, 0, 6, 0.65); intrados(g, f, c, sp, dw, rise, -rec, 0, 6); }
    revealBox(g, f, { ...door, h1: sp }, rec, { sill: false, head: !arch, ao: 0.5 });
    // infill must stay removable, so its relief lives in the base mesh and is kept light
    const near = j.q > 1;
    for (const w of wins) {
      const mx = (w.s0 + w.s1) / 2;
      wm(wallC); revealBox(g, f, w, rec, { ao: 0.5 });
      if (shut && !on) {
        m(j, 'shutter', wood, 0.85); g.rect(f, w.s0, w.h0, w.s1, w.h1, -rec, [0.06 - (w.s0 * 0.42) / ww, -w.h0, 0.42 / ww]);
        if (near) { m(j, 'paint', wood, 0.85); sash(g, f, w.s0, w.h0, w.s1, w.h1, -rec + 0.005, 2, 1); }
      } else {
        g.pane(f, room, w.s0, w.h0, w.s1, w.h1, -rec, { bars: !near, seed: fr.seed % 200 });
        if (near) {
          m(j, 'paint', wood, 0.9); sash(g, f, w.s0, w.h0, w.s1, w.h1, -rec + 0.005, 2, 3, 0.06, false, true);
          m(j, 'metal', '#2e2e2c', 0.9);
          for (let x = w.s0 + 0.12; x < w.s1 - 0.05; x += 0.15) g.box(f, x - 0.012, w.h0, -0.06, x + 0.012, w.h1, -0.04, 1 | 4, 1);
        }
      }
      m(j, 'granite', '#8a867e');
      if (near) sillLip(g, f, w.s0, w.s1, w.h0, 0, 0.07, 0.08);
      else g.box(f, w.s0 - 0.06, w.h0 - 0.08, 0, w.s1 + 0.06, w.h0, 0.07, 1 | 16 | 32);
      if (tiled) majolica(g, f, w.s0, 0.15, w.s1, w.h0 - 0.18, tk, 0.01, near, true, u.trim);
      if (near) {
        wm(u.trim, 0.9); g.box(f, w.s0 - 0.08, w.h0, 0, w.s0, w.h1, 0.04, 13); g.box(f, w.s1, w.h0, 0, w.s1 + 0.08, w.h1, 0.04, 13); g.box(f, w.s0 - 0.08, w.h1, 0, w.s1 + 0.08, w.h1 + 0.08, 0.04, 61);
        if (top - w.h1 > 0.45) vent(g, f, mx - 0.3, w.h1 + 0.16, mx + 0.3, w.h1 + 0.32, u.trim);
      }
    }
    if (!tiled) { m(j, 'granite', '#8a867e', 0.8); g.rect(f, o.from, 0, door.s0, 0.5, 0.01); g.rect(f, door.s1, 0, o.to, 0.5, 0.01); }
    wm(u.trim, 0.9);
    if (near) {
      bevelBox(g, f, door.s0 - 0.12, 0, 0, door.s0, sp, 0.05, { bevel: 0.015, faces: 13 }); bevelBox(g, f, door.s1, 0, 0, door.s1 + 0.12, sp, 0.05, { bevel: 0.015, faces: 13 });
      if (arch) { archivolt(g, f, c, sp, dw, rise, 0.12, 0, 0.05, 10); keystone(g, f, c, dh - 0.05, dh + 0.16, 0.18, 0.09); }
      else bevelBox(g, f, door.s0 - 0.18, dh, 0, door.s1 + 0.18, dh + 0.14, 0.1, 0.02);
    } else if (arch) archivolt(g, f, c, sp, dw, rise, 0.12, 0, 0.03, 6, false);
  });
  const tr = arch ? sp : dh - 0.45, near = j.q > 1;
  infill(g, fr.id, 'door', () => {
    m(j, 'timber', wood, 0.8, glow * 0.5); g.rect(f, door.s0, 0, door.s1, tr, -rec);
    m(j, 'paint', shadeHex(wood, 0.6)); g.rect(f, c - 0.015, 0, c + 0.015, tr, -rec + 0.005);
    g.pane(f, room, door.s0, tr, door.s1, dh, -rec, { bars: !arch, seed: fr.seed % 200 });
    m(j, 'paint', wood); g.box(f, door.s0, tr - 0.05, -rec, door.s1, tr + 0.05, -rec + 0.06, 1 | 32);
    if (near) {
      m(j, 'paint', wood, 0.8, glow * 0.5);
      for (const s of [door.s0, c]) for (const [a, b] of [[0.15, 0.9], [1.05, tr - 0.15]]) if (b - a > 0.2) boss(g, f, s + 0.1, a, s + dw - 0.1, b, -rec, 0.025, 0.04);
      if (arch) fanlight(g, f, c, sp + 0.04, dw, rise - 0.04, -rec + 0.04, 4);
      m(j, 'metal', '#b09050'); for (const s of [-0.08, 0.08]) g.box(f, c + s - 0.02, 0.95, -rec, c + s + 0.02, 1.1, -rec + 0.05, 13);
    }
    if (pint) {
      const pc = mixHex(wood, '#a07a50', 0.45);
      m(j, 'timber', pc, 0.9);
      if (!near) { g.box(f, door.s0 + 0.02, 0.35, -0.12, c - 0.01, 1.65, -0.09, 1 | 16); g.box(f, c + 0.01, 0.35, -0.12, door.s1 - 0.02, 1.65, -0.09, 1 | 16); return; }
      // half-height swing doors of open slats
      for (const [s0, s1] of [[door.s0 + 0.02, c - 0.01], [c + 0.01, door.s1 - 0.02]]) {
        g.box(f, s0, 0.35, -0.12, s0 + 0.06, 1.65, -0.08, 13 | 16); g.box(f, s1 - 0.06, 0.35, -0.12, s1, 1.65, -0.08, 13 | 16);
        for (const y of [0.35, 0.95, 1.57]) g.box(f, s0 + 0.06, y, -0.12, s1 - 0.06, y + 0.08, -0.08, 1 | 16 | 32);
        for (let x = s0 + 0.12; x < s1 - 0.08; x += 0.1) bar(g, f, x, 0.43, x, 1.57, 0.05, -0.1);
      }
    }
  });
  m(j, 'granite', '#7a766e'); g.quad(at(f, door.s0, 0.01, 0.05), at(f, door.s1, 0.01, 0.05), at(f, door.s1, 0.01, -rec), at(f, door.s0, 0.01, -rec));
}

/** Trades that usually keep their fronts open to the walkway. */
const OPEN: Fit[] = ['kopi', 'dining', 'provisions', 'textile', 'herbs', 'pottery'];
function roomOpts(f: Frame, fr: Frontage, fit: Fit) {
  const n = slotOf(f), open = OPEN.includes(fit) ? hash(fr.seed, 912) < 0.75 : hash(fr.seed, 912) < 0.35;
  return { seed: fr.seed % 250, flip: hash(fr.seed, 913) < 0.5, open, gain: laneGain(clamp(levelOf(fit, n) * (isQuiet(fr.street) ? 0.7 : 1) * (0.75 + 0.3 * gainOf(fr)), 0.5, 1.5), fr.street === 'Circular Road' ? 'circular' : '') };
}

/** Open shop or eatery: a pre-rendered room, or a modelled one on low quality. */
function hall(j: Job, f: Frame, fr: Frontage, u: Unit, on: boolean, r: Rng) {
  const g = j.g, o = fr.opening, a = o.from, b = o.to, top = o.top, W = b - a, full = j.rich > 0 && j.q > 1, D = fitDepth(fr.maxDepth, full);
  const { fit, room } = tenantOf(j.ctx, fr, u), live = on && liveOn(g), ro = roomOpts(f, fr, fit);
  const wood = r.pick(['#4a3426', '#2e3e36', '#5e2a22', '#3a3a38', mixHex(u.frame, '#3a2a20', 0.5)]);
  const slot = j.room(on ? (isEatery(fit) ? 4 : 3) : -1);
  // only a few bays are bright
  const dim = (isQuiet(fr.street) ? 0.55 : 1) * gainOf(fr);
  shell(g, f, a, b, D, top, fit, on, fr.seed, slot, full && !live, dim);
  // one lamp per lit shop, at the opening and facing out, scaled with its area and brightness
  if (on) g.spill.push({ pos: at(f, (a + b) / 2, 2.4, 0.6), dir: [f.nx, -0.35, f.nz], color: lookOf(fit, f).light, intensity: clamp((W * top) / 12, 0.6, 1.5) * 10 * dim, range: 10 });
  m(j, 'timber', wood, 0.85);
  g.box(f, a, 0, -0.15, a + 0.12, top, 0.04, 1 | 8); g.box(f, b - 0.12, 0, -0.15, b, top, 0.04, 1 | 4);
  g.box(f, a, top - 0.14, -0.15, b, top, 0.04, 1 | 32);
  // folded leaves stacked at the jambs
  if (!u.row) { g.box(f, a + 0.12, 0, -0.6, a + 0.3, top - 0.5, -0.15, 9); g.box(f, b - 0.3, 0, -0.6, b - 0.12, top - 0.5, -0.15, 5); }
  infill(g, fr.id, 'door', () => {
    m(j, 'timber', wood, 0.85, on ? 0.2 : 0); g.box(f, a + 0.12, top - 0.45, -0.12, b - 0.12, top - 0.38, -0.04, 1 | 32);
    const n = Math.max(2, Math.round(W / 1.1));
    for (let i = 1; i < n; i++) { const x = a + (W * i) / n; g.box(f, x - 0.03, top - 0.38, -0.1, x + 0.03, top - 0.14, -0.05, 13); }
    if (live) {
      roomPane(g, f, slot, a + 0.12, 0, b - 0.12, top - 0.14, -0.62, room, { ...ro, room: [a, 0, b, top] });
      if (!ro.open) {
        // glazed shopfront with a door in the middle
        m(j, 'timber', wood, 0.85, 0.15);
        const c = (a + b) / 2, dw = Math.min(0.6, W / 5);
        for (const x of [c - dw, c + dw]) g.box(f, x - 0.04, 0, -0.6, x + 0.04, top - 0.45, -0.54, 13);
        for (const [s0, s1] of [[a + 0.12, c - dw], [c + dw, b - 0.12]]) g.box(f, s0, 0, -0.6, s1, 0.4, -0.54, 17);
      }
    } else if (on) furnish(g, f, a, b, D, top, fit, on, fr.seed, full, dim); else roller(g, f, a + 0.12, b - 0.12, top - 0.45, r.pick(['#8e9294', '#9a968c', '#7e8286', '#8a8478']));
  });
}

/** Closed roller shutter with fine ribs. */
function roller(g: Sink, f: Frame, a: number, b: number, top: number, col: Hex) {
  g.surf({ mat: 'shutter', color: col, glow: 0.3, indoor: true });
  const v = fv(g, f, a, 0, -0.1, 0, 0, 1, 0.8, 0.08, 0); fv(g, f, b, 0, -0.1, 0, 0, 1, 0.8, 0.45, 0);
  fv(g, f, b, top, -0.1, 0, 0, 1, 0.9, 0.45, top * 1.3); fv(g, f, a, top, -0.1, 0, 0, 1, 0.9, 0.08, top * 1.3);
  quadI(g, v, v + 1, v + 2, v + 3);
  fill(g, 'metal', shadeHex(col, 0.7), 0.3);
  g.box(f, a, top - 0.25, -0.1, b, top, 0.02, 1 | 32); g.box(f, a, 0, -0.1, b, 0.08, -0.06, 1 | 16);
}
