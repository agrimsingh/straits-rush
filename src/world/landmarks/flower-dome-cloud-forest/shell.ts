import { offsetRing, ringCentroid, type MeshBuilder, type Vec3 } from '../_kit/kit';
import { BED_Y, STRIP, VERGES, WALK_IN, bedFrom, hasBed, vergeAt, type Verge } from './layout';
import { poolAt } from './light';
import { cmArc, cmArchId, cmGirder, cmGraze, type Station } from './conservatories-mat-geo';
import { CM, M, cmRib } from './mats';
import { add, cross, lrp, norm, rod, section, skin, skinNormals, sub, type V3 } from './mesh';
import { FD_DOOR, PASSAGE, TUBE_H, TUBE_HALF, mix, mouthS, pushOut, sat, tubeK, tubeLocal, tubeSection, type Arch, type Chord, type Dome, type P2 } from './shape';

/** Frame of the Flower Dome entrance: local x across, z outward. */
const DL = Math.hypot(0.45, 0.89), DX = 0.45 / DL, DZ = 0.89 / DL;
export const DOOR_HALF = 5, DOOR_TOP = 3.6;
const doorX = (p: Vec3) => (p[0] - FD_DOOR[0]) * DZ - (p[2] - FD_DOOR[1]) * DX;
const doorZ = (p: Vec3) => (p[0] - FD_DOOR[0]) * DX + (p[2] - FD_DOOR[1]) * DZ;
const inDoor = (p: Vec3, pad = 0) => p[1] < DOOR_TOP + pad && Math.abs(doorX(p)) < DOOR_HALF + pad && Math.abs(doorZ(p)) < 8 + pad;
/** Slide a glazing vertex inside the vestibule out to its nearest edge. */
function clearDoor(p: V3): V3 {
  if (!inDoor(p)) return p;
  const x = doorX(p), z = doorZ(p);
  if (DOOR_TOP - p[1] < DOOR_HALF - Math.abs(x) && p[1] > 1.5) return [p[0], DOOR_TOP, p[2]];
  const nx = Math.sign(x || 1) * DOOR_HALF;
  return [FD_DOOR[0] + DZ * nx + DX * z, p[1], FD_DOOR[1] - DX * nx + DZ * z];
}

/** True where the Cloud Forest glazing is opened for the passage. */
export function inOpening(p: Vec3, pad = 0.6) {
  if (p[1] > TUBE_H + pad) return false;
  const [o, y] = tubeLocal(p);
  return tubeK(o, y, pad) < 1;
}

const RECT: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/** Evenly resample a run of arch stations. */
function resample(run: Arch['pts'], n: number) {
  const cum = [0];
  for (let i = 1; i < run.length; i++) cum.push(cum[i - 1] + Math.hypot(run[i].s - run[i - 1].s, run[i].y - run[i - 1].y));
  const L = cum[cum.length - 1], out: Arch['pts'] = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (k < run.length - 2 && cum[k + 1] < s) k++;
    const a = run[k], c = run[k + 1], f = sat((s - cum[k]) / (cum[k + 1] - cum[k] || 1));
    out.push({ s: mix(a.s, c.s, f), y: mix(a.y, c.y, f), hd: mix(a.hd, c.hd, f), t: mix(a.t, c.t, f), gapS: mix(a.gapS, c.gapS, f), gapY: mix(a.gapY, c.gapY, f) });
  }
  return { out, L };
}

function stations(bays: number, capE: number, capW: number, per: number) {
  const o: number[] = [], nc = Math.max(2, Math.round(per * 1.5));
  for (let i = 0; i < nc; i++) o.push(-capE + 0.06 + ((capE - 0.06) * i) / nc);
  for (let i = 0; i < bays * per; i++) o.push(i / per);
  for (let i = 0; i <= nc; i++) o.push(bays + ((capW - 0.06) * i) / nc);
  return o;
}
const tAt = (j: number, n: number) => mix(j / n, 0.5 - 0.5 * Math.cos((Math.PI * j) / n), 0.6);

export function buildShell(b: MeshBuilder, D: Dome) {
  const lod = b.lod, cutOn = D.spec.id === 'cf' && lod < 2, doorOn = D.spec.id === 'fd' && lod === 0;
  const cut = (p: Vec3, pad: number) => (cutOn ? inOpening(p, pad) : doorOn && inDoor(p, pad > 1 ? pad : 0));
  const ctr = ringCentroid(D.ring);
  const out = (p: Vec3): V3 => [p[0] - ctr[0], p[1] + 4, p[2] - ctr[1]];

  // Glazing, bay by bay so the pane grid converges with the arches.
  const groups: [number, number, boolean][] = [[-D.capE + 0.06, 0, true]];
  if (lod === 2) {
    const st = stations(D.bays, D.capE, D.capW, 1), nv = 9;
    const P = st.map((s) => Array.from({ length: nv + 1 }, (_, j) => D.at(s, tAt(j, nv))));
    P.unshift(P[0].map(() => D.at(-D.capE, 0.5))); P.push(P[0].map(() => D.at(D.bays + D.capW, 0.5)));
    b.shade({ glow: (x, y, z) => 0.4 + 1.6 * poolAt(x, y * 0.6, z, D.spec.id === 'fd' ? 3 : 1.6)[0] }, () => skin(b, M.glassFar, P, { outward: out, uv: (i, j) => [i * 12, P[i][j][1]] }));
  } else {
    for (let i = 0; i < D.bays; i++) groups.push([i, i + 1, false]);
    groups.push([D.bays, D.bays + D.capW - 0.06, true]);
    const nv0 = b.pick(32, 24);
    for (const [s0, s1, cap] of groups) {
      let fine = false;
      let nu = cap ? b.pick(8, 4) : b.pick(4, 2);
      const mid = D.chord((s0 + s1) / 2);
      if (cutOn || doorOn) {
        // finer tessellation around the openings
        for (let k = 0; k <= 24; k++) for (const cc of [mid, D.chord(s0), D.chord(s1)]) { const p = D.on(cc, (k / 24) * cc.L, D.yOn(cc, k / 24)); if (cut(p, 6)) { nu = b.pick(10, 6); fine = true; } }
      }
      const cs: Chord[] = Array.from({ length: nu + 1 }, (_, i) => D.makeChord(mix(s0, s1, i / nu)));
      const nv = fine ? b.pick(56, 36) : nv0;
      const P = cs.map((c) => Array.from({ length: nv + 1 }, (_, j) => D.on(c, tAt(j, nv) * c.L, D.yOn(c, tAt(j, nv)))));
      const inside = fine ? P.map((r) => r.map((p) => cut(p, 0.3))) : null;
      const w = Math.hypot(P[nu][Math.round(nv * 0.7)][0] - P[0][Math.round(nv * 0.7)][0], P[nu][Math.round(nv * 0.7)][2] - P[0][Math.round(nv * 0.7)][2]);
      // Bays share a nominal 10 m width so one shade sail spans each; caps keep true metres.
      const U = cap ? Math.max(2, Math.round(w / 5)) * 5 : 10;
      const V = [0]; const ref = P[cap ? (s0 < 0 ? nu : 0) : 0];
      for (let j = 1; j <= nv; j++) V.push(V[j - 1] + Math.hypot(...sub(ref[j], ref[j - 1])));
      const skip = inside ? (i: number, j: number) => inside[i][j] && inside[i + 1][j] && inside[i + 1][j + 1] && inside[i][j + 1] : undefined;
      const Q = !inside ? P : P.map((r) => r.map((p) => (cutOn ? pushOut(p, 0.3) : clearDoor(p))));
      // Triangular shade sails on the southern slope; the glass shader reads their extent from an offset in u.
      // The last metres of the extent only vary which sails are open, in runs of three bays.
      const shadeU = cap ? 0 : 500 * (Math.min(21, Math.floor(V[Math.round(nv * 0.64)] / 9)) * 9 + (Math.floor(s0 / 3) % 3) + (D.spec.id === 'cf' ? 0 : 200));
      const sp = D.spec.id === 'fd' ? 2.2 : 1.3, bayV = 1000 * (Math.round(s0) + 3);
      b.shade({ glow: (x, y, z) => (D.spec.id === 'fd' ? 0.03 : 0.07) * Math.max(0, poolAt(x, y * 0.55, z, sp)[0] - 0.08), phase: (x, y, z) => poolAt(x, y * 0.55, z, sp)[1] }, () => skin(b, D.spec.id === 'cf' ? CM.glassCF : M.glass, Q, { uv: (i, j) => [(i / nu) * U + shadeU, V[j] + bayV], outward: out, skip }));
      // Gridshell members just inside the glass, set in along the surface normal.
      if (lod === 0 || !cap) {
        const { N } = skinNormals(P, false, out);
        const stepT = b.pick(2, 4) * (fine ? 2 : 1);
        const seg = (ids: [number, number][], w: number, d: number, to = b) => {
          let cur: [V3, V3][] = [];
          for (const [i, j] of ids) {
            const q = add(P[i][j], N[i][j], -0.08);
            if (fine && cut(q, 0.8)) { if (cur.length > 1) member(to, cur, w, d); cur = []; } else cur.push([q, N[i][j]]);
          }
          if (cur.length > 1) member(to, cur, w, d);
        };
        const col = (i: number) => P[i].map((_, j) => [i, j] as [number, number]).filter((_, k) => k % 2 === 0 || k === nv);
        const gridGlow = { glow: (x: number, y: number, z: number) => 0.03 + 0.3 * poolAt(x, y * 0.6, z, sp)[0] };
        const across = (j: number) => (fine ? P.map((_, i) => i).filter((i) => i % 2 === 0) : lod === 0 ? [0, Math.ceil(nu / 2), nu] : [0, nu]).map((i) => [i, j] as [number, number]);
        b.shade(gridGlow, () => {
          if (!cap) seg(col(0), 0.12, b.pick(0.45, 0.6));
          if (!cap && s1 === D.bays) seg(col(nu), 0.12, b.pick(0.45, 0.6));
          if (cap && lod === 0) for (const q of [0.25, 0.5, 0.75]) seg(col(Math.round(nu * q)), 0.09, 0.3);
          const gapT = lod === 0 ? stepT * 2 : stepT;
          for (let j = gapT; j < nv; j += gapT) seg(across(j), 0.08, b.pick(0.32, 0.4));
        });
        // The finer half of the gridshell is for high and ultra.
        b.detail('high', (d) => d.shade(gridGlow, () => {
          if (!cap) seg(col(Math.round(nu / 2)), 0.07, 0.28, d);
          for (let j = stepT; j < nv; j += stepT * 2) seg(across(j), 0.07, 0.28, d);
        }), { light: 'none' });
        // Diagonal bracing in the end caps.
        if (cap && lod === 0) b.shade(gridGlow, () => {
          const dj = fine ? 6 : 4, di = fine ? 2 : 1;
          for (let i = 0; i + di <= nu; i += di) for (let j = dj; j + dj < nv; j += dj) {
            const p = add(P[i][j], N[i][j], -0.15), q = add(P[i + di][j + dj], N[i + di][j + dj], -0.15);
            if (!(fine && (cut(p, 2.5) || cut(q, 2.5)))) rod(b, CM.grid, p, q, 0.06);
          }
        });
        // Ultra adds the remaining mullions.
        if (!cap && !fine) b.detail('ultra', (d) => d.shade(gridGlow, () => { seg(col(1), 0.06, 0.23, d); seg(col(3), 0.06, 0.23, d); }), { light: 'none' });
      }
    }
  }

  // Low dark sill under the glazing.
  if (lod < 2) {
    const ring = D.ring.filter((_, i) => i % b.pick(1, 2) === 0) as P2[];
    const outer = offsetRing(ring, 0.25);
    const up = (i: number): V3[] => { const a = outer[i], c = ring[i], h = D.spec.base + 0.05; return [[a[0], -3, a[1]], [a[0], h, a[1]], [c[0], h, c[1]]]; };
    let cur: V3[][] = [];
    const flush = () => {
      if (cur.length > 1) {
        skin(b, M.sill, cur.map((u) => [u[0], u[1]]), { outward: (p) => [p[0] - ctr[0], 0, p[2] - ctr[1]] });
        skin(b, M.sill, cur.map((u) => [u[1], u[2]]), { outward: () => [0, 1, 0] });
      }
      cur = [];
    };
    for (let i = 0; i <= ring.length; i++) {
      const k = i % ring.length, o = outer[k];
      if (doorOn ? Math.hypot(o[0] - FD_DOOR[0], o[1] - FD_DOOR[1]) < 5 : cut([o[0], 0, o[1]], 0.2)) flush(); else cur.push(up(k));
    }
    flush();
    verges(b, D);
  }

  for (const a of D.arches) buildArch(b, D, a);
  // Transverse tie rods between neighbouring arches.
  if (lod === 0) b.detail('high', (d) => {
    for (let i = 1; i < D.arches.length; i++) for (const f of [0.3, 0.5, 0.68]) {
      const [p, q] = [D.arches[i - 1], D.arches[i]].map((a) => { const s = a.pts[Math.round(f * (a.pts.length - 1))]; return D.onArch(a, s.s, s.y + s.hd * 0.5); });
      if (Math.min(p[1], q[1]) > 14) d.shade({ phase: 0.2 }, () => rod(d, CM.truss, p, q, 0.03));
    }
  }, { light: 'none' });
}

/** Lower ends of arches cut by the passage, drawn only by the night layer. */
export const cmFeet: { st: Station[]; id: number; key: number; s0: number; L: number }[] = [];

/** Deep gridshell member hanging inward from the glazing. */
function member(b: MeshBuilder, pts: [V3, V3][], w: number, d: number) {
  const st = pts.map(([p, n], i) => {
    const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)][0], pts[Math.max(0, i - 1)][0]));
    const r = norm(cross(t, n)), u = cross(r, t);
    return { p: add(p, u, -d / 2), r, u, hw: w, hd: d / 2 };
  });
  if (b.lod === 0 && w > 0.1) section(b, CM.grid, st, [[-1, 1], [-1, -1], [1, -1], [1, 1]], true);
  else section(b, CM.grid, st, b.lod === 0 ? [[-1, 1], [0, -1], [1, 1]] : [[0, 1], [0.3, -1], [-0.3, -1]], b.lod === 0);
}

/** Asphalt promenade under the north legs, with its painted lines, pale edging and the planting beyond. */
function verges(b: MeshBuilder, D: Dome) {
  const V = VERGES.get(D)!.filter((_, i, all) => b.lod === 0 || i % 2 === 0 || i === all.length - 1);
  const feet = D.arches.flatMap((a) => [a.pts[0], a.pts[a.pts.length - 1]].map((q) => D.on(a.c, q.s, 0)));
  const footGlow = (x: number, _y: number, z: number) => 0.08 + 0.7 * Math.exp(-Math.min(...feet.map((f) => Math.hypot(f[0] - x, f[2] - z))) / 3);
  const UP = (): V3 => [0, 1, 0];
  const at = (v: Verge, o: number, y: number): V3 => { const [x, z] = vergeAt(v, o); return [x, y, z]; };
  const runs = (ok: (v: Verge) => boolean, fn: (r: Verge[]) => void) => {
    let cur: Verge[] = [];
    const end = () => { if (cur.length > 1) fn(cur); cur = []; };
    for (const v of V) { if (cur.length && v.s - cur[cur.length - 1].s < 0.01) end(); if (ok(v)) cur.push(v); else end(); }
    end();
  };
  const band = (r: Verge[], s: typeof M.asphalt, o0: (v: Verge) => number, o1: (v: Verge) => number, y: number) =>
    skin(b, s, r.map((v) => [at(v, o0(v), y), at(v, o1(v), y)]), { outward: UP, uv: (i, j) => [r[i].s, j ? o1(r[i]) : o0(r[i])] });
  b.shade({ glow: footGlow }, () => {
    runs((v) => !v.open && v.walk > 0, (r) => {
      band(r, M.asphalt, (v) => (b.lod ? -0.3 : WALK_IN), (v) => v.walk, 0.1);
      band(r, M.strip, (v) => v.walk, (v) => v.walk + STRIP, 0.11);
      if (b.lod) return;
      band(r, M.strip, () => -0.3, () => WALK_IN, 0.11);
      for (const f of [0.14, 0.86]) band(r, M.paint, (v) => mix(WALK_IN, v.walk, f) - 0.06, (v) => mix(WALK_IN, v.walk, f) + 0.06, 0.115);
      // Dark bollards along the outer edge.
      r.forEach((v, i) => {
        if (i % 4 !== 2) return;
        const [x, , z] = at(v, v.walk + 0.3, 0);
        b.cylinder(M.dark, x, 0, z, 0.08, 0.95, 6);
        b.cylinder(M.led, x, 0.8, z, 0.085, 0.06, 6, { top: false });
      });
    });
    runs(hasBed, (r) => {
      // A low mound of ground cover under the plants.
      skin(b, M.mulch, r.map((v) => [at(v, bedFrom(v), -0.4), at(v, bedFrom(v) + 0.1, BED_Y), at(v, mix(bedFrom(v), v.bed, 0.5), BED_Y + 0.3), at(v, v.bed, BED_Y), at(v, v.bed + 0.4, -0.4)]), { outward: () => [0, 1, 0] });
    });
  });
}

/** Plain closed box with softened corners; the webs lean in slightly toward the top flange. */
export const GIRDER: [number, number][] = [[-0.9, -1], [0.9, -1], [1, -0.94], [0.82, 0.94], [0.72, 1], [-0.72, 1], [-0.82, 0.94], [-1, -0.94]];

/** Grounded feet of an arch, with the point some metres up the arch. */
export function archFeet(D: Dome, a: Arch) {
  const out: { p: V3; up: V3; north: boolean }[] = [];
  for (const run of D.clearRuns(a)) {
    const { out: q } = resample(run, 12);
    if (run[0] === a.pts[0]) out.push({ p: D.onArch(a, q[0].s, q[0].y), up: D.onArch(a, q[2].s, q[2].y), north: false });
    if (run[run.length - 1] === a.pts[a.pts.length - 1]) out.push({ p: D.onArch(a, q[12].s, q[12].y), up: D.onArch(a, q[10].s, q[10].y), north: true });
  }
  return out;
}

function buildArch(b: MeshBuilder, D: Dome, a: Arch) {
  const lod = b.lod, c = a.c;
  const flat: V3 = [-c.d[1], 0, c.d[0]];
  const side = norm(add(flat, [0, 1, 0], -a.lean));
  const glow = mix(0.8, 1.1, ((a.i * 7) % 5) / 4), tone = mix(0.95, 1.03, ((a.i * 3) % 7) / 6);
  const arc = cmArc(D, a), key = (flat[0] * 0.8 - flat[2] * 0.6 < 0 ? 1 : -1) * (a.i % 5 === 3 ? -1 : 1);
  for (const run of D.clearRuns(a)) {
    const full = resample(run, 4).L;
    const n = Math.max(4, Math.round(full / b.pick(3.5, 6.5, 16)));
    const { out } = resample(run, n);
    const P = out.map((q) => D.onArch(a, q.s, q.y));
    const T = P.map((_, i) => norm(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)])));
    const Up = T.map((t): V3 => norm(cross(t, side)));
    const sgn = Up[n >> 1][1] < 0 ? -1 : 1;
    const first = run[0] === a.pts[0], last = run[run.length - 1] === a.pts[a.pts.length - 1];
    let along = 0;
    const st = out.map((q, i) => {
      if (i) along += Math.hypot(...sub(P[i], P[i - 1]));
      // v for the flood falloff = distance to the nearer lit foot
      return { p: P[i], r: side, u: add([0, 0, 0], Up[i], sgn), hw: (b.pick(0.42, 0.46, 0.58) + 0.1 * q.t) * mix(0.85, 1, sat((a.k - 0.8) / 0.2)), hd: q.hd * b.pick(1.0, 1.1, 1.15), v: Math.min(along, full - along) };
    });
    // Road dust dulls the lowest metres.
    b.shade({ ao: (_x, y) => mix(0.72, 1, sat(y / 6)), glow, tint: (_x, y) => tone * mix(0.86, 1, sat((y - 1) / 8)) }, () => {
      if (lod === 2) section(b, M.rib, st, RECT, false, false);
      else cmGirder(b, cmRib(arc.L), st, lod === 0 ? GIRDER : RECT, cmArchId(D, a), key, first ? 0 : arc.at(P[0]), lod === 0);
    });
    if (lod < 2 && !last) {
      const tail = a.pts.slice(a.pts.indexOf(run[run.length - 1]) - 1), m = 6, { out: q } = resample(tail, m);
      const Q = q.map((o) => D.onArch(a, o.s, o.y));
      cmFeet.push({ id: cmArchId(D, a), key, s0: arc.at(Q[0]), L: arc.L, st: q.map((o, i) => {
        const t = norm(sub(Q[Math.min(m, i + 1)], Q[Math.max(0, i - 1)]));
        return { p: Q[i], r: side, u: add([0, 0, 0], norm(cross(t, side)), sgn), hw: (b.pick(0.42, 0.46, 0.58) + 0.1 * o.t) * mix(0.85, 1, sat((a.k - 0.8) / 0.2)), hd: o.hd * b.pick(1.0, 1.1, 1.15) };
      }) });
    }
    if (lod === 2) continue;
    if (lod === 0) {
      // The southern section is open underneath to house the shades.
      const open = st.filter((_, i) => out[i].t > 0.04 && out[i].t < D.spec.a - 0.08);
      if (open.length > 1) section(b, M.slot, open.map((q) => ({ ...q, p: add(q.p, q.u, -q.hd - 0.01), hw: q.hw * 0.5, hd: 0.01 })), [[-1, -1], [1, -1]], true);
    }
    // North feet run straight into the planting; south feet sit on pinned shoes.
    for (const [on, k] of [[first, 0], [last, n]] as [boolean, number][]) {
      if (!on || lod !== 0) continue;
      const p = P[k], rot = Math.atan2(-c.d[1], c.d[0]);
      b.at(p[0], 0, p[2], rot, () => {
        if (!k) {
          b.shade({ ao: (_x, y) => mix(0.6, 1, sat(y / 0.8)) }, () => b.block(M.concrete, 0.3, -3, 0, 2.2, 3.5, 1.5, { bevel: 0.06 }));
          b.detail('high', (d) => { for (const z of [-1, 1]) d.block(M.steel, 0.6, 0.4, z * (st[0].hw + 0.08), 0.9, 0.7, 0.1); d.beam(M.dark, [0.6, 0.8, -(st[0].hw + 0.2)], [0.6, 0.8, st[0].hw + 0.2], 0.22, 0.22, true); }, { light: 'none' });
          return;
        }
        for (const z of [-1, 1]) { b.block(M.dark, -1.2, 0, z * 1.3, 0.5, 0.35, 0.3); b.block(M.led, -1.2, 0.35, z * 1.3, 0.38, 0.03, 0.2); }
        // Stiffener fins at the fixed base.
        b.detail('high', (d) => d.shade({ glow }, () => { for (const x of [-1.4, -0.9, -0.4, 0.1]) d.block(M.hoop, x, -0.2, 0, 0.05, 1.3, st[k].hw * 2 + 0.5); }), { light: 'none' });
      });
    }
    // An arch cut by the passage forks onto both shoulders of the tube.
    for (const [on, k] of [[!first, 0], [!last, n]] as [boolean, number][]) {
      if (!on) continue;
      const p = P[k], [o, , s] = tubeLocal(p);
      const land = (q: number, grow: number) => tubeSection(Math.min(mouthS(1, o) - 1.5, Math.max(mouthS(0, o) + 1.5, s)), q, grow);
      const legs = Math.abs(o) > TUBE_HALF * 0.75 ? [land(o > 0 ? 1 : 0, 1.2)] : [land(0.36, 0.3), land(0.64, 0.3)];
      b.shade({ glow: 0.5 }, () => { for (const f of legs) b.beam(CM.frame, add(p, T[k], k ? -0.5 : 0.5), [f[0], Math.max(0.2, f[1]), f[2]], 0.6, 0.8, true); });
    }
    // Triangular hangers along the southern slope and around the nose; the north leg stands free.
    const every = b.pick(2, 1), A = D.spec.a;
    const onGlass = (q: Arch['pts'][number]): V3 => D.onArch(a, q.gapS, q.gapY);
    const nodes: { top: V3; foot: V3; t: number }[] = [];
    for (let i = every; i < n; i += every) {
      const q = out[i];
      if (q.t < 0.12 || q.t > A + (1 - A) * 0.62) continue;
      const top = add(P[i], st[i].u, -q.hd * 0.9), foot = onGlass(q);
      const g = Math.hypot(...sub(top, foot));
      if (g > 9 || foot[1] < 3 || (D.spec.id === 'cf' && (inOpening(foot, 2.5) || inOpening(lrp(top, foot, 0.5), 1.5) || (foot[1] < TUBE_H + 2 && PASSAGE.locate(foot[0], foot[2]).d < TUBE_HALF + 3)))) continue;
      nodes.push({ top, foot, t: q.t });
    }
    const extra: [V3, V3, number][] = [];
    nodes.forEach(({ top, foot, t }, i) => {
      const next = nodes[i + 1], linked = next && Math.hypot(...sub(next.top, top)) < 11;
      const dS = arc.at(top), lit = cmGraze(dS, arc.L - dS);
      const hang = (p: V3, q: V3, r: number) => b.shade({ phase: lit }, () => rod(b, CM.truss, p, q, r));
      if (lod !== 0) { if (i % 2 === 0) hang(top, foot, 0.14); return; }
      if (t > A - 0.12) {
        for (const sg of [-1, 1]) {
          const e = add(foot, flat, sg * 1.3), h = D.heightAt(e[0], e[2]);
          if (h > 2) e[1] = h;
          if (D.spec.id === 'cf' && e[1] < TUBE_H + 2 && PASSAGE.locate(e[0], e[2]).d < TUBE_HALF + 1.5) continue;
          hang(add(top, side, sg * 0.25), e, 0.1);
        }
      } else hang(top, foot, 0.1);
      if (linked) { if (t > A - 0.25) hang(top, next.foot, 0.08); else extra.push([top, next.foot, lit]); }
    });
    b.detail('high', (d) => { for (const [p, q, g] of extra) d.shade({ phase: g }, () => rod(d, CM.truss, p, q, 0.06)); }, { light: 'none' });
  }
}
