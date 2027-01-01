// Trunk and branches of the city angsana and yellow flame. The main limbs survive on every level.
import { Rng, anyPerp, clamp01, cross, dot, len, madd, mix, norm, sub, type V3 } from '../../../core/build';
import type { Form, Frame } from './frame';
import { TAU, chains, dirAE, type Node } from './grow';
import { Mesher } from './mesh';
import { Field, frames, noise3, simplify, type Capsule } from './skin';
import type { Volume } from './volume';

export interface WoodOpts { wood: number[]; skin: number; tile: number; moss: number; bark: number; lichen: number }

export function frameWood(F: Frame, K: WoodOpts, vol: Volume) {
  const T = F.T, N = T.n, h = T.h as Form, flame = h.sp === 'flame', r = new Rng(`wood:${h.seed}`), ph = r.range(0, 40);
  const CH = chains(T), TILE = K.tile;
  const col = (m: Mesher, p: V3, n: V3, ao: number) => {
    const q = vol.sample(madd(p, n, 0.5)), e = clamp01(0.5 + q[0] * 1.2);
    const big = noise3(p[0] * 0.6 + ph, p[1] * 0.45, p[2] * 0.6), fine = noise3(p[0] * 2.2, p[1] * 1.1 + ph, p[2] * 2.2);
    const foot = 0.7 + 0.3 * clamp01(p[1] / 1.0);
    const k = foot * (1 + big * 0.15 + fine * 0.08) * (0.65 + 0.35 * ao) * (0.95 + 0.15 * e) * K.bark;
    const mo = clamp01((n[1] - 0.25) * 1.5) * clamp01(0.5 + big) * clamp01((p[1] - 2) / 2) * K.moss;
    const li = K.lichen * clamp01((noise3(p[0] * 1.4 + 7, p[1] * 1.1 + ph, p[2] * 1.4) - 0.1) * 3);
    m.color(k * (1 - 0.3 * mo) * (1 + 0.22 * li), k * (1 + 0.05 * mo) * (1 + 0.27 * li), k * (1 - 0.45 * mo) * (1 + 0.3 * li), clamp01((0.7 + 0.3 * ao) * (0.85 + 0.15 * e) * (0.8 + 0.2 * clamp01(p[1]))));
  };

  const flare = (y: number) => 1 + (flame ? 0.3 : 0.15) * Math.pow(clamp01(1 - y / (flame ? 0.8 : 1.6)), 1.8);
  const caps: Capsule[] = [], cut = new Map<number[], number>(), skinY = h.fork + 2.2;
  CH.forEach((ch, ci) => {
    if (N[ch[1]].r < h.tr * 0.3 || N[ch[0]].p[1] > h.fork + 0.3) return;
    let e = 1;
    while (e < ch.length - 1 && N[ch[e]].p[1] < skinY && e < 16) e++;
    if (e < 3) return;
    cut.set(ch, e);
    if (ci === 0) caps.push({ a: [0, -1, 0], b: N[0].p, r0: h.tr * flare(-0.4), r1: h.tr * flare(-0.4), group: 0, d0: -0.6 });
    for (let i = 0; i < e; i++) {
      const A = N[ch[i]], B = N[ch[i + 1]], f = (y: number) => (ci ? 1 : flare(y));
      caps.push({ a: A.p, b: B.p, r0: i === 0 && ci ? B.r : A.r * f(A.p[1]), r1: B.r * (i === e - 1 ? 0.75 : f(B.p[1])), group: ci, d0: A.dist });
    }
  });
  const a0 = r.range(0, TAU), fins = flame ? 5 : 7;
  for (let i = 0; i < fins; i++) {
    const a = a0 + ((i + r.range(-0.3, 0.3)) / fins) * TAU, d = dirAE(a, 0);
    if (flame) {
      caps.push({ a: madd([0, 0.7, 0], d, h.tr * 0.6), b: madd([0, -0.2, 0], d, h.tr * r.range(1.6, 2.0)), r0: h.tr * 0.4, r1: h.tr * 0.22, group: 1000 + i, d0: 0 });
      continue;
    }
    // Plank buttress: a concave fin that runs up into a flute of the trunk.
    const reach = h.tr * r.range(2.5, 3.3), hi = r.range(1.6, 2.6), th = Math.max(0.11, h.tr * 0.3), bend = r.gauss() * 0.15;
    const edge = (u: number): V3 => madd([0, hi * (1 - u) ** 1.5 - 0.1 * u, 0], dirAE(a + bend * u, 0), h.tr * 0.75 + (reach - h.tr * 0.75) * u);
    for (let j = 0; j < 6; j++) {
      const p = edge(j / 6), q = edge((j + 1) / 6);
      caps.push({ a: p, b: q, r0: th * (1.15 - j * 0.07), r1: th * (1.08 - j * 0.07), group: 1000 + i, d0: 0 });
      caps.push({ a: q, b: [q[0] * 0.8, -0.5, q[2] * 0.8], r0: th, r1: th * 1.4, group: 1000 + i, d0: 0 });
    }
    caps.push({ a: edge(0), b: madd([0, h.fork * r.range(0.8, 1.05), 0], d, h.tr * 0.8), r0: th * 1.3, r1: th * 0.8, group: 1000 + i, d0: 0 });
  }
  const field = new Field(caps, flame ? 0.05 : 0.06, flame ? 0.25 : 0.24, (x, y, z) => {
    const ang = Math.atan2(z, x), w = clamp01((skinY - 0.5 - y) / 1.5);
    return w * ((flame ? 0.015 : 0.035) * noise3(x * 2 + ph, y * 0.8, z * 2) + (flame ? 0.012 : 0.07) * Math.sin(ang * 7 + ph + y * 0.5) * clamp01(1.2 - y / (h.fork + 1)));
  }, 0.5);
  const dense = field.mesh(), keep: number[] = [];
  for (let i = 0; i < dense.idx.length; i += 3) if ([0, 1, 2].some((k) => dense.pos[dense.idx[i + k] * 3 + 1] > -0.35)) keep.push(dense.idx[i], dense.idx[i + 1], dense.idx[i + 2]);
  const fr = frames(caps);
  const emitSkin = (m: Mesher, tris: number) => {
    const idx = simplify(dense.pos, Uint32Array.from(keep), tris), P = (i: number): V3 => [dense.pos[i * 3], dense.pos[i * 3 + 1], dense.pos[i * 3 + 2]];
    const info = new Map<number, { n: V3; ao: number }>(), made = new Map<string, number>();
    m.motion(0.03, 0, 0);
    for (let t = 0; t < idx.length; t += 3) {
      const ids = [idx[t], idx[t + 1], idx[t + 2]], ps = ids.map(P);
      let gi = field.nearest(mix(mix(ps[0], ps[1], 0.5), ps[2], 0.33)).c.group;
      if (gi >= 1000) gi = 0;
      const G = fr.get(gi)!, reps = Math.max(1, Math.round((TAU * G.r) / TILE));
      // Sides of buttress fins face across the trunk's unwrap, so they take a flat projection with upright grain.
      const fn = norm(cross(sub(ps[1], ps[0]), sub(ps[2], ps[0]))), mid = mix(mix(ps[0], ps[1], 0.5), ps[2], 0.33);
      const flat = gi === 0 && Math.hypot(mid[0], mid[2]) > h.tr * 1.15 && Math.abs(fn[0] * mid[0] + fn[2] * mid[2]) / Math.hypot(mid[0], mid[2]) < 0.6;
      const ax = flat ? (Math.abs(fn[0]) > Math.abs(fn[2]) ? 2 : 0) : 1;
      const uv = ps.map((p) => {
        if (flat) return [p[ax] / TILE / reps, p[1] / TILE];
        const { c, t: u } = field.nearest(p, gi), q = sub(p, mix(c.a, c.b, u));
        return [Math.atan2(dot(q, G.b), dot(q, G.n)) / TAU, (gi === 0 ? p[1] : c.d0 + u * len(sub(c.b, c.a))) / TILE];
      });
      const vs = ids.map((vi, k) => {
        const w = flat ? 0 : uv[k][0] - uv[0][0] > 0.5 ? -1 : uv[k][0] - uv[0][0] < -0.5 ? 1 : 0, key = `${vi}:${gi}:${w}:${ax}`;
        let o = made.get(key);
        if (o !== undefined) return o;
        let I = info.get(vi);
        if (!I) { const n = field.grad(ps[k], 0.08); info.set(vi, (I = { n, ao: field.ao(ps[k], n) })); }
        col(m, ps[k], I.n, I.ao);
        made.set(key, (o = m.vert(ps[k][0], ps[k][1], ps[k][2], I.n[0], I.n[1], I.n[2], (uv[k][0] + w) * reps + gi * 0.37, uv[k][1])));
        return o;
      });
      m.tri(vs[0], vs[1], vs[2]);
    }
  };

  const tube = (m: Mesher, pts: V3[], rad: number[], ns: Node[], sides: number, rough: boolean) => {
    let n = anyPerp(norm(sub(pts[1], pts[0])));
    const circ = (TAU * rad[0]) / TILE, us = circ > 0.7 ? Math.max(1, Math.round(circ)) : Math.max(0.12, circ), b0 = m.n;
    let vv = ns[1].dist / TILE;
    for (let i = 0; i < pts.length; i++) {
      const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      n = norm(madd(n, t, -dot(n, t)));
      const bb = cross(t, n);
      if (i) vv += len(sub(pts[i], pts[i - 1])) / TILE;
      m.motion(ns[i].bend, ns[Math.max(1, i)].phase, ns[i].osc);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * TAU, d = madd([n[0] * Math.cos(a), n[1] * Math.cos(a), n[2] * Math.cos(a)], bb, Math.sin(a));
        const p = madd(pts[i], d, rad[i] * (rough ? 1 + 0.08 * noise3(pts[i][0] * 1.5 + d[0] * 1.4, pts[i][1] * 1.5 + d[1] * 1.4, pts[i][2] * 1.5 + d[2] * 1.4) : 1));
        col(m, p, d, 1);
        m.vert(p[0], p[1], p[2], d[0], d[1], d[2], (k / sides) * us + ns[1].phase, vv);
      }
      if (i) for (let k = 0; k < sides; k++) { const q = b0 + (i - 1) * (sides + 1) + k; m.quad(q, q + 1, q + sides + 2, q + sides + 1); }
    }
  };

  // Heaviest branches first, so every level keeps the limbs that carry the crown.
  const order = CH.slice().sort((a, b) => N[b[1]].load - N[a[1]].load || N[b[1]].r - N[a[1]].r);
  return (lod: number) => {
    const m = new Mesher(), drawn = new Set<number>();
    if (lod === 0) emitSkin(m, K.skin);
    for (const ch of order) {
      const root = ch === CH[0];
      if (!root && !drawn.has(ch[0])) continue;
      const r0 = N[ch[1]].r, rel = r0 / h.tr;
      if (r0 < [0.016, 0.03, 0.055, 0.1][lod] * (flame ? 0.8 : 1)) break;
      const s0 = lod === 0 && cut.has(ch) ? cut.get(ch)! - 2 : 0;
      const sides = lod === 0 ? (rel > 0.5 ? 9 : rel > 0.3 ? 7 : r0 > 0.07 ? 5 : r0 > 0.04 ? 4 : 3) : lod === 1 ? (root ? 8 : rel > 0.4 ? 5 : r0 > 0.08 ? 4 : 3) : lod === 2 ? (root ? 6 : rel > 0.4 ? 4 : 3) : root ? 5 : 3;
      const stride = lod === 0 ? (rel > 0.3 ? 1 : r0 > 0.05 ? 2 : 3) : lod === 1 ? (rel > 0.4 ? 2 : 3) : lod === 2 ? (rel > 0.4 ? 3 : 5) : 6;
      let end = ch.length - 1;
      while (end > s0 + 1 && N[ch[end]].r < [0.014, 0.025, 0.045, 0.08][lod] * (flame ? 0.8 : 1)) end--;
      const ix: number[] = [];
      for (let i = s0; i < end; i += stride) ix.push(i);
      ix.push(end);
      if (lod && lod < 3 && root) for (const i of [1, 3]) if (i < end && !ix.includes(i)) ix.splice(ix.findIndex((q) => q > i), 0, i);
      if (ix.length < 2 || m.tris + (ix.length - 1) * sides * 2 > K.wood[lod]) continue;
      for (let i = 0; i <= end; i++) drawn.add(ch[i]);
      const rad = ix.map((i, j) => {
        const n = N[ch[i]];
        let q = j === 0 ? (s0 > 0 ? n.r * 0.85 : root ? h.tr : r0 * 1.1) : n.r;
        if (root && n.sys < 0) q *= flare(n.p[1]) * (flame ? 1 : 1 + 0.5 * clamp01(1 - n.p[1] / 1.2));
        if (j === ix.length - 1 && (lod || end === ch.length - 1)) q *= 0.6;
        return lod >= 2 ? Math.max(q, 0.05) : q;
      });
      tube(m, ix.map((i) => N[ch[i]].p), rad, ix.map((i) => N[ch[i]]), sides, lod === 0 && sides >= 7);
    }
    return m;
  };
}
