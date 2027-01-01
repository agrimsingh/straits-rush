import { offsetRing, pointInRing, type MeshBuilder, type Surface, type Vec3 } from '../_kit/kit';
import { F, Garden } from './foliage';
import { CF_FLOOR, FALL_A as fa, FALL_OUT, FALL_TOP as top, FD_MID, LIT_TREES, PLOTS, POOL, fallReach, fdBandFree, fromFall, plotAt, room, toTrack } from './layout';
import { POOLS, poolAt, poolCache, poolK, poolWarm } from './light';
import { CM, M } from './mats';
import { add, blob, norm, rod, section, skin, sub, type V3 } from './mesh';
import { CF, FD, MOUNTAIN, PASSAGE, Polyline, TRACK, TUBE_HALF, mix, mountainAt, sat, sstep, type P2 } from './shape';

const RECT: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const greens = [F.deep, F.mid, F.fresh, F.mid];
const blooms = [F.red, F.yellow, F.pink, F.white, F.orange, F.violet];
const lit = { glow: poolK, phase: poolWarm };

/** Outward plan normal of a closed ring at i. */
function ringOut(r: readonly (readonly [number, number])[], i: number, c: readonly [number, number]): V3 {
  const n = r.length, a = r[(i + n - 1) % n], b = r[(i + 1) % n], o = norm([b[1] - a[1], 0, a[0] - b[0]]);
  return o[0] * (r[i][0] - c[0]) + o[2] * (r[i][1] - c[1]) < 0 ? [-o[0], 0, -o[2]] : o;
}
const tierOf = (b: MeshBuilder) => (b.atLeast('ultra') ? 2 : b.atLeast('high') ? 1 : 0);

export function buildFlowerContents(b: MeshBuilder) {
  const lod = b.lod, rich = tierOf(b);
  const G = new Garden(b, lod ? (x, y, z) => { const [k, w] = poolAt(x, y, z, 1.4); return [k * 1.2, w]; } : poolCache());
  for (const g of PLOTS) {
    const { ring: bed, c, area, y, field, dry, box: [x0, z0, x1, z1] } = g;
    const edge = /South African|Australian|Succulent/.test(g.name) ? F.clay : F.stone;
    const topS = dry ? F.soil : F.massDry, t = y + 0.35;
    // Raised beds step down in terraces, each with a soft contact shadow at its foot.
    const steps = lod === 0 && y > 1 ? 2 : 1;
    const wall = { ...lit, ao: (_x: number, h: number) => mix(0.55, 0.95, sat((h - 0.2) / (t - 0.2))) };
    if (steps === 2) {
      const mid = mix(0.2, t + 0.05, 0.5), up = offsetRing(bed, -1.6);
      b.shade(wall, () => { b.extrude(edge, bed, 0.1, mid, { top: topS, smooth: 40 }); b.extrude(edge, up, mid, t + 0.05, { top: topS, smooth: 40 }); });
      for (let i = 0; i < up.length; i++) {
        const [x, z] = up[i], o = ringOut(up, i, c), near = TRACK.locate(x, z).d < 70;
        if (!near && !rich && i % 2) continue;
        G.trail([x, t + 0.05, z], o, 4.5, (t - mid) * G.r(0.8, 1.2), greens[i % 4]);
        if (i % 2 === 0) G.shrub([x + o[0] * 0.9, mid, z + o[2] * 0.9], 0.9, i % 6 ? greens[(i >> 1) % 4] : blooms[i % 5], i % 6 ? 'clump2' : 'bloom');
      }
    } else b.shade(wall, () => b.extrude(edge, bed, 0.1, t + 0.05, { top: topS, smooth: 40 }));
    if (lod === 0 && t > 0.8) for (let i = 0; i < bed.length; i++) {
      const [x, z] = bed[i];
      if (TRACK.locate(x, z).d > 70 && !rich && i % 2) continue;
      G.trail([x, steps === 2 ? mix(0.2, t, 0.5) : t, z], ringOut(bed, i, c), 5, Math.min(1.6, t * 0.6) * G.r(0.8, 1.1), greens[(i + 1) % 4]);
    }
    const count = Math.round(area / (lod === 0 ? (field ? 5 : [6.5, 5, 4.2][rich]) : field ? 20 : 45));
    let trees = 0, big0 = 0;
    const maxTrees = Math.ceil(area / 70);
    for (let i = 0, k = 0; i < count * 6 && k < count; i++) {
      const x = mix(x0, x1, b.rand()), z = mix(z0, z1, b.rand());
      if (!pointInRing(x, z, bed)) continue;
      k++;
      const free = room(FD, x, z, 2) - t - 1.5, r = b.rand(), p: V3 = [x, t, z];
      if (free < 1.5) continue;
      const big = b.pick(1.0, 1.7);
      if (field) G.bed(p, 1.3 * big, blooms[Math.floor((x * 0.8 + z * 0.6 + 400 + 2 * Math.sin(z * 0.3)) / 5) % 6]);
      else if (g.name.includes('Baobab') && r < 0.3 && free > 11 && trees < 7) { trees++; G.tree(p, Math.min(free - 3.5, 6 + r * 10), 3.6, F.sage, 'olive', 1.3, F.pale); }
      else if (g.name.includes('Succulent')) { if (r < 0.4) G.cactus(p, Math.min(free, 2 + r * 8)); else G.agave(p, 1.3 * big); }
      else if (r < 0.12 && free > 6) G.cypress(p, Math.min(free, 4 + r * 30));
      else if (r < 0.2 && free > 12 && /Californ|South American/.test(g.name)) G.palm(p, Math.min(free - 3, 8 + r * 20));
      else if (r < 0.42 && free > 8 && big0 < maxTrees) { big0++; G.tree(p, Math.min(free - 3, 3.5 + r * 8), 2.8, /South|Hall/.test(g.name) ? F.mid : F.sage, /South|Hall/.test(g.name) ? 'clump2' : 'olive'); }
      else if (dry && r < 0.7) G.agave(p, 1.2 * big);
      else if (r > 0.88) G.shrub(p, 1.3 * big, G.any(blooms), 'bloom');
      else G.shrub(p, (1.1 + r) * big, G.any([F.mid, F.sage, F.deep, F.fresh]), 'clump2');
    }
    if (field && lod === 0) for (let i = 0; i < 5; i++) G.cypress([c[0] + Math.cos(i * 1.3) * 4, t, c[1] + Math.sin(i * 1.3) * 6], 5 + i, F.sage);
  }

  // A deep band of planting inside the glazing, rising toward the middle of the hall.
  const rows: [number, number, number][] = lod === 0 ? [[3.0, 1.7, 0], [5.2, 2.0, 1], [8.5, 3.4, 2], [13, 5, 3]] : [[3.4, 7, 0], [8, 9, 1], [13, 14, 3]];
  for (const [inset, gap, row] of rows) {
    const ring = offsetRing(FD.ring, -inset), L = new Polyline([...ring, ring[0]]);
    let i = 0;
    for (let s = row * 1.3; s < L.length; s += gap * (rich ? 0.8 : 1) * G.r(0.7, 1.3), i++) {
      const [x0, z0] = L.at(s), x = x0 + G.r(-0.8, 0.8), z = z0 + G.r(-0.8, 0.8);
      if (!fdBandFree(x, z)) continue;
      const seen = TRACK.locate(x, z).d < 45 + inset;
      if (!seen && (row > 2 || i % 2)) continue;
      const plot = plotAt(x, z);
      if (plot && (row > 2 || plot.field)) continue;
      const y0 = plot ? plot.y + 0.3 : 0.2, free = room(FD, x, z, 1.4 + row * 0.4) - y0 - 0.8;
      if (free < 1.6) continue;
      const p: V3 = [x, y0, z], v = b.rand(), k = b.pick(1, 1.6);
      const r = Math.min((1.1 + row * 0.35) * k * G.r(0.8, 1.3), free * 0.75);
      if (row === 0) { if (v < 0.3) G.bed(p, r, blooms[(i >> 2) % 6]); else G.shrub(p, r, greens[i % 4], 'clump2'); }
      else if (row === 1 || free < 6) { if (v < 0.15) G.shrub(p, r, blooms[(i >> 2) % 6], 'bloom'); else if (v < 0.3) G.agave(p, r); else G.shrub(p, r, G.any(greens), v < 0.5 ? 'clump' : 'clump2'); }
      else if (v < 0.3) G.cypress(p, Math.min(free, G.r(5, 9)), G.any([F.deep, F.mid]));
      else if (v < 0.5 && free > 10) G.palm(p, Math.min(free - 2.5, G.r(7, 12)));
      else if (v < 0.85) { const cr = Math.min(G.r(2.4, 3.4), free * 0.3); G.tree(p, Math.min(free - cr, G.r(4.5, 9)), cr, G.any([F.mid, F.deep, F.fresh, F.sage]), v < 0.7 ? 'clump2' : 'olive'); }
      else G.shrub(p, r * 1.2, G.any(greens), 'clump');
    }
  }
  // Loose planting on the open floor between the beds.
  if (lod === 0) for (let i = 0, k = 0; i < 600 && k < (rich ? 110 : 70); i++) {
    const x = FD_MID[0] + G.r(-75, 75), z = FD_MID[1] + G.r(-50, 50);
    if (!fdBandFree(x, z) || plotAt(x, z) || room(FD, x, z, 2.5) < 10) continue;
    k++;
    if (k % 3 === 0) G.tree([x, 0.2, z], G.r(4, 6.5), 2.4, G.any([F.mid, F.deep, F.sage]), 'olive');
    else G.shrub([x, 0.2, z], G.r(1.2, 1.8), G.any(greens), 'clump2');
  }
  // Each pool of light has a fitting on the ground and a specimen plant standing in it.
  POOLS.forEach((q, i) => {
    if (!q.fd) return;
    const plot = plotAt(q.x, q.z), y0 = plot ? plot.y + 0.35 : 0.2, free = room(FD, q.x, q.z, 2.2) - y0 - 1.2, p: V3 = [q.x, y0, q.z];
    const o = norm([q.x - FD_MID[0], 0, q.z - FD_MID[1]]);
    if (!plot?.field) {
      if (plot?.dry && i % 2) G.agave(p, 1.4);
      else if ((i % 3 === 0 || !plot) && free > 8) G.tree(p, Math.min(free - 2.5, 3.5 + (i % 4)), 2.3, plot?.dry ? F.sage : G.any([F.mid, F.fresh]), i % 2 ? 'olive' : 'clump2', 0.3, i % 2 ? F.pale : F.bark);
      else if (i % 5 === 1 && free > 6) G.cypress(p, Math.min(free, 6), F.mid);
      else G.shrub(p, Math.min(1.3, Math.max(0.7, free * 0.5)) * b.pick(1, 1.5), G.any([F.fresh, F.mid, F.sage]), 'clump2');
    }
    if (lod === 0) G.lamp([q.x + o[0] * 1.5, y0, q.z + o[2] * 1.5], q.warm);
  });
}

/** One epiphyte on the mountain face. */
function epiphyte(G: Garden, th: number, v: number, rich: boolean) {
  const b = G.b, p = mountainAt(th, v, -0.2), o: V3 = [Math.cos(th), 0, Math.sin(th)], s = G.any(greens), r = b.rand();
  const up = norm(add(o, [0, 1, 0], 0.8)), k = b.pick(1, 2.4) * G.r(0.8, 1.5);
  G.ao = mix(0.7, 1, sat(v + 0.2));
  G.at(p, () => {
    const tang: V3 = [-o[2], 0, o[0]];
    if (b.lod) { G.puff(s, 'clump', add(p, o, 0.6), k, 3, 1, 0.9); return; }
    if (r < 0.45) G.puff(s, r < 0.2 ? 'clump' : 'clump2', add(p, o, 0.3), k, rich ? 6 : 4, 1.1, 0.8);
    else if (r < 0.72) G.spray(F.fresh, 'fern', p, k * 1.3, rich ? 7 : 5, up, 0.7, 1.1, 0.9, rich ? 2 : 1);
    else if (r < 0.82) G.spray(F.deep, 'broad', p, k * 0.55, rich ? 6 : 4, up, 0.8, 0.9, 0.75, rich ? 2 : 1);
    else if (r < 0.97) G.card(s, 'vine', add(add(p, o, 0.9), [0, -k, 0]), add([0, 0, 0], tang, k * 1.2), [o[0] * -0.2, k * 1.6, o[2] * -0.2], add(p, o, -2));
    else G.puff(G.any([F.pink, F.red, F.white, F.orange]), 'bloom', add(p, o, 0.5), k * 0.7, 4, 1, 0.8);
  });
  G.ao = 1;
}

export function buildCloudInterior(b: MeshBuilder, leaves: MeshBuilder) {
  const lod = b.lod, G = new Garden(leaves, poolCache());
  const ring = CF.ring.filter((_, i) => i % 2 === 0);
  b.shade({ ao: 0.85, glow: poolK }, () => b.cap(M.floor, offsetRing(ring, -0.2), 0.02));
  // Planted ground cover over most of the floor.
  leaves.shade({ ...lit, ao: 0.8 }, () => {
    const cover = offsetRing(CF.ring.filter((_, i) => i % 3 === 0), -1.5);
    leaves.cap(F.mass, cover, 0.04);
  });

  // Mountain.
  const nt = b.pick(36, 20), nv = b.pick(16, 10);
  const P: V3[][] = [];
  for (let i = 0; i <= nv; i++) { const r: V3[] = []; for (let j = 0; j <= nt; j++) r.push(mountainAt(((j % nt) / nt) * Math.PI * 2, i / nv)); P.push(r); }
  P.push(P[nv].map((p): V3 => [mix(p[0], MOUNTAIN.c[0] + MOUNTAIN.lean, 0.98), Math.min(MOUNTAIN.h, p[1] + 0.5), mix(p[2], MOUNTAIN.c[1] - 7, 0.98)]));
  for (const p of P[0]) p[1] = -0.5;
  const outM = (p: Vec3): V3 => [p[0] - MOUNTAIN.c[0], 6, p[2] - MOUNTAIN.c[1]];
  b.shade({ glow: poolK, ao: (_x, y) => mix(0.6, 1, sat(y / 30)) }, () => skin(b, CM.moss, P, { closeJ: true, outward: outM }));
  const tier = tierOf(leaves), n = b.pick([1700, 2600, 3400][tier], 320);
  for (let i = 0; i < n; i++) {
    const th = b.rand() * 6.283, v = b.rand() * 0.97;
    if (v < 0.88 && fromFall(th) < mix(0.3, 0.36, v) + 0.06 * Math.sin(v * 23 + (Math.sin(th - fa) > 0 ? 2 : 0))) continue;
    // Denser on the faces the main line sees.
    epiphyte(G, th, v, tier > 0 || Math.cos(th - 0.2) > 0.5);
  }
  // Trees on the summit.
  for (let i = 0; i < b.pick(7, 3); i++) {
    const p = mountainAt(i * 2.4, 0.93, -1), free = CF.heightAt(p[0], p[2]) - p[1] - 2;
    if (free > 4) G.tree(p, Math.min(free - 2.5, 3 + (i % 3)), 2.2, greens[i % 4], 'clump2', 0.18);
  }

  // Waterfall over a broken rock face.
  const fx = Math.cos(fa), fz = Math.sin(fa);
  const nr = b.pick(28, 12), nc = b.pick(10, 6);
  const crag = (i: number, j: number) => Math.abs((Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1);
  const wet: V3[][] = Array.from({ length: nr + 1 }, (_, i) => Array.from({ length: nc + 1 }, (_, j) => {
    const u = (j / nc) * 2 - 1, v = mix(0, 0.86, i / nr);
    // Strata step out and back; the edges tuck into the moss.
    const ledge = 0.5 * Math.sin(v * 31 + u * 2.5 + Math.sin(u * 5)) + 0.5, edge = 1 - sstep(0.7, 1, Math.abs(u));
    return mountainAt(fa + u * mix(0.4, 0.5, v / 0.86), v, mix(-0.6, 0.25 + ledge * 0.5 + crag(i >> 1, j) * 0.35, edge));
  }));
  for (const p of wet[0]) p[1] = -0.5;
  b.shade({ tint: (x, y, z) => 0.55 + 0.35 * crag(Math.round(y * 0.6), Math.round((x + z) * 0.7)), glow: (_x, y) => mix(1, 0.35, sat(y / 30)) }, () => skin(b, CM.rock, wet, { outward: outM }));
  const at = (d: number, o: number, y: number): V3 => [top[0] + fx * d - fz * o, y, top[2] + fz * d + fx * o];
  const streams: [number, number, number][] = lod === 0 ? [[0, 1.9, 0], [-2.1, 1.1, 0.02], [2.2, 1.2, 0.01], [-3.6, 0.7, 0.1], [3.7, 0.7, 0.08], [1.1, 0.8, 0.3], [-1.2, 0.8, 0.45]] : [[0, 2.4, 0], [-2.8, 1.3, 0.05], [2.8, 1.3, 0.05]];
  for (const [o, w, drop] of streams) {
    const rows = b.pick(16, 8), cols = b.pick(4, 2);
    for (let layer = 0; layer < (lod === 0 && w > 1.5 ? 3 : lod === 0 && w > 1 ? 2 : 1); layer++) {
      const grid: V3[][] = []; let d = 0;
      for (let i = 0; i <= rows; i++) {
        const t = i / rows, y = mix(top[1] - drop * 30, 0.3, t);
        d = Math.max(d, fallReach(Math.max(0.02, y / MOUNTAIN.h)) + 0.8 * Math.sqrt(t));
        const ww = w * (1 + t * 0.4);
        // Each layer bows outward; the third is turned across the flow to give the stream depth.
        grid.push(Array.from({ length: cols + 1 }, (_, j) => {
          const u = (j / cols) * 2 - 1;
          return layer === 2 ? at(d + 0.8 + u * ww * 0.5, o, y) : at(d + layer * 0.6 + (1 - u * u) * ww * 0.4, o + u * ww, y);
        }));
      }
      emitStrip(b, layer ? M.fallThin : M.fall, grid, (i, j) => [o * 3 + layer * 11 + (j / cols) * w * 2, i / rows], (j) => j / cols);
    }
  }
  // Plants crowd the lip and both edges of the channel.
  for (let i = 0; i < b.pick(70, 14); i++) {
    const v = b.rand() * 0.9, sg = i % 2 ? 1 : -1;
    epiphyte(G, fa + sg * (v > 0.85 ? b.rand() * 0.4 : mix(0.3, 0.37, v) + b.rand() * 0.06), v, false);
  }
  const disc = (r: number, m = 18): P2[] => Array.from({ length: m }, (_, i) => [POOL[0] + Math.cos((i / m) * 6.283) * r, POOL[1] + Math.sin((i / m) * 6.283) * r]);
  b.extrude(CM.rock, disc(5.6), 0, 0.5, { top: CM.water });
  if (lod === 0) for (let i = 0; i < 12; i++) { const a = fa + 1.2 + i * 0.33; blob(b, CM.rock, [POOL[0] + Math.cos(a) * 5.6, 0.3, POOL[1] + Math.sin(a) * 5.6], [1.1, 0.8, 1.0], 6, 0.3, i, 0.6); }
  for (let i = 0; i < b.pick(6, 3); i++) {
    const c = at(FALL_OUT + 1 + b.rand() * 3, (b.rand() - 0.5) * 8, 1.5 + b.rand() * 3), a = i * 1.1, r = 3 + b.rand() * 2.5;
    const x: V3 = [Math.cos(a) * r * 1.3, 0, Math.sin(a) * r * 1.3];
    b.shade({ phase: i * 0.37 }, () => skin(b, M.mist, [[add(add(c, x, -1), [0, -r, 0]), add(add(c, x, 1), [0, -r, 0])], [add(add(c, x, -1), [0, r, 0]), add(add(c, x, 1), [0, r, 0])]], { uv: (ii, j) => [j, ii] }));
  }

  // Aerial walkways: the upper Cloud Walk and the lower Treetop Walk.
  const walk = (t0: number, t1: number, y0: number, y1: number, bulge: (f: number) => number) => {
    const m = b.pick(36, 20), pts: V3[] = [];
    for (let i = 0; i <= m; i++) {
      const f = i / m, th = fa + mix(t0, t1, f), y = mix(y0, y1, f);
      const q0 = mountainAt(th, y / MOUNTAIN.h, 0), [cx, cz] = MOUNTAIN.c;
      let base = 0; for (let k = -4; k <= 4; k++) { const q = mountainAt(th + k * 0.08, y / MOUNTAIN.h); base += Math.hypot(q[0] - cx, q[2] - cz) / 9; }
      let r = mix(Math.hypot(q0[0] - cx, q0[2] - cz) - 1, base + bulge(f), sstep(0, 0.12, Math.min(f, 1 - f)));
      while (r > 6 && CF.heightAt(cx + Math.cos(th) * (r + 1.5), cz + Math.sin(th) * (r + 1.5)) < y + 4) r -= 0.5;
      while (r > 6 && y < 14 && PASSAGE.locate(cx + Math.cos(th) * r, cz + Math.sin(th) * r).d < TUBE_HALF + 3) r -= 0.5;
      pts.push([cx + Math.cos(th) * r, y, cz + Math.sin(th) * r]);
    }
    const st = (o: number, dy: number, hw: number, hd: number) => pts.map((p, i) => {
      const t = norm(sub(pts[Math.min(m, i + 1)], pts[Math.max(0, i - 1)])), r = norm([-t[2], 0, t[0]]);
      return { p: add(add(p, r, o), [0, dy, 0]), r, u: [0, 1, 0] as V3, hw, hd };
    });
    b.shade({ glow: 0.6 }, () => { section(b, CM.deck, st(0, 0, 1.1, 0.22), RECT); section(b, CM.deckGlow, st(0, -0.28, 0.8, 0.06), RECT); });
    if (lod === 0) b.shade({ glow: 0.35 }, () => section(b, CM.ledWarm, st(0, -0.36, 0.12, 0.03), RECT));
    if (lod === 0) {
      for (const o of [-1.05, 1.05]) {
        section(b, CM.deck, st(o, 1.1, 0.05, 0.05), RECT);
        skin(b, CM.rail, st(o, 0.2, 0, 0).map((q) => [q.p, add(q.p, [0, 0.9, 0])]), { uv: (i, j) => [i * 2, j + 1] });
      }
      for (let i = 3; i < m - 2; i += 4) for (const o of [-1, 1]) {
        const q = st(o, 0, 0, 0)[i].p, roof = CF.heightAt(q[0], q[2]);
        if (roof > q[1] + 3) rod(b, CM.alu, q, [q[0], roof, q[2]], 0.06);
      }
    }
  };
  walk(0.5, 4.6, 31, 26, (f) => 4 + 9 * Math.abs(Math.sin(f * Math.PI * 2.5)));
  walk(1.0, 5.6, 18, 15, (f) => 4 + 5 * Math.sin(f * Math.PI * 3) ** 2);

  // Ferns and lit undergrowth between the vegetation system's plants.
  CF_FLOOR.forEach((s, i) => {
    const p: V3 = [s.x, 0, s.z];
    if (lod && i % 3) return;
    const k = b.pick(1, 1.8);
    if (s.kind === 'low') {
      if (!lod && !tier && i % 2 && TRACK.locate(s.x, s.z).d > 45) return;
      if (s.v >= 0.7) { if (i % 3 === 0) G.broadleaf(p, s.r * k); else if (i % 7 === 1) G.shrub(p, s.r * 0.8 * k, blooms[i % 6], 'bloom'); else G.fern(p, s.r * 1.1 * k); }
      else if (lod) G.shrub(p, s.r * k, greens[i % 4]);
    } else if (s.kind === 'tall' && i % 2 === 0) G.treeFern([s.x + 1.2, 0, s.z + 0.8], Math.min(s.h, 3 + s.v * 2.5));
    else if (i % 2 === 0) G.fern([s.x - 1, 0, s.z + 1], 1.6 * k, F.mid);
  });
  // Uplit trees along the side facing the main line.
  LIT_TREES.forEach((t, i) => {
    const { u } = toTrack(t.x, t.z);
    G.feature([t.x, 0, t.z], t.h, t.r, [u[0], 0, u[1]], [0, 1, 0, 2][i % 4]);
  });
  // Tree ferns clinging to the lower slopes.
  for (let i = 0; i < b.pick(14, 4); i++) {
    const th = 0.6 + (i / b.pick(14, 4)) * 5 + fa, p = mountainAt(th, 0.08 + 0.3 * ((i * 0.61) % 1), -0.5);
    G.treeFern(p, 2.5 + (i % 3));
  }
}

/** Downward strip whose per-vertex glow channel carries the position across it. */
function emitStrip(b: MeshBuilder, s: Surface, P: V3[][], uv: (i: number, j: number) => [number, number], across: (j: number) => number) {
  const nj = P[0].length, id: number[][] = [];
  b.begin(s);
  P.forEach((r, i) => {
    id.push(r.map((p, j) => {
      const n = norm([P[i][Math.min(nj - 1, j + 1)][2] - P[i][Math.max(0, j - 1)][2], 0, P[i][Math.max(0, j - 1)][0] - P[i][Math.min(nj - 1, j + 1)][0]]);
      const t = uv(i, j); let k = 0;
      b.shade({ glow: across(j), phase: 0 }, () => { k = b.vert(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1]); });
      return k;
    }));
    if (i) for (let j = 0; j < nj - 1; j++) { b.tri(id[i - 1][j], id[i][j + 1], id[i][j]); b.tri(id[i - 1][j], id[i - 1][j + 1], id[i][j + 1]); }
  });
}
