// Podium: a band of grey cladding with staggered white strips over a two-storey arcade of elliptical arches.
import { Rng, inset, orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroRoom } from '../../api';
import { sculptMesh } from '../../sculpt/api';
import { ARC, COURSE, DECK, FIN, LEDGE, M, POD, RING, WALK, arch, art, beam, coatS, dir3, face, lf, out, pier, shape, sweep, W, xz } from './kit';
import type { K } from './kit';

const HIGH = POD + 2 * COURSE, MID = POD + COURSE;
export const RECESS = 3.4, MEZZ = 4.0, T = 0.8;
/** Parapet height along each edge as [metres from its start, height]. */
const PROFILE: [number, number][][] = [
  [[0, MID], [10, HIGH], [99, HIGH]],
  [[0, HIGH], [99, HIGH]],
  [[0, HIGH], [99, HIGH]],
  [[0, HIGH], [2.8, HIGH], [5.2, POD], [99, POD]],
  [[0, POD], [99, POD]],
  [[0, POD], [38, POD], [48, HIGH], [99, HIGH]],
  [[0, HIGH], [99, HIGH]],
  [[0, HIGH], [11, HIGH], [18.6, MID], [99, MID]],
];
export const FRAMES = RING.map((a, i) => frameOn(a, RING[(i + 1) % 8]));
export const INNER = inset(RING, RECESS);
export const bays = (f: HeroFrame) => Math.max(1, Math.round(f.len / 7.4));
/** Edges the route sees. */
export const seen = (i: number) => i >= 2 && i <= 5;

export function podium(k: K) {
  const { m, g, lod } = k;
  m.use(M.roof).cap(RING, g + DECK);
  if (lod < 2) {
    m.use(M.soffit).cap(RING, g + MEZZ, true);
    m.use(M.floor).cap(RING, g + WALK);
    m.use(M.plinth).prism(RING, g - 1.5, g + WALK, false);
  }
  FRAMES.forEach((f, i) => { band(k, f, i); arcade(k, f, i); });
  if (lod < 2) roofHouse(k);
}

function band(k: K, f: HeroFrame, i: number) {
  const { m, g, lod } = k, L = f.len;
  const prof = PROFILE[i].map(([s, h]): Vec2 => [Math.min(s, L), h]).filter((p, j, a) => j === 0 || p[0] > a[j - 1][0] + 0.01);
  const H = (s: number) => { for (let j = 1; j < prof.length; j++) if (s <= prof[j][0]) { const [a, ha] = prof[j - 1], [b, hb] = prof[j]; return ha + ((hb - ha) * (s - a)) / (b - a); } return prof[prof.length - 1][1]; };
  const P = (s: number, h: number, d = 0) => at(f, s, g + h, d);
  const r = new Rng(400 + i);

  if (i === 4) {
    m.use(M.iron);
    if (lod < 2) m.box(f, -0.15, g + ARC, -0.6, L + 0.15, g + POD + 0.15, 0.35, 61);
    if (lod === 2) m.use(coatS('#a08a90', { metal: 0, rough: 0.6, glow: 0.5, glowColor: '#e8c8c8' })).rect(f, 0, g + ARC, L, g + POD, 0.2);
    else m.use(art('screen', { glow: 0.5, glowColor: '#fff4ec', fill: 0.35 })).rect(f, 0.05, g + ARC + 0.2, L - 0.05, g + POD - 0.05, 0.37);
    return;
  }
  const plain = i === 2 || i === 3;
  for (let j = 0; j + 1 < prof.length; j++) {
    const [a, ha] = prof[j], [b, hb] = prof[j + 1];
    for (let c = 0; ARC + c * COURSE < Math.max(ha, hb) - 0.01; c++) {
      const h0 = ARC + c * COURSE, h1 = h0 + COURSE;
      m.use(lod === 2 ? M.cladFar : plain ? M.cladPlain : c % 2 ? M.clad2 : M.clad);
      if (lod > 0 && c === 0) face(m, [P(a, ARC), P(b, ARC), P(b, hb), P(a, ha)], out(f));
      if (lod === 2 || (lod === 1 && !seen(i) && i !== 6)) continue;
      // clip the course under the sloping top
      let e = b;
      if (hb < h0) e = a + ((b - a) * (ha - h0)) / (ha - hb);
      let st = a;
      if (ha < h0) st = a + ((b - a) * (h0 - ha)) / (hb - ha);
      const ta = Math.min(h1, H(st)), tb = Math.min(h1, H(e));
      const pts: Vec3[] = [P(st, h0), P(e, h0)];
      if (tb > h0 + 0.01) pts.push(P(e, tb));
      if ((ha - h1) * (hb - h1) < 0) pts.push(P(a + ((b - a) * (h1 - ha)) / (hb - ha), h1));
      if (ta > h0 + 0.01) pts.push(P(st, ta));
      if (lod === 0) face(m, pts, out(f));
      if (lod === 0 && c > 0 && !plain) m.use(M.coping).box(f, st, g + h0 - 0.04, 0, e, g + h0 + 0.04, 0.05, LEDGE);
      if (plain) continue;
      // white strips: one per module above, pairs below
      const pitch = 6.0, offs = c % 2 ? [1.5] : [0.6, 3.0], sw = 0.48;
      for (let s0 = 0; s0 < L; s0 += pitch) for (const o of offs) {
        const s = s0 + o + (c > 1 ? 1.8 : 0);
        if (s < a + 0.3 || s > b - 0.8) continue;
        const top = Math.min(h1, H(s) - 0.25, H(s + sw) - 0.25);
        if (top - h0 < 1.5) continue;
        const hot = c % 2 === 1 ? r.chance(0.8) : r.chance(0.05);
        m.use(hot ? M.stripR : M.stripW);
        if (lod === 0) { m.use(M.coping).box(f, s, g + h0 + 0.06, 0, s + sw, g + top - 0.06, 0.05, 60); m.use(hot ? M.stripR : M.stripW); }
        m.rect(f, s, g + h0 + 0.06, s + sw, g + top - 0.06, 0.05);
      }
    }
    if (lod === 2) {
      if (!plain) for (let s = a + 1; s < b - 1; s += 6.6) m.use(M.stripFar).rect(f, s, g + ARC + 0.2, s + 0.7, g + Math.min(ha, hb) - 0.2, 0.1);
      continue;
    }
    // parapet back and coping
    face(m.use(M.back), [P(a, DECK, -0.4), P(b, DECK, -0.4), P(b, hb, -0.4), P(a, ha, -0.4)], out(f, -1));
    m.use(M.coping);
    face(m, [P(a, ha, 0.12), P(b, hb, 0.12), P(b, hb, -0.45), P(a, ha, -0.45)], [0, 1, 0]);
    if (lod === 0) face(m, [P(a, ha - 0.22, 0.12), P(b, hb - 0.22, 0.12), P(b, hb, 0.12), P(a, ha, 0.12)], out(f));
    if (lod === 0) face(m, [P(a, ha - 0.22), P(b, hb - 0.22), P(b, hb - 0.22, 0.12), P(a, ha - 0.22, 0.12)], [0, -1, 0]);
  }
  if (lod === 0) {
    // drip edge over the arcade
    m.use(M.coping).box(f, -0.1, g + ARC - 0.1, -0.1, L + 0.1, g + ARC + 0.08, 0.16, 61);
    if (seen(i) || i === 1) for (let s = 3; s < L - 2; s += 7.4) {
      if (i === 3 && s > L - 15) continue;
      const h = H(s) - 1.6; m.use(M.iron).box(f, s, g + h, 0, s + 0.12, g + h + 0.16, 0.35, 61);
    }
  }
  if (i === 3 && lod === 2) m.sign(f, L - 11.2, g + ARC + 4.2, L - 1, g + ARC + 6.4, 0.1, { text: 'FURAMA', color: '#c89a50', glow: 0.6, font: 'serif' });
  if (i === 3 && lod < 2) {
    const s = L - 11.2, y = g + ARC + 2.8;
    if (lod === 0) {
      sculptMesh(m, 'r1/logo.mesh', M.gold, { f, s, h: y, d: 0.12, scale: 1.02 });
      // raised frame around the southern panel and its vent
      m.use(M.coping).box(f, 10.5, g + ARC, 0, 10.75, g + POD, 0.2, FIN);
      m.use(M.coping).box(f, 0.25, g + POD - 0.2, 0, 10.5, g + POD, 0.15, LEDGE);
      m.use(M.coping).box(f, 0, g + ARC, 0, 0.25, g + HIGH, 0.2, FIN);
      m.use(M.coping).box(f, 1.0, g + POD + 0.3, 0, 2.4, g + POD + 1.3, 0.12, 61);
      m.use(M.louvre).rect(f, 1.1, g + POD + 0.4, 2.3, g + POD + 1.2, 0.13);
    } else m.use(art('logo', { glow: 0.6, glowColor: '#ffc860' })).rect(f, s, y, s + 10.2, y + 3.67, 0.1);
  }
  if (i === 2 && lod === 0) {
    m.use(M.coping);
    for (const s of [0.1, L - 0.35]) m.box(f, s, g + ARC, 0, s + 0.25, g + HIGH, 0.15, FIN);
    m.box(f, 0.1, g + HIGH - 0.6, 0, L - 0.1, g + HIGH - 0.35, 0.15, LEDGE);
  }
}

function arcade(k: K, f: HeroFrame, i: number) {
  const { m, g, lod } = k, n = bays(f), bw = f.len / n, pw = 0.45, rise = Math.min(1.7, bw * 0.24), crown = ARC - 0.35, spring = crown - rise;
  const P = (s: number, h: number, d: number) => at(f, s, g + h, d);
  const glz = (seed: number, o = {}) => ({ room: (seed % 3 ? 'meeting' : 'office') as HeroRoom, tint: '#463c36' as Hex, lit: seed % 4 === 1 ? 0.06 : 0.02, kelvin: 3000, reflect: 0.6, depth: 6, seed, grade: { gain: 0.3, chroma: 0.2, steady: 0.6 }, ...o });
  if (lod === 2) {
    const far = { cell: [bw, MEZZ] as [number, number], frame: [0.13, 0.08] as [number, number], frameColor: '#80868e' as Hex, reflect: 0.3 };
    m.use(coatS('#5e5650', { rough: 0.6, metal: 0 })).rect(f, 0, g + MEZZ, f.len, g + ARC, -0.3);
    m.pane(f, 0, g, f.len, g + MEZZ, -0.3, glz(i + 20, { ...far, room: 'shop', tint: '#302a26', litShare: 0.7, lit: 0.3 }));
    return;
  }
  const seg = lod ? (seen(i) ? 4 : 3) : seen(i) ? 16 : 10, dg = -0.45;
  for (let b = 0; b < n; b++) {
    const a = b * bw, s0 = a + pw, s1 = a + bw - pw, A = arch(s0, s1, g + spring, rise, seg);
    // piers
    m.use(M.arch);
    if (lod === 0) {
      pier(m, f, b ? a - pw : a, g + WALK, -T, s0, g + spring, 0, 0.06, 14);
      if (b === n - 1) pier(m, f, s1, g + WALK, -T, a + bw, g + spring, 0, 0.06, 14);
    } else m.box(f, a - pw, g + WALK, -T, s0, g + spring, 0, seen(i) ? 13 : 1);
    // faceted spandrel over the arch
    const mid = a + bw / 2;
    for (let j = 0; j < seg; j++) {
      const left = j < seg / 2, c: Vec3 = P(left ? a : a + bw, ARC, 0), p = at(f, A[j][0], A[j][1]), q = at(f, A[j + 1][0], A[j + 1][1]);
      if (lod === 0 && seen(i)) {
        // a raised rim follows the arch and folds back to the corner
        const bulge = (t: number): Vec3 => { const e = Math.sin((Math.PI * t) / seg) ; return at(f, A[t][0] + ((left ? a : a + bw) - A[t][0]) * 0.3, A[t][1] + (g + ARC - A[t][1]) * 0.3, 0.02 + 0.1 * (1 - e * e)); };
        const u = bulge(j), v = bulge(j + 1);
        face(m.use(M.facet[1]), [p, q, v, u], out(f));
        face(m.use(M.facet[2]), [u, v, c], out(f));
      } else face(m.use(M.arch), [p, q, c], out(f));
    }
    face(m.use(M.arch), [at(f, mid, g + crown), P(a + bw, ARC, 0), P(a, ARC, 0)], out(f));
    if (lod === 0 && seen(i)) for (const [t, e, sg] of [[0, a, -1], [seg, a + bw, 1]]) {
      const q = at(f, A[t][0] + (e - A[t][0]) * 0.3, A[t][1] + (g + ARC - A[t][1]) * 0.3, 0.12);
      face(m, [at(f, A[t][0], A[t][1]), q, P(e, ARC, 0)], dir3(f, sg, 0, 1));
    }
    face(m, [P(a, spring, 0), P(s0, spring, 0), P(a, ARC, 0)], out(f));
    face(m, [P(s1, spring, 0), P(a + bw, spring, 0), P(a + bw, ARC, 0)], out(f));
    if (lod === 0) shape(m.use(M.arch), f, [[a, g + spring], ...A, [a + bw, g + spring], [a + bw, g + ARC], [a, g + ARC]], -T, true);
    if (lod === 0 || seen(i)) sweep(m.use(M.facet[0]), f, A, lod ? dg : -T, 0, true);

    // mezzanine glazing just behind the arch
    const cols = i === 4 ? 4 : 3, cw = (s1 - s0) / cols;
    if (lod === 0 || seen(i)) m.use(M.spanLow).rect(f, s0, g + MEZZ, s1, g + MEZZ + 0.8, dg);
    if (lod === 0) {
      // one pane runs up into the arch head, masked by an infill just in front of it
      m.pane(f, s0, g + MEZZ + 0.8, s1, g + crown, dg, glz(i * 20 + b));
      shape(m.use(M.arch), f, [...A, [s1, g + crown + 0.05], [s0, g + crown + 0.05]], dg + 0.12);
    } else {
      m.pane(f, s0, g + MEZZ + (seen(i) ? 0.8 : 0), s1, g + spring, dg, glz(i * 20 + b, { bars: [cols, 1] }));
      shape(m.use(coatS('#5a5450', { rough: 0.1, metal: 0.85, detail: 0, bounce: 0 })), f, A, dg);
    }
    if (lod === 0) {
      m.use(M.frame);
      for (let c = 1; c < cols; c++) { const s = s0 + c * cw, t = (s - mid) / ((s1 - s0) / 2); m.box(f, s - 0.05, g + MEZZ, dg, s + 0.05, g + spring + rise * Math.sqrt(1 - t * t), dg + 0.1, FIN); }
      m.box(f, s0, g + MEZZ + 0.75, dg, s1, g + MEZZ + 0.85, dg + 0.1, LEDGE);
      m.box(f, s0, g + spring - 0.05, dg, s1, g + spring + 0.05, dg + 0.08, LEDGE);
      m.use(M.facet[2]).box(f, s0, g + MEZZ - 0.1, -T, s1, g + MEZZ + 0.08, dg + 0.15, 49);
      // railing along the raised walkway
      if (i !== 4 && i !== 0 && i !== 7) {
        m.use(M.steel);
        for (const h of [0.55, 1.0]) beam(m, P(s0, WALK + h, -0.3), P(s1, WALK + h, -0.3), 0.05, 3);
        for (let c = 1; c < 4; c++) { const s = s0 + ((s1 - s0) * c) / 4; m.box(f, s - 0.025, g + WALK, -0.33, s + 0.025, g + WALK + 1.0, -0.28, 13); }
      }
      // downlight in the soffit
      const c = xz(f, mid, -2.1);
      face(m.use(M.lamp), [0, 1, 2, 3].map((t): Vec3 => [c[0] + Math.cos(t * 1.5708) * 0.16, g + MEZZ - 0.03, c[1] + Math.sin(t * 1.5708) * 0.16]), [0, -1, 0]);
      if (seen(i) || b % 2 === 0) m.light({ pos: P(mid, MEZZ - 0.6, -2.2), color: '#ffd6a6', intensity: 0.45, range: 6, spill: seen(i) && b % 2 === 0 });
    }
  }
  if (lod === 0 && i === 4) {
    // steps up to the corner entrance
    for (let s = 0; s < 3; s++) m.use(M.plinth).box(f, pw, g - 0.5, 0, f.len - pw, g + WALK - 0.15 * (s + 1), 0.35 * (s + 1), 29);
  }
}

/** Glazed pavilion with a ribbed, sloping canopy on the rear deck. */
function roofHouse(k: K) {
  const { m, g, lod } = k, u0 = -21, u1 = -10, v0 = -12, v1 = 6, top = 25, eave = 2.4;
  const ring = orient([W(u0, v0), W(u1, v0), W(u1, v1), W(u0, v1)]);
  const F = [lf(u0, v1, u1, v1), lf(u1, v1, u1, v0), lf(u1, v0, u0, v0), lf(u0, v0, u0, v1)];
  m.use(M.roof).cap(ring, g + top + 0.8);
  for (const f of F) {
    const P = (s: number, h: number, d: number) => at(f, s, g + h, d);
    m.use(M.back).rect(f, 0, g + DECK, f.len, g + 20);
    m.pane(f, 0, g + 20, f.len, g + top, 0, { room: 'restaurant', tint: '#4a5258', lit: 0.4, kelvin: 3000, reflect: 0.5, cell: [3, 5], litShare: 0.7, bars: [2, 1], seed: 77 });
    face(m.use(M.vault), [P(-eave, top - 1.2, eave), P(f.len + eave, top - 1.2, eave), P(f.len, top + 0.8, 0), P(0, top + 0.8, 0)], dir3(f, 0, 1, 1));
    face(m.use(M.soffit), [P(-eave, top - 1.2, eave), P(f.len + eave, top - 1.2, eave), P(f.len, top, 0), P(0, top, 0)], [0, -1, 0]);
    if (lod === 0) for (let s = 0; s <= f.len + 0.01; s += f.len / Math.round(f.len / 3)) {
      m.use(M.pier).box(f, s - 0.15, g + 20, 0, s + 0.15, g + top, 0.4, FIN);
      beam(m, P(s, top - 1.3, eave), P(s, top + 0.9, 0), 0.18);
    }
  }
}
