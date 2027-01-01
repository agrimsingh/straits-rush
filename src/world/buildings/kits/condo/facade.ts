import { Rng, clamp, mixHex, pointInPoly, rayRing, shadeHex } from '../../core/geom';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Edge } from '../../core/types';
import { FOLIAGE, dot, flat, hash, side, str, strip, turn } from './common';
import type { Look } from './common';

export type Kind = 'bal' | 'win' | 'acc' | 'bay' | 'ac' | 'core';
export interface Mod { k: Kind; s0: number; s1: number; d: number; n: number }

const SLOT: Record<Kind, 'balc' | 'win' | 'acc' | 'bay' | 'ac' | 'core'> = { bal: 'balc', win: 'win', acc: 'acc', bay: 'bay', ac: 'ac', core: 'core' };
const WID: Record<Kind, number> = { bal: 1.2, win: 1, acc: 1, bay: 0.95, ac: 0.62, core: 0.8 };

/** All-glass towers stay free of stray accent strips. */
export const noAccent = (L: Look) => (L.st === 'luxury' || L.p.mat === 'glass') && (L.p.fins[1] <= 0 || L.share < 0.15);

/** One repeatable dwelling front for the building. */
export function rhythm(L: Look, tier: number): Kind[] {
  const r = new Rng(L.seed + (L.st === 'luxury' ? 0 : tier * 101)), out: Kind[] = [];
  // Glass towers carry accent strips only when their fins ask for them.
  const plain = noAccent(L);
  if (L.st === 'luxury' && L.share >= 0.15 && L.share <= 0.7) {
    const seq = r.pick<Kind[]>([['bal', 'bal', 'win', 'win'], ['win', 'bal', 'bal', 'acc'], ['bal', 'bal', 'bal', 'win'], ['acc', 'bal', 'bal', 'win', 'win', 'bal']]);
    return plain ? seq.map((k) => (k === 'acc' ? 'win' : k)) : seq;
  }
  const winK: Kind = L.st === 'classic' || plain ? 'win' : r.chance(0.6) ? 'bay' : 'win';
  const alt: Kind = L.st === 'serviced' || plain ? 'win' : 'acc';
  if (L.share > 0.7) { out.push('bal', 'bal', 'bal'); if (r.chance(L.ac)) out.push(L.st === 'luxury' ? alt : 'ac'); }
  else if (L.share < 0.15) out.push('win', alt, winK, 'win');
  else if (L.st === 'serviced') out.push('bal', 'win', 'bal', 'win');
  else {
    out.push(r.pick<Kind>(['win', alt]), 'bal');
    if (r.chance(L.ac)) out.push('ac');
    if (L.share > 0.3) out.push(r.chance(0.4) && L.st !== 'classic' ? 'bal' : alt, 'bal');
    else out.push('win', winK);
    out.push(winK);
    if (L.share > 0.5) out.push('bal');
    if (L.share < 0.28) out.push('win');
  }
  return out;
}

export function layout(L: Look, e: Edge, a: number, b: number, tier: number, minor: boolean): Mod[] {
  const len = b - a, mods: Mod[] = [];
  const add = (k: Kind, w: number, s0: number): number => {
    const d = k === 'bal' ? L.balc : k === 'bay' ? 0.5 : k === 'ac' ? Math.min(1.1, L.balc) : k === 'acc' && L.st !== 'classic' ? 0.35 : k === 'win' && L.st === 'classic' && hash(L.seed, mods.length) < 0.5 ? 0.6 : 0;
    mods.push({ k, s0, s1: s0 + w, d, n: Math.max(1, Math.round(w / (L.bay * (k === 'bal' ? 1.2 : 1)))) });
    return s0 + w;
  };
  if (len < 3.4) { add('win', len, a); mods[0].d = 0; return mods; }
  if (len < 7 && L.st === 'luxury') { add(len > 4.5 && L.share > 0.6 ? 'bal' : 'win', len, a); if (mods[0].k === 'win') mods[0].d = 0; return mods; }
  if (len < 6.5) {
    const h = hash(L.seed + (L.st === 'luxury' ? 0 : tier), e.i);
    add(len > 3.4 && h < L.share + 0.15 ? 'bal' : h > 0.75 && !noAccent(L) ? 'acc' : 'win', len, a);
    if (len < 3.4) mods[0].d = 0;
    return mods;
  }
  const seq = rhythm(L, tier), unit = seq.reduce((s, k) => s + WID[k] * L.bay, 0);
  let list: Kind[] = [];
  if (minor && L.st !== 'luxury' && L.st !== 'serviced') {
    // gable end: mostly solid with one window or balcony column
    const mid: Kind = L.share > 0.2 && len > 9 ? 'bal' : 'win';
    list = len > 11 ? ['core', mid, L.st === 'classic' ? 'win' : 'acc', 'core'] : ['core', mid];
    if (hash(L.seed, e.i) < 0.5) list.reverse();
  } else {
    const phase = Math.floor(hash(L.seed + (L.st === 'luxury' ? 0 : tier), dot(e.n, [0.8, 0.6]) > 0 ? 3 : 7) * seq.length);
    let used = 0, i = phase;
    const reps = Math.max(1, Math.round(len / unit)), target = seq.length * reps;
    const cnt = len < unit * 0.8 ? Math.max(2, Math.round(len / L.bay)) : target;
    while (list.length < cnt && list.length < 40) { const k = seq[i++ % seq.length]; list.push(k); used += WID[k]; }
    // never end an edge on an A/C slot
    if (list[0] === 'ac') list[0] = 'acc';
    if (list[list.length - 1] === 'ac') list[list.length - 1] = 'win';
    if (used && list.length > 5 && L.st !== 'luxury' && !list.includes('core') && hash(L.seed, 99) < 0.5) list.splice(Math.floor(list.length * (0.3 + 0.4 * hash(L.seed, 5))), 0, 'core');
  }
  const tot = list.reduce((s, k) => s + WID[k], 0);
  let s = a;
  for (const k of list) {
    const w = (WID[k] / tot) * len, last = mods[mods.length - 1];
    if (last && last.k === k && (k !== 'bal' || L.st === 'luxury' || L.st === 'modern')) {
      last.n += 1; last.s1 = s + w; s += w;
    } else s = add(k, w, s);
  }
  return mods;
}

/** Highest other part of the building standing just outside this edge. */
function blocker(L: Look, e: Edge): number {
  const { b } = L.ctx; if (b.parts.length < 2) return -1e9;
  let top = -1e9;
  const pts = [0.15, 0.5, 0.85].map((t) => [e.a[0] + e.t[0] * e.len * t + e.n[0] * 1.2, e.a[1] + e.t[1] * e.len * t + e.n[1] * 1.2]);
  for (const o of b.parts) {
    if (o.index === L.part.index || o.y1 <= L.part.y0 + 1 || o.y0 > L.part.y0 + 4) continue;
    if (o.obb.hv < 3 && str(L.p, 'skin', '') === 'wave' && !o.onGround) continue;
    const hit = pts.filter((q) => pointInPoly(q[0], q[1], o.poly)).length;
    if (hit >= 2 || (o.area > L.part.area && hit >= 1 && o.y1 < L.part.y1)) top = Math.max(top, o.y1);
  }
  return top;
}

export interface Run { e: Edge; f: Frame; lo: number; hi: number; mods: Mod[]; imp: number; open: number; tier: number }

/** Lay out every edge of one vertical tier [y0, y1]; `vb` is the height of facade v = 0. */
export function runs(L: Look, y0: number, y1: number, vb: number, tier: number, blockers: number[]): Run[] {
  const { part, ctx } = L, es = part.edges, n = es.length, out: Run[] = [];
  const elongated = part.obb.hu > part.obb.hv * 1.5;
  es.forEach((e, i) => {
    const abut = e.ctx.exposed ? 0 : e.ctx.abut;
    const lo = Math.max(y0, ctx.b.groundY + abut - (abut > 0 ? 0.3 : 99), blockers[i] - 0.3);
    // Cheap party wall so the mass stays closed if the neighbour is recessed or hidden.
    // It carries windows in case the neighbour covers only part of it.
    const party = Math.min(y1, ctx.b.groundY + abut);
    if (!ctx.lod && abut > 0 && party > y0 + 0.5) {
      if (e.len >= 2) strip(L, frameOf(e, vb), ctx.spec(L.p, { floor: L.fh, bay: L.bay, glowMode: 'none', autoRelief: false }), L.bay, 0, y0 - vb, e.len, party - vb, -0.02, e.i * 5);
      else { ctx.g.surf(L.wallM, L.p.wall); ctx.g.rect(frameOf(e, y0), 0, 0, e.len, party - y0, -0.02); }
    }
    if (lo >= y1 - 0.3) return;
    const f = frameOf(e, vb);
    const pv = es[(i + n - 1) % n], nx = es[(i + 1) % n];
    const imp = (e.front ? 1.3 : 0.6 + e.rank * 0.6) * clamp(e.len / 20, 0.5, 1.2);
    const run: Run = { e, f, lo: lo - vb, hi: y1 - vb, mods: [], imp, open: 0, tier };
    // keep projections clear of concave corners and nearby walls
    const ma = turn(pv, e) > 0.3 ? L.balc + 0.3 : 0, mb = turn(e, nx) > 0.3 ? L.balc + 0.3 : 0;
    if (e.len < 3 || (e.curved && e.len < 6) || e.len - ma - mb < 3.4) { out.push(run); return; }
    const mx = (e.a[0] + e.b[0]) / 2 + e.n[0] * 0.05, mz = (e.a[1] + e.b[1]) / 2 + e.n[1] * 0.05;
    const clear = n > 4 ? rayRing(mx, mz, e.n[0], e.n[1], part.poly) : 1e9;
    const minor = (elongated && Math.abs(dot(e.t, part.obb.u)) < 0.4 && e.len < 24) || (L.st === 'lowrise' && part.area < 260 && !e.front && dot(e.n, (es.find((q) => q.front) ?? e).n) > -0.7);
    run.mods = layout(L, e, ma, e.len - mb, tier, minor);
    const lim = Math.max(0, clear * 0.35 - 0.3);
    for (const m of run.mods) { if (e.ctx.abut > 3) m.d = 0; else if (m.d > lim) { m.d = lim < 0.6 ? 0 : lim; } }
    if (ma) { if (run.mods[0].d) run.mods.unshift({ k: 'core', s0: 0, s1: ma, d: 0, n: 1 }); else run.mods[0].s0 = 0; }
    const last = run.mods[run.mods.length - 1];
    if (mb) { if (last.d) run.mods.push({ k: 'core', s0: last.s1, s1: e.len, d: 0, n: 1 }); else last.s1 = e.len; }
    out.push(run);
  });
  return out;
}
export const blockersOf = (L: Look) => L.part.edges.map((e) => blocker(L, e));

export const cellCost = (L: Look, m: Mod) => (m.k === 'bal' ? (L.rail === 'solid' ? 10 : 13) + (cheeksOf(L) ? 0 : 4) + (L.green > 0.5 ? 2 : 0) : m.k === 'ac' ? 6 : m.k === 'bay' ? 4 : L.p.ledge > 0 ? (L.green > 0.45 ? 6 : 4) : 0);

/** Share out a triangle budget as counts of modelled floors, bottom-up, favouring important edges. */
export function allocate(L: Look, rs: Run[], budget: number) {
  let per = 0, wsum = 0;
  const cost = rs.map((r) => r.mods.reduce((s, m) => s + (m.d > 0 || L.p.ledge > 0 ? cellCost(L, m) : 0), 0));
  rs.forEach((r, i) => { per += cost[i]; wsum += cost[i] * r.imp; });
  if (!per) return;
  const fl = rs.map((r) => Math.floor((r.hi - Math.ceil((r.lo - 0.01) / L.fh) * L.fh) / L.fh + 0.05));
  const k = (budget / wsum);
  rs.forEach((r, i) => {
    const floors = fl[i];
    const c = Math.floor(k * r.imp);
    r.open = c < 2 && floors > 2 ? 0 : Math.min(floors, c);
  });
  // give leftovers to runs that still have floors
  let used = rs.reduce((s, r, i) => s + r.open * cost[i], 0);
  const order = rs.map((_, i) => i).sort((a, b) => rs[b].imp - rs[a].imp);
  for (const i of order) {
    const r = rs[i]; if (!cost[i]) continue;
    const extra = Math.min(fl[i] - r.open, Math.floor((budget - used) / cost[i]));
    if (extra > 1) { r.open += extra; used += extra * cost[i]; }
  }
}

const cheeksOf = (L: Look) => L.st !== 'lowrise' && (L.st === 'classic' || L.st === 'luxury' || hash(L.seed, 11) < 0.7);

function rail(L: Look, f: Frame, s0: number, s1: number, h: number, d: number) {
  const g = L.ctx.g, p = L.p, top = h + (L.st === 'modern' || L.st === 'luxury' ? 1.15 : 1.05);
  g.surf(L.trimM, p.trim);
  if (L.rail === 'solid') { g.rect(f, s0, h - 0.25, s1, top, d, undefined, 0.92, 1); return; }
  // The shared material is opaque, so see-through balustrades are drawn as railings.
  if (L.rail === 'glass') {
    g.rect(f, s0, h - 0.25, s1, h + 0.22, d);
    g.surf({ mat: 'glass', color: L.railC, rough: 0.1 }); g.rect(f, s0, h + 0.22, s1, h + 0.55, d - 0.03);
    g.surf('metal', '#8a8e90'); g.rect(f, s0, top - 0.07, s1, top, d);
    const w = (s1 - s0) / Math.max(1, Math.round((s1 - s0) / 2.6));
    for (let s = s0 + w; s < s1 - 0.2; s += w) g.rect(f, s - 0.025, h + 0.55, s + 0.025, top - 0.07, d - 0.02);
  } else {
    g.rect(f, s0, h - 0.25, s1, h + 0.15, d);
    g.surf({ mat: 'metal', color: mixHex(p.frame, '#9a9c9c', 0.5), rough: 0.2 });
    for (const y of [0.45, 0.75]) g.rect(f, s0, h + y, s1, h + y + 0.06, d - 0.04);
    g.rect(f, s0, top - 0.08, s1, top, d);
  }
}

function balconyCells(L: Look, r: Run, m: Mod, h0: number, cnt: number, cheeks: boolean) {
  const { g } = L.ctx, f = r.f, fh = L.fh, p = L.p;
  const o = r.e.i * 7 + 3;
  for (let i = 0; i < cnt; i++) {
    const h = h0 + i * fh;
    strip(L, f, L.S.door, L.bay, m.s0, h, m.s1, h + fh, 0, o, 0.8, 0.5, m.n);
    g.surf(L.trimM, p.trim);
    g.ao = 0.8; flat(L, f, m.s0, m.s1, h - 0.25, 0, m.d, false, cheeks ? 0.55 : 0.7);
    if (h + f.y - L.ctx.b.groundY < 30) { g.surf('tile', '#8f8a82'); flat(L, f, m.s0, m.s1, h + 0.05, 0, m.d, true, 0.55); }
    rail(L, f, m.s0, m.s1, h, m.d);
    if (L.green > 0.5 && hash(L.seed, r.e.i * 31 + Math.round(m.s0), i) < L.green * 0.5) {
      const w = (m.s1 - m.s0) * 0.3, s = m.s0 + 0.2 + (m.s1 - m.s0 - w - 0.4) * hash(i, L.seed);
      g.surf('foliage', FOLIAGE[i % 4]); g.box(f, s, h + 0.9, m.d - 0.6, s + w, h + 1.5, m.d - 0.15, F_FRONT | F_TOP);
    }
  }
  g.surf(L.trimM, p.trim); g.rect(f, m.s0, h0 + cnt * fh - 0.28, m.s1, h0 + cnt * fh, m.d);
  flat(L, f, m.s0, m.s1, h0 + cnt * fh - 0.28, 0, m.d, false);
}

export function emitRun(L: Look, r: Run) {
  const { g } = L.ctx, { f, e, mods, lo, hi } = r, fh = L.fh, p = L.p, S = L.S;
  if (!mods.length) {
    if (e.curved || (L.lod && e.len < 2.4)) { g.facade(S.win); g.rect(f, 0, lo, e.len, hi, 0, [e.s0, 0]); }
    else if (e.len >= 1.8) strip(L, f, S.win, L.bay, 0, lo, e.len, hi, 0, e.i * 5);
    else if (L.rich && e.len >= 1.2 && hi - lo > 3) {
      // narrow return: a shaded pier with a joint at each floor
      g.surf(L.wallM, p.wall); g.rect(f, 0, lo, e.len, hi, 0, undefined, 0.8, 1);
      g.surf(L.trimM, p.trim); const n = Math.min(12, Math.floor((hi - lo) / fh));
      for (let k = 1; k <= n; k++) g.rect(f, 0, lo + k * fh - 0.25, e.len, lo + k * fh, 0.02);
      g.surf('concrete', shadeHex(p.wall, 0.6)); g.rect(f, e.len / 2 - 0.05, lo, e.len / 2 + 0.05, hi, 0.01);
    }
    else { g.surf(L.wallM, p.wall); g.rect(f, 0, lo, e.len, hi); }
    return;
  }
  const hs = Math.ceil((lo - 0.01) / fh) * fh, ho = r.open ? hs + r.open * fh : lo;
  const cheeks = cheeksOf(L);
  const off = e.i * 5 + r.tier * 3;
  mods.forEach((m, i) => {
    const slot = S[SLOT[m.k]];
    const dl = mods[i - 1]?.d ?? 0, dr = mods[i + 1]?.d ?? 0;
    const d = m.d;
    const open = r.open > 0 && d > 0;
    const body: string = m.k === 'acc' || (m.k === 'bay' && L.st !== 'classic') ? p.accent : m.k === 'bal' && L.st !== 'classic' ? (L.st === 'slab' || L.st === 'luxury' ? p.trim : shadeHex(p.accent, 1.05)) : m.k === 'ac' ? mixHex(p.frame, p.wall, 0.4) : p.wall;
    const o = off + i;
    if (!open) {
      strip(L, f, slot, L.bay, m.s0, lo, m.s1, hi, d, o, 0.9, 1, m.n);
      if (d > 0) {
        g.surf(L.wallM, body);
        if (d > dl) side(L, f, m.s0, lo, hi, dl, d, -1);
        if (d > dr) side(L, f, m.s1, lo, hi, dr, d, 1);
        flat(L, f, m.s0, m.s1, hi, 0, d, true); if (!L.lod) flat(L, f, m.s0, m.s1, lo, 0, d, false);
      }
      return;
    }
    if (hs > lo + 1.2) strip(L, f, slot, L.bay, m.s0, lo, m.s1, hs, d, o, 1, 1, m.n);
    else if (hs > lo + 0.02) { g.surf(L.wallM, body); g.rect(f, m.s0, lo, m.s1, hs, d); }
    if (m.k === 'bal') {
      balconyCells(L, r, m, hs, r.open, cheeks);
      g.surf(L.wallM, body);
      if (cheeks || dl >= d - 0.2) { const w = cheeks ? 0.25 : 0; side(L, f, m.s0 + w, hs, ho, 0, d, 1, 0.55); if (w) g.rect(f, m.s0, hs, m.s0 + w, ho, d + 0.01); if (dl < d) side(L, f, m.s0, lo, ho, dl, d, -1); }
      if (cheeks || dr >= d - 0.2) { const w = cheeks ? 0.25 : 0; side(L, f, m.s1 - w, hs, ho, 0, d, -1, 0.55); if (w) g.rect(f, m.s1 - w, hs, m.s1, ho, d + 0.01); if (dr < d) side(L, f, m.s1, lo, ho, dr, d, 1); }
      if (!cheeks) for (let k = 0; k < r.open; k++) {
        const h = hs + k * fh, t = L.rail === 'solid' ? 1.05 : L.rail === 'glass' ? 0.55 : 0.15; g.surf(L.trimM, p.trim);
        if (dl < d - 0.2) side(L, f, m.s0, h - 0.25, h + t, dl, d, -1); if (dr < d - 0.2) side(L, f, m.s1, h - 0.25, h + t, dr, d, 1);
      }
      // privacy divider between paired balconies
      if (m.n > 1 && cheeks && L.share < 0.7) for (let k = 1; k < m.n; k++) { const s = m.s0 + ((m.s1 - m.s0) * k) / m.n; g.surf(L.wallM, body); g.box(f, s - 0.12, hs, 0, s + 0.12, ho, d - 0.05, F_FRONT | F_LEFT | F_RIGHT, 0.55); }
    } else if (m.k === 'ac') {
      g.surf('concrete', '#4a4b4b', 0.6); g.rect(f, m.s0, hs, m.s1, ho);
      for (let k = 0; k < r.open; k++) {
        const h = hs + k * fh;
        strip(L, f, slot, L.bay, m.s0 + 0.15, h + 0.2, m.s1 - 0.15, h + Math.min(fh - 0.4, 2.1), d, o, 1, 1, 1);
        g.surf(L.trimM, p.trim); g.box(f, m.s0, h - 0.1, 0, m.s1, h + 0.2, d, F_FRONT | F_BOTTOM);
      }
      g.surf(L.wallM, body);
      side(L, f, m.s0, lo, ho, dl < d ? dl : 0, d, -1); side(L, f, m.s1, lo, ho, dr < d ? dr : 0, d, 1);
      side(L, f, m.s0, hs, ho, 0, d, 1, 0.5); side(L, f, m.s1, hs, ho, 0, d, -1, 0.5);
    } else {
      strip(L, f, slot, L.bay, m.s0, hs, m.s1, ho, d, o, 1, 1, m.n);
      g.surf(L.wallM, body);
      if (d > dl) side(L, f, m.s0, lo, ho, dl, d, -1);
      if (d > dr) side(L, f, m.s1, lo, ho, dr, d, 1);
      if (m.k === 'bay') {
        g.surf(L.trimM, p.trim);
        for (let k = 0; k < r.open; k++) { const h = hs + k * fh + fh * 0.82; g.box(f, m.s0 - 0.05, h, d, m.s1 + 0.05, h + 0.16, d + 0.3, F_FRONT | F_TOP); }
      }
    }
    if (ho < hi - 0.05) {
      strip(L, f, slot, L.bay, m.s0, ho, m.s1, hi, d, o, 1, 1, m.n);
      g.surf(L.wallM, body);
      if (d > dl) side(L, f, m.s0, ho, hi, dl, d, -1);
      if (d > dr) side(L, f, m.s1, ho, hi, dr, d, 1);
    }
    g.surf(L.trimM, p.trim); flat(L, f, m.s0, m.s1, hi, 0, d, true);
    if (m.k !== 'bal') flat(L, f, m.s0, m.s1, lo, 0, d, false);
  });

  if (L.lod) return;
  // ledges, planters and fins on flush modules in the detailed zone
  if (r.open) for (const m of mods) {
    if (m.d > 0) continue;
    if (p.ledge > 0) for (let k = 0; k < r.open; k++) {
      const h = hs + (k + 1) * fh; g.surf(L.trimM, p.trim); g.box(f, m.s0, h - 0.15, 0, m.s1, h + 0.1, p.ledge, F_FRONT | F_BOTTOM);
      if (L.green > 0.45 && hash(L.seed, i0(m), k) < L.green * 0.6) { g.surf('foliage', FOLIAGE[k % 4]); g.box(f, m.s0 + 0.3, h + 0.1, 0.05, m.s1 - 0.3, h + 0.65, Math.min(p.ledge, 0.55), F_FRONT | F_TOP); }
    }
    else if (L.st === 'classic' && m.k === 'win') {
      // moulded sills under the lowest windows
      const w = (m.s1 - m.s0) / m.n;
      g.surf('plaster', p.trim);
      for (let k = 0; k < Math.min(r.open, 3); k++) for (let j = 0; j < m.n; j++) {
        const c = m.s0 + (j + 0.5) * w, hw = (w * p.win[0]) / 2 + 0.15, h = hs + k * fh + p.sill * fh;
        g.box(f, c - hw, h - 0.14, 0, c + hw, h, 0.2, F_FRONT | F_TOP);
      }
    }
  }
  if (p.fins[1] > 0 && r.e.rank >= 0.3 && L.left() > 300) {
    g.surf(L.st === 'luxury' ? 'metal' : L.trimM, L.st === 'luxury' ? p.frame : p.trim);
    const w = p.fins[0] > 0 && p.fins[0] < 3 ? 0.09 : 0.18;
    for (const m of mods) {
      if (m.k === 'bal' || m.k === 'ac') continue;
      const len = m.s1 - m.s0, k = p.fins[0] > 0 ? Math.min(Math.round(len / p.fins[0]), 6) : m.n;
      for (let j = 0; j < k; j++) { const s = m.s0 + (j * len) / k; g.box(f, s - w, lo, m.d, s + w, hi, m.d + p.fins[1], F_FRONT | F_LEFT | F_RIGHT); }
    }
  }
  // 2000s picture frame wrapping a few floors of one balcony stack
  if ((L.st === 'slab' || L.st === 'modern') && r.open >= 6 && e.front) {
    const m = mods.find((q) => q.k === 'bal' && q.d > 0 && q.s0 > 2);
    if (m) {
      const a = hs + 2 * fh, b = a + Math.min(4, r.open - 3) * fh, t = 0.4; g.surf(L.trimM, L.st === 'slab' ? p.trim : p.accent);
      g.box(f, m.s0 - t, a - t, m.d, m.s0, b + t, m.d + 0.5, F_FRONT | F_LEFT | F_RIGHT);
      g.box(f, m.s1, a - t, m.d, m.s1 + t, b + t, m.d + 0.5, F_FRONT | F_LEFT | F_RIGHT);
      g.box(f, m.s0 - t, a - t, 0.5, m.s1 + t, a, m.d + 0.5, F_FRONT | F_BOTTOM | F_TOP);
      g.box(f, m.s0 - t, b, 0.5, m.s1 + t, b + t, m.d + 0.5, F_FRONT | F_BOTTOM | F_TOP);
    }
  }
}
const i0 = (m: Mod) => Math.round(m.s0 * 3);
