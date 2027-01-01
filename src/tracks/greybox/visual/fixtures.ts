import * as THREE from 'three';
import { forwardOf, headingOf, leftOf, wrapAngle, type Vec3 } from '../../../sim/kart/types';
import type { GreyboxLayout, RoadSample } from '../layout/types';
import { ACC, D, drape, findCanals, overlayQuad, roadSpan, type Canal } from './features';
import { add, Batch, frame, mul, rgb, rng, up, v3, type RGB } from './geom';
import { KIND_RAMP } from './materials';
import { buildWallRun, CONCRETE, CONCRETE_DARK, extrude, WHITE } from './road';
import { at, headingAt, hLeft, outer, type Occupancy, type Track } from './track';

function norm(a: Vec3): Vec3 {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return v3(a.x / l, a.y / l, a.z / l);
}
const mixv = (a: Vec3, b: Vec3, f: number) => v3(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f);
const dist3 = (a: Vec3, b: Vec3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
const STEEL = rgb(0x5a6066);

function owner(tracks: Track[], p: Vec3): { t: Track; s: number; off: number; d: number } | null {
  let best: { t: Track; s: number; off: number; d: number } | null = null;
  for (const t of tracks) {
    const q = t.project(p);
    if (!best || q.d < best.d) best = { t, ...q };
  }
  return best;
}

type Fr = { o: Vec3; out: Vec3 };
function framesOf(pts: Vec3[], sign = 1): Fr[] {
  return pts.map((o, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const l = leftOf(headingOf(b.x - a.x, b.z - a.z));
    return { o, out: v3(l.x * sign, 0, l.z * sign) };
  });
}
const cum = (pts: Vec3[]) => pts.reduce<number[]>((acc, p, i) => (acc.push(i ? acc[i - 1] + dist3(pts[i - 1], p) : 0), acc), []);

/** Vertical ribbon overlay. */
function wallFace(b: Batch, fr: Fr[], ss: number[], off: number, faceSign: number, h: number, kind: number, col: readonly number[]) {
  const len = ss[ss.length - 1];
  for (let i = 0; i + 1 < fr.length; i++) {
    const p0 = add(fr[i].o, fr[i].out, off), p1 = add(fr[i + 1].o, fr[i + 1].out, off);
    const n = v3(fr[i].out.x * faceSign, 0, fr[i].out.z * faceSign);
    overlayQuad(b, kind, h, len, col, [[p0, 0, ss[i]], [p1, 0, ss[i + 1]], [up(p1, h), h, ss[i + 1]], [up(p0, h), h, ss[i]]], n);
  }
}

/** Ramps, pads, rails, freestanding walls and canals. */
export function buildFixtures(layout: GreyboxLayout, tracks: Track[], occ: Occupancy, solid: Batch, water: Batch, fence: Batch, surface: Batch, over: Batch) {
  const base = layout.baseY;
  const S = (rough = 0.6, metal = 0, emis = 0, joints = 0) => { solid.cur.aA = [joints, rough, metal, emis]; };

  for (const r of layout.ramps) {
    const f = forwardOf(r.heading), l = leftOf(r.heading);
    const o = v3(r.x, r.y, r.z), hw = r.width / 2;
    const A = add(o, l, hw), B = add(o, l, -hw), C = up(add(B, f, r.length), r.height), D4 = up(add(A, f, r.length), r.height);
    const n = norm(v3(-f.x * r.height, r.length, -f.z * r.height));
    const i = surface.count;
    for (const [p, lat, s] of [[A, hw, 0], [B, -hw, 0], [C, -hw, r.length], [D4, hw, r.length]] as [Vec3, number, number][]) {
      surface.cur.aA = [lat, s, hw, KIND_RAMP];
      surface.cur.aB = [r.length, 0, 0, 0];
      surface.cur.aC = [0, 0, 1000, 99];
      surface.vert(p, n, WHITE);
    }
    surface.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    S(0.7, 0.2);
    const side = rgb(0x2e4660);
    const drop = (p: Vec3) => v3(p.x, Math.min(r.y, occ.heightAt(p.x, p.z, r.y, 3) ?? r.y) - 0.15, p.z);
    solid.quadFace(drop(A), drop(D4), D4, A, side, l);
    solid.quadFace(drop(B), drop(C), C, B, side, v3(-l.x, 0, -l.z));
    solid.quadFace(drop(D4), drop(C), C, D4, mul(side, 0.8), f);
    const under = add(o, f, r.length * 0.5);
    if (occ.heightAt(under.x, under.z, r.y, 3) === null) {
      S(0.9, 0, 0, 1);
      solid.box(frame(o, r.heading), -hw * 0.9, -1.2, -r.length, hw * 0.9, -0.1, 0, CONCRETE, 0.7);
      if (r.y - base > 1 && !occ.below(under.x, under.z, 1.5, r.y - 1, (rib) => rib < 0)) solid.cyl(v3(under.x, base - 1, under.z), 1, 1, r.y - base, CONCRETE, 8, 0.6);
    }
  }

  // ---- pads drape exactly over the surface that carries them
  for (const p of layout.pads) {
    const glide = p.kind === 'glidePad';
    const kind = glide ? D.glide : D.boost, col = glide ? ACC.glide : ACC.boost;
    const hw = p.width / 2;
    const ow = owner(tracks, p);
    if (ow && ow.d < 40 && Math.abs(wrapAngle(headingAt(ow.t.sample(ow.s)) - p.heading)) < 0.08) {
      const span = (s: RoadSample): [number, number] => {
        const l = Math.min(ow.off + hw, outer(s, 1)), r = Math.max(ow.off - hw, -outer(s, -1));
        return [(l + r) / 2, (l - r) / 2];
      };
      const fixed = span(ow.t.sample(ow.s))[1];
      drape(over, ow.t, ow.s - p.length / 2, p.length, kind, col, span, fixed);
      continue;
    }
    const f = forwardOf(p.heading), l = leftOf(p.heading);
    const seg = Math.max(1, Math.ceil(p.length / 1.5));
    const P = (s: number, lat: number): [Vec3, number, number] => {
      const q = add(add(v3(p.x, p.y, p.z), f, s - p.length / 2), l, lat);
      q.y = (occ.heightAt(q.x, q.z, p.y, 2) ?? p.y) + 0.015;
      return [q, lat, s];
    };
    for (let i = 0; i < seg; i++) {
      const a = (p.length * i) / seg, b = (p.length * (i + 1)) / seg;
      overlayQuad(over, kind, hw, p.length, col, [P(a, hw), P(a, -hw), P(b, -hw), P(b, hw)], v3(0, 1, 0));
    }
  }

  // ---- rails: the top of the rail head is the contact line
  for (const r of layout.rails) {
    if (r.points.length < 2) continue;
    const pts = r.closed ? [...r.points, r.points[0]] : r.points;
    const fr = framesOf(pts), ss = cum(pts), len = ss[ss.length - 1];
    const ground = pts.map((q) => occ.heightAt(q.x, q.z, q.y - 1.5, 3.6) ?? occ.below(q.x, q.z, 0.5, q.y, (rib) => rib < 0) ?? base);
    const railC = rgb(0xc9ccd2), accent = mul(ACC.rail as RGB, 0.7);
    S(0.28, 0.75);
    extrude(solid, fr, [[-0.17, -0.26], [-0.17, 0], [0.17, 0], [0.17, -0.26], [-0.17, -0.26]], () => railC, false);
    S(0.5, 0, 1.1);
    for (const sd of [1, -1]) for (let i = 0; i + 1 < fr.length; i++) {
      const p0 = add(fr[i].o, fr[i].out, sd * 0.178), p1 = add(fr[i + 1].o, fr[i + 1].out, sd * 0.178);
      solid.quadFace(up(p0, -0.22), up(p1, -0.22), up(p1, -0.05), up(p0, -0.05), accent, v3(fr[i].out.x * sd, 0, fr[i].out.z * sd));
    }
    // Solid keel where the rail runs low, posts where it rides high.
    const lift = pts.map((q, i) => q.y - ground[i]);
    S(0.7);
    let nextPost = 4;
    for (let i = 0; i + 1 < pts.length; i++) {
      const h = (lift[i] + lift[i + 1]) / 2;
      if (h < 0.7) {
        for (const sd of [1, -1]) {
          const p0 = add(fr[i].o, fr[i].out, sd * 0.07), p1 = add(fr[i + 1].o, fr[i + 1].out, sd * 0.07);
          const g0 = v3(p0.x, ground[i] - 0.05, p0.z), g1 = v3(p1.x, ground[i + 1] - 0.05, p1.z);
          if (lift[i] > 0.15 || lift[i + 1] > 0.15) solid.quadFace(g0, g1, up(p1, -Math.min(0.26, lift[i + 1])), up(p0, -Math.min(0.26, lift[i])), STEEL, v3(fr[i].out.x * sd, 0, fr[i].out.z * sd));
        }
      } else if (ss[i] >= nextPost || i === pts.length - 2) {
        nextPost = ss[i] + 6;
        const k = i === pts.length - 2 ? i + 1 : i;
        const f = frame(v3(pts[k].x, ground[k], pts[k].z), headingOf(fr[k].out.z, -fr[k].out.x));
        const top = lift[k] - 0.25;
        S(0.55, 0.5);
        solid.box(f, -0.1, 0, -0.1, 0.1, top, 0.1, STEEL, 0.7);
        solid.box(f, -0.16, top - 0.1, -0.2, 0.16, top, 0.2, STEEL);
        S(0.8);
        solid.box(f, -0.22, -0.02, -0.22, 0.22, 0.1, 0.22, CONCRETE_DARK);
      }
    }
    // End caps and a run-in painted on the road.
    if (!r.closed) {
      for (const [k, k2] of [[0, 1], [pts.length - 1, pts.length - 2]]) {
        const h = headingOf(pts[k].x - pts[k2].x, pts[k].z - pts[k2].z);
        S(0.5, 0, 0.5);
        solid.box(frame(pts[k], h), -0.2, -0.28, -0.12, 0.2, -0.01, 0.1, accent);
      }
      const ow = owner(tracks, pts[0]);
      if (ow && ow.d < 35 && len > 4) drape(over, ow.t, ow.s - 30, 30, D.guide, ACC.rail, () => [ow.off, 1.3]);
    }
  }

  // ---- freestanding walls
  for (const w of layout.walls) {
    if (w.points.length < 2) continue;
    const h = Math.max(0.2, w.height);
    const step = h > 4 ? 1e9 : 5;
    const pts: Vec3[] = [];
    for (let i = 0; i + 1 < w.points.length; i++) {
      const a = w.points[i], b = w.points[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
      for (let k = 0; k < n; k++) pts.push(mixv(a, b, k / n));
    }
    pts.push(w.points[w.points.length - 1]);
    const main = tracks[0];
    const midI = Math.max(1, pts.length >> 1);
    const mid = mixv(pts[midI - 1], pts[midI], 0.5);
    const ow = main ? main.project(mid) : null;
    const c = ow ? main.sample(ow.s) : null;
    const dir = v3(pts[midI].x - pts[midI - 1].x, 0, pts[midI].z - pts[midI - 1].z);
    // Keep +s along the direction of travel.
    if (c && dir.x * c.tangent.x + dir.z * c.tangent.z < 0) pts.reverse();
    let fr = framesOf(pts);
    const onEdge = w.rideable && !!ow && !!c && Math.abs(Math.abs(ow.off) - outer(c, ow.off > 0 ? 1 : -1)) < 0.5;
    if (onEdge && ow!.off < 0) fr = framesOf(pts, -1); // out points away from the road
    const ss = cum(pts);
    const thick = onEdge ? [0, 0.8] : h > 4 ? [-0.2, 0.2] : [-0.15, 0.15];
    if (w.rideable || h > 4) {
      const [k0, k1] = thick;
      const F = (i: number, o: number, y: number) => up(add(fr[i].o, fr[i].out, o), y);
      const last = fr.length - 1;
      S(0.8);
      for (let i = 0; i < last; i++) {
        const o = fr[i].out;
        solid.quadFace(F(i, k0, h), F(i, k1, h), F(i + 1, k1, h), F(i + 1, k0, h), CONCRETE_DARK, v3(0, 1, 0));
        if (!w.rideable || onEdge) {
          S(0.9, 0, 0, 1);
          solid.quadFace(F(i, k1, 0), F(i + 1, k1, 0), F(i + 1, k1, h), F(i, k1, h), mul(CONCRETE, 0.7), o, CONCRETE);
          if (!w.rideable) solid.quadFace(F(i, k0, 0), F(i + 1, k0, 0), F(i + 1, k0, h), F(i, k0, h), mul(CONCRETE, 0.7), v3(-o.x, 0, -o.z), CONCRETE);
          S(0.8);
        }
        if (onEdge && i % 2 === 0) {
          // buttresses behind the ride face
          const b0 = F(i, k1, 0), b1 = F(i, k1 + 2.5, 0), b2 = F(i, k1, h * 0.8);
          const n2 = v3(o.z, 0, -o.x);
          solid.face3(b0, b1, b2, CONCRETE_DARK, n2);
          solid.face3(b0, b1, b2, CONCRETE_DARK, v3(-n2.x, 0, -n2.z));
          const e = add(b1, n2, 0.3);
          solid.quadFace(b1, e, add(b2, n2, 0.3), b2, CONCRETE_DARK, v3(o.x, 1, o.z));
        }
      }
      if (onEdge) extrude(solid, fr, [[0, -1.4], [0, 0], [3.4, 0], [3.4, -1.4]], () => CONCRETE_DARK);
      if (w.rideable) {
        wallFace(over, fr, ss, k0, -1, h, D.ride, ACC.ride);
        if (!onEdge) wallFace(over, fr, ss, k1, 1, h, D.ride, ACC.ride);
        else {
          S(0.5, 0, 1.0);
          extrude(solid, fr, [[-0.03, h - 0.05], [-0.03, h + 0.25], [0.3, h + 0.25], [0.3, h]], () => mul(ACC.ride as RGB, 0.7));
        }
      }
      // End caps: padded crash columns.
      for (const k of [0, last]) {
        const joined = layout.walls.some((q) => q !== w && q.points.some((p) => dist3(p, pts[k]) < 0.5));
        if (joined) continue;
        const cp = F(k, (k0 + k1) / 2, 0);
        const rad = (k1 - k0) / 2 + (w.rideable ? 0.12 : 0.05);
        const bands = Math.max(2, Math.round(h / 1));
        for (let b = 0; b < bands; b++) {
          S(0.6, 0, w.rideable && b % 2 ? 0.15 : 0);
          const col = w.rideable ? (b % 2 ? rgb(0xd8a820) : rgb(0x25272a)) : CONCRETE;
          solid.cyl(up(cp, (h * b) / bands), rad, rad, h / bands, col, 10, 1, b === bands - 1);
        }
        if (w.rideable) {
          S(0.4, 0, 1.2);
          solid.cyl(up(cp, h), rad * 0.6, rad * 0.6, 0.5, mul(ACC.ride as RGB, 0.7), 8);
          // Lead-in towards walls that begin in front of approaching traffic.
          const feed = layout.ramps.find((r) => dist3(r, pts[0]) < 12);
          if (k === 0 && main) {
            const q = main.project(feed ?? pts[0]);
            const o = feed ? q.off : q.off + (q.off > 0 ? -2.5 : 2.5);
            if (q.d < 40) drape(over, main, q.s - 30, 29, D.guide, ACC.ride, (s) => {
              const lim = outer(s, o > 0 ? 1 : -1) - 1.8;
              return [Math.sign(o) * Math.min(Math.abs(o), lim), 1.6];
            }, 1.6);
          }
        }
      }
      continue;
    }
    S(0.7);
    buildWallRun(solid, fence, fr, ss, h, true, () => true);
    S(0.9, 0, 0, 1);
    const k = 0.2;
    for (let i = 0; i + 1 < pts.length; i++) {
      const f0 = fr[i], f1 = fr[i + 1];
      const m = mixv(f0.o, f1.o, 0.5);
      const beside = [-1.2, 0, 1.2].some((d) => { const q = add(m, f0.out, d); return occ.heightAt(q.x, q.z, q.y, 2) !== null; });
      const below = beside ? null : occ.below(m.x, m.z, 0.5, m.y - 0.5, (rib) => rib < 0);
      const low = (p: Vec3) => v3(p.x, beside ? p.y - 1.3 : below ?? Math.min(p.y - 0.1, base - 0.5), p.z);
      const [a, b, cc, d] = [add(f0.o, f0.out, k), add(f1.o, f1.out, k), add(f0.o, f0.out, -k), add(f1.o, f1.out, -k)].map((q) => up(q, -0.03));
      solid.quadFace(low(a), low(b), b, a, mul(CONCRETE, 0.6), f0.out, CONCRETE);
      solid.quadFace(low(cc), low(d), d, cc, mul(CONCRETE, 0.6), v3(-f0.out.x, 0, -f0.out.z), CONCRETE);
      solid.quadFace(a, b, d, cc, CONCRETE, v3(0, 1, 0));
    }
  }

  // ---- canals
  const canals = tracks.flatMap(findCanals);
  for (const cn of canals) buildCanal(cn, solid, water, over);
  for (const w of layout.water) {
    if (w.outline.length < 3) continue;
    const contour = w.outline.map(([x, z]) => new THREE.Vector2(x, z));
    // Outlines that duplicate a water ribbon are already drawn as canals.
    const onRibbon = contour.filter((p) => occ.heightAt(p.x, p.y, w.y, 1.5) !== null).length;
    if (onRibbon > contour.length * 0.5) continue;
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    const y = Math.max(w.y, base) + (w.y <= base + 0.05 ? 0.05 : 0);
    const i0 = water.count;
    water.cur.aA = [20, 50, 1, 0];
    for (const p of contour) water.vert(v3(p.x, y, p.y), v3(0, 1, 0), WHITE);
    for (const t of tris) water.tri(i0 + t[0], i0 + t[1], i0 + t[2]);
    if (w.y - base > 0.5) {
      S(0.9, 0, 0, 1);
      const cx = contour.reduce((a, p) => a + p.x, 0) / contour.length, cz = contour.reduce((a, p) => a + p.y, 0) / contour.length;
      for (let i = 0; i < contour.length; i++) {
        const a = v3(contour[i].x, w.y + 0.3, contour[i].y), q = contour[(i + 1) % contour.length], b = v3(q.x, w.y + 0.3, q.y);
        const d = v3((a.x + b.x) / 2 - cx, 0, (a.z + b.z) / 2 - cz);
        solid.quadFace(v3(a.x, base - 0.5, a.z), v3(b.x, base - 0.5, b.z), b, a, mul(CONCRETE, 0.6), d, CONCRETE);
        solid.quadFace(up(a, -2), up(b, -2), b, a, CONCRETE, v3(-d.x, 0, -d.z));
      }
    }
  }
  S();
  return surface;
}

/** Water sheet, stone quays and lane buoys. aA of the sheet = (edge distance, end distance, flow x, flow z). */
function buildCanal(cn: Canal, solid: Batch, water: Batch, over: Batch): void {
  const { t } = cn;
  const len = cn.s1 - cn.s0;
  const V = (S: RoadSample, f: number, s: number) => {
    const l = outer(S, 1), r = -outer(S, -1);
    const o = l + (r - l) * f;
    const fw = forwardOf(headingAt(S));
    water.cur.aA = [Math.min(o - r, l - o), Math.min(s, len - s), fw.x, fw.z];
    return water.vert(at(S, o), v3(0, 1, 0), WHITE);
  };
  const cuts = [0, 0.25, 0.5, 0.75, 1];
  for (let i = cn.i0; i <= cn.i1; i++) {
    const A = t.sm[i], B = t.sm[(i + 1) % t.n];
    const a = water.count;
    for (const f of cuts) V(A, f, A.s - cn.s0);
    for (const f of cuts) V(B, f, t.segEndS(i) - cn.s0);
    for (let c = 0; c < cuts.length - 1; c++) water.idx.push(a + c, a + c + 1, a + c + 5, a + c + 1, a + c + 6, a + c + 5);
  }
  const tile = rgb(0x2f7f93), stone = rgb(0xb3ab9c);
  for (const sd of [1, -1]) {
    // Quay skin on the collision plane, running back up the approach slopes.
    const fr: Fr[] = [];
    let i0 = cn.i0, i1 = cn.i1;
    for (let g = 0; g < 25 && t.isSolid(i0 - 1) && cn.s0 - t.sm[t.wrap(i0)].s < 36; g++) i0--;
    for (let g = 0; g < 25 && t.isSolid(i1 + 1) && t.sm[t.wrap(i1)].s - cn.s1 < 36; g++) i1++;
    const flush = () => {
      if (fr.length > 1) {
        solid.cur.aA = [0, 0.45, 0, 0];
        extrude(solid, fr, [[-0.03, -0.2], [-0.03, 0.35], [0.1, 0.35]], () => rgb(0x2c4a48), false);
        solid.cur.aA = [0, 0.3, 0, 0];
        extrude(solid, fr, [[-0.03, 0.35], [-0.03, 0.95], [0.1, 0.95]], (i) => mul(tile, i % 2 ? 0.8 : 1), false);
        solid.cur.aA = [0.6, 0.8, 0, 0];
        extrude(solid, fr, [[-0.06, 0.95], [-0.06, 1.25], [0.7, 1.25], [0.7, 0.9]], () => stone);
      }
      fr.length = 0;
    };
    const F = (S: RoadSample): Fr => { const l = hLeft(S); return { o: at(S, sd * outer(S, sd)), out: v3(l.x * sd, 0, l.z * sd) }; };
    for (let i = i0; i <= i1; i++) {
      const k = t.wrap(i);
      if (k < t.segCount && t.solid(k) && t.wall(k, sd)) {
        if (!fr.length) fr.push(F(t.sm[k]));
        fr.push(F(t.sm[(k + 1) % t.n]));
      } else flush();
    }
    flush();
  }
  // Lane buoys sit on the edge of the main channel.
  solid.cur.aA = [0, 0.4, 0, 0];
  for (let s = 6; s < len - 3; s += 12) {
    const S = t.sample(cn.s0 + s);
    for (const sd of [1, -1]) {
      if (outer(S, sd) - S.halfWidth < 1.5) continue;
      const p = at(S, sd * (S.halfWidth + 0.8));
      const c = sd > 0 ? rgb(0x2f9a50) : rgb(0xc8402c);
      solid.cyl(up(p, -0.1), 0.38, 0.3, 0.45, c, 8, 0.8);
      solid.cyl(up(p, 0.35), 0.12, 0.08, 0.5, rgb(0xd0ccc0), 6);
    }
  }
  drape(over, t, cn.s0 - 24, 22, D.approach, [0.1, 0.6, 0.7], roadSpan());
}

/** Mid-distance islands and moored ships around the facility. */
export function buildBackdrop(layout: GreyboxLayout): Batch {
  const b = new Batch();
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const R0 = Math.hypot(maxX - minX, maxZ - minZ) / 2 + 650;
  const R = rng(99);
  const base = layout.baseY;
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + R() * 0.4;
    const dist = R0 + R() * 600;
    const ix = cx + Math.cos(a) * dist, iz = cz + Math.sin(a) * dist;
    const len = 200 + R() * 300, wid = 120 + R() * 100, H = 50 + R() * 90;
    const ph = R() * 10;
    const rot = a + Math.PI / 2, ca = Math.cos(rot), sa = Math.sin(rot);
    const NU = 28, NV = 12;
    const i0 = b.count;
    const P: Vec3[] = [];
    for (let v = 0; v <= NV; v++) for (let u = 0; u <= NU; u++) {
      const fu = (u / NU) * 2 - 1, fv = (v / NV) * 2 - 1;
      const e = Math.max(0, 1 - fu * fu - fv * fv);
      const rough = 0.7 + 0.3 * Math.sin(fu * 5 + ph) + 0.15 * Math.sin(fu * 13 + fv * 4 + ph) + 0.08 * Math.sin(fu * 29 + fv * 9);
      const y = Math.pow(e, 1.3) * H * rough - 6;
      P.push(v3(ix + fu * len * ca - fv * wid * sa, base + y, iz + fu * len * sa + fv * wid * ca));
    }
    for (let v = 0; v <= NV; v++) for (let u = 0; u <= NU; u++) {
      const p = P[v * (NU + 1) + u];
      const pu = P[v * (NU + 1) + Math.min(NU, u + 1)], pl = P[v * (NU + 1) + Math.max(0, u - 1)];
      const pd = P[Math.min(NV, v + 1) * (NU + 1) + u], pt = P[Math.max(0, v - 1) * (NU + 1) + u];
      const e1 = v3(pu.x - pl.x, pu.y - pl.y, pu.z - pl.z), e2 = v3(pd.x - pt.x, pd.y - pt.y, pd.z - pt.z);
      let n = norm(v3(e1.y * e2.z - e1.z * e2.y, e1.z * e2.x - e1.x * e2.z, e1.x * e2.y - e1.y * e2.x));
      if (n.y < 0) n = v3(-n.x, -n.y, -n.z);
      const g = 0.7 + 0.5 * (0.5 + 0.5 * Math.sin(u * 1.7 + v * 2.3 + ph));
      b.vert(p, n, p.y - base < 3 ? rgb(0x8a7c66) : rgb(0x3f5a34, g));
      if (u < NU && v < NV) {
        const q = i0 + v * (NU + 1) + u;
        b.idx.push(q, q + NU + 1, q + 1, q + 1, q + NU + 1, q + NU + 2);
      }
    }
  }
  for (let k = 0; k < 10; k++) {
    const a = R() * Math.PI * 2, dist = R0 - 150 + R() * 500;
    const f = frame(v3(cx + Math.cos(a) * dist, base, cz + Math.sin(a) * dist), R() * 3);
    const L = 60 + R() * 60;
    b.box(f, -12, -2, -L, 12, 9, L, rgb(k % 2 ? 0x3a3f48 : 0x6a3028));
    b.box(f, -10, 9, L * 0.55, 10, 26, L * 0.8, rgb(0xb8b4aa));
    if (k % 2) for (let z = -L * 0.85; z < L * 0.4; z += 16) b.box(f, -10, 9, z, 10, 13 + R() * 8, z + 14, rgb([0x8a4a3a, 0x3f6a80, 0x9a8a60, 0x5a6a50][Math.floor(R() * 4)]));

  }
  return b;
}
