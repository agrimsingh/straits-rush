import { headingOf, type Vec3 } from '../../../sim/kart/types';
import type { GreyboxLayout, RoadSample } from '../layout/types';
import { ACC, ACC_HEX, D, drape, findExits, findLaunches, fullSpan, roadSpan } from './features';
import { add, Batch, fp, frame, mul, rgb, up, v3, type Frame, type RGB } from './geom';
import { BARRIER_W, CONCRETE_DARK, wallLift } from './road';
import { signFace, type Icon, type Signs, type Tile } from './signs';
import { at, headingAt, hLeft, outer, type Occupancy, type Track } from './track';

export interface MarkerCtx {
  layout: GreyboxLayout;
  tracks: Track[];
  occ: Occupancy;
  solid: Batch;
  over: Batch;
  signs: Batch;
  atlas: Signs;
  reserve: (x: number, z: number, r: number) => void;
  isFree: (x: number, z: number) => boolean;
}

const STEEL = rgb(0x4a5056), DARK = rgb(0x22262a), PALE = rgb(0xd2cec4);

/** Road paint, gates and signs that tell each special section apart on approach. */
export function buildMarkers(c: MarkerCtx): void {
  const { layout, tracks, occ, solid, over, signs, atlas } = c;
  const t = tracks[0];
  if (!t) return;
  const S = (rough = 0.6, metal = 0, emis = 0) => { solid.cur.aA = [0, rough, metal, emis]; };
  const lift = wallLift(layout);

  /** Point just outside the deck, with a plinth or pile under it. */
  const mount = (s: number, sd: number, gap = 1.2, r = 0.6): Vec3 | null => {
    const i = t.find(t.sWrap(s))[0];
    const smp = t.sample(s);
    const e = at(smp, sd * outer(smp, sd));
    const walled = t.isSolid(i) && t.wall(i, sd);
    const p = add(e, t.solid(i) ? smp.left : hLeft(smp), sd * (walled ? BARRIER_W + gap : gap + r + 1.5));
    if (occ.blocked(p.x, p.z, r, p.y - 0.5, p.y + 6, 6) || !c.isFree(p.x, p.z)) return null;
    c.reserve(p.x, p.z, r + 1);
    S(0.8);
    if (walled) solid.box(frame(p, headingAt(smp)), -0.7, -1.3, -0.7, 0.7, 0, 0.7, CONCRETE_DARK, 0.8);
    else if (p.y > layout.baseY) solid.cyl(v3(p.x, layout.baseY - 1, p.z), 0.5, 0.4, p.y - layout.baseY + 1, STEEL, 6, 0.6);
    return p;
  };
  const board = (p: Vec3, h: number, y: number, w: number, hgt: number, tile: Tile, back = false) => {
    const f = frame(p, h);
    S(0.6);
    solid.box(f, -w / 2 - 0.08, y - hgt / 2 - 0.08, -0.1, w / 2 + 0.08, y + hgt / 2 + 0.08, 0.08, DARK);
    signFace(signs, f, 0, y, 0.1, w, hgt, tile);
    if (back) signFace(signs, frame(p, h + Math.PI), 0, y, 0.12, w, hgt, tile);
    return f;
  };
  const post = (p: Vec3, h: number, col: RGB, r = 0.15) => { S(0.5, 0.3); solid.cyl(p, r, r, h, col, 6, 0.7); };
  const roadside = (s: number, sd: number, size: number, tile: Tile, w = size) => {
    const p = mount(s, sd, Math.max(1.2, w / 2 - 0.2), 0.5);
    if (!p) return;
    const y = lift + size / 2 + 0.4;
    const h = headingAt(t.sample(s)) + sd * (w / 2 > 1.6 ? 0.8 : 0.45);
    post(fp(frame(p, h), 0, 0, -0.3), y, STEEL);
    board(p, h, y, w, size, tile);
  };
  const mast = (p: Vec3, h: number, col: RGB) => {
    const n = Math.round(h / 2);
    for (let k = 0; k < n; k++) {
      S(0.5, 0, k === n - 1 ? 1.4 : 0.15);
      solid.cyl(up(p, (h * k) / n), 0.55 - (0.2 * k) / n, 0.55 - (0.2 * (k + 1)) / n, h / n, k % 2 && k < n - 1 ? PALE : col, 8, 1, k === n - 1);
    }
  };
  /** Elevated gantry well above anything a kart reaches. */
  const gate = (s: number, clear: number, col: RGB, tile: Tile): Frame | null => {
    const smp = t.sample(s), h = headingAt(smp);
    const a = mount(s, 1, 1.0, 0.8), b = mount(s, -1, 1.0, 0.8);
    if (!a || !b) return null;
    const top = Math.max(a.y, b.y) + clear;
    const mid = v3((a.x + b.x) / 2, top, (a.z + b.z) / 2);
    const half = Math.hypot(a.x - b.x, a.z - b.z) / 2;
    for (const p of [a, b]) { S(0.5, 0.3, 0.1); solid.box(frame(p, h), -0.45, 0, -0.45, 0.45, top - p.y + 1.4, 0.45, col, 0.7); }
    const f = frame(mid, h);
    S(0.5, 0.3, 0.1);
    solid.box(f, -half, 0.2, -0.35, half, 1.2, 0.35, col);
    S(0.4, 0, 1.3);
    solid.box(f, -half, 0.05, -0.2, half, 0.2, 0.2, col);
    board(mid, h, 0.9, 7.2, 3.6, tile);
    return f;
  };

  for (const L of findLaunches(t, layout)) {
    const lipLen = Math.max(2, t.delta(L.s0, L.lip));
    const landLen = 60;
    if (L.kind === 'gap') {
      const col = mul(ACC.gap as RGB, 0.75), tile = atlas.notice('jump', 'GAP JUMP', ACC_HEX.gap, true);
      drape(over, t, L.s0, lipLen, D.gapLip, ACC.gap, roadSpan());
      drape(over, t, L.s0 - 50, 50, D.approach, ACC.gap, roadSpan());
      drape(over, t, L.land, 40, D.touch, ACC.gap, roadSpan());
      gate(L.s0 - 14, 9, col, tile);
      // Tall masts on the far side rise above the lip, so the crossing reads from behind it.
      for (const sd of [1, -1]) {
        const p = mount(L.land + 4, sd, 1.2, 0.8);
        if (p) mast(p, L.drop + 9, col);
        const q = mount(L.lip - 1.5, sd, 1.2, 0.5);
        if (q) { post(q, 4, col, 0.25); S(0.4, 0, 1.6); solid.cyl(up(q, 4), 0.5, 0.5, 1, col, 8); }
      }
    } else if (L.kind === 'ledge') {
      const col = mul(ACC.ledge as RGB, 0.8), tile = atlas.notice('drop', 'DROP', ACC_HEX.ledge);
      drape(over, t, L.s0, lipLen, D.ledgeLip, ACC.ledge, roadSpan());
      drape(over, t, L.s0 - 45, 45, D.approach, ACC.ledge, roadSpan());
      drape(over, t, L.land, 30, D.touch, ACC.ledge, fullSpan(1));
      for (const sd of [1, -1]) {
        roadside(L.s0 - 30, sd, 3.4, tile);
        // Cantilevered down-arrows hanging over the edge mark the line of the drop.
        const p = mount(L.lip - 1, sd, 1.2, 0.6);
        if (!p) continue;
        const h = headingAt(t.sample(L.lip));
        const H = L.launch > 0 ? 13 : 9.5;
        S(0.5, 0.2, 0.15);
        const f = frame(p, h);
        solid.box(f, -0.35, 0, -0.35, 0.35, H, 0.35, col, 0.7);
        const x0 = sd > 0 ? 0 : -6, x1 = sd > 0 ? 6 : 0;
        solid.box(f, x0, H - 0.6, -0.3, x1, H, 0.3, col);
        for (const k of [2.2, 5]) {
          const x = sd * k, y = H - 0.6;
          S(0.4, 0, 1.2);
          solid.box(f, x - 0.25, y - 1.4, -0.15, x + 0.25, y, 0.15, col);
          for (const d of [1, -1]) solid.face3(fp(f, x - 1, y - 1.4, 0.15 * d), fp(f, x + 1, y - 1.4, 0.15 * d), fp(f, x, y - 2.7, 0.15 * d), col, v3(f.z.x * d, 0, f.z.z * d));
        }
        // Beacons below, poking up past the lip.
        const q = mount(L.land + 12, sd, 1.2, 0.7);
        if (q) mast(q, L.drop + 6, col);
      }
    } else {
      const col = mul(rgb(0x1d9ee0), 1);
      const tile = atlas.notice('glide', 'GLIDE', ACC_HEX.glide, true);
      if (!layout.pads.some((p) => p.kind === 'glidePad')) drape(over, t, L.s0, lipLen, D.glide, ACC.glide, fullSpan());
      drape(over, t, L.s0 - 60, 60, D.approach, ACC.glide, roadSpan());
      gate(L.s0 - 24, 10, col, tile);
      // Swept wing fins at the launch.
      for (const sd of [1, -1]) {
        const p = mount(L.lip - 3, sd, 1.5, 1);
        if (!p) continue;
        const f = frame(p, headingAt(t.sample(L.lip)));
        const o = sd > 0 ? -1 : 1;
        S(0.4, 0.3, 0.2);
        solid.tube(fp(f, 0, 0, 0), fp(f, o * 5, 14, 2), 0.9, 0.3, PALE, 8, 0.7, true);
        S(0.4, 0, 1.4);
        solid.tube(fp(f, 0, 0.5, 0.9), fp(f, o * 5, 14, 2.4), 0.15, 0.12, col, 4);
        solid.tube(fp(f, o * 0.6, 3, 0), fp(f, o * 11, 7, 3), 0.5, 0.1, col, 4);
      }
      // Landing zone spans the expected touchdown spread.
      const neutral = 6 * Math.max(4, L.drop) + 13 + 3 * L.launch;
      let zone = Math.max(landLen, Math.min(200, neutral * 1.5 - L.gap));
      let run = 0;
      while (run < zone && t.isSolid(t.find(t.sWrap(L.land + run))[0]) && Math.abs(t.curv[t.find(t.sWrap(L.land + run))[0]]) < 1 / 150) run += 5;
      zone = Math.max(30, run);
      drape(over, t, L.land, zone, D.landing, ACC.glide, roadSpan());
      const land = atlas.notice('land', 'LANDING', ACC_HEX.glide, true);
      for (const sd of [1, -1]) {
        drape(over, t, L.land, zone * 0.8, D.strip, ACC.glide, (s: RoadSample) => [sd * (outer(s, sd) - 1), 0.3]);
        const p = mount(L.land + 3, sd, 1.5, 1);
        if (p) {
          mast(p, L.drop + 8, col);
          const h = headingAt(t.sample(L.land));
          const o = sd > 0 ? -4.6 : 4.6;
          board(fp(frame(p, h), o, 0, 0), h, 6, 8, 4, land);
        }
        for (let d = 24; d < zone - 5; d += 24) {
          const q = mount(L.land + d, sd, 1.2, 0.4);
          if (!q) continue;
          post(q, 3.5, STEEL, 0.12);
          S(0.4, 0, 1.6);
          solid.cyl(up(q, 3.5), 0.4, 0.4, 1.2, col, 8);
        }
        // Approach masts across the void, outside the flight corridor.
        for (let d = 15; d < L.gap - 5; d += 18) {
          const q = mount(L.lip + d, sd, 6, 1);
          if (q) mast(q, 10, col);
        }
      }
    }
  }

  for (const X of findExits(tracks)) {
    const side = X.side;
    const col = mul(ACC.exit as RGB, 0.8);
    const icon: Icon = X.dir > 0 ? 'left' : 'right';
    const tile = atlas.notice(icon, 'SHORTCUT', ACC_HEX.exit, true);
    // Where the cut line leaves the main carriageway.
    let exitAt = 40;
    let iExit = 0;
    for (let i = 0; i < side.n; i++) {
      const q = t.project(side.sm[i].pos);
      const m = t.sample(q.s);
      if (Math.abs(q.off) > outer(m, X.dir) + 3) { iExit = i; exitAt = Math.max(10, Math.min(70, t.delta(X.s, q.s))); break; }
    }
    const len = 30 + exitAt * 0.7;
    drape(over, t, X.s - 30, 30 + exitAt * 0.7, D.guide, ACC.exit, (s, v) => {
      const f = v / len;
      const target = f < 0.3 ? 0.35 * s.halfWidth : 0.35 * s.halfWidth + (outer(s, X.dir) - 1.5 - 0.35 * s.halfWidth) * ((f - 0.3) / 0.7);
      return [X.dir * target, 1.8];
    }, 1.8);
    // Continue the trail through the cut itself.
    const from = side.sm[iExit].s;
    drape(over, side, from, Math.max(5, side.L - from - 10), D.guide, ACC.exit, (s) => [0, Math.min(2, s.halfWidth)], 2);
    roadside(X.s - 32, X.dir, 3.6, tile, 7.2);
    // Gateposts framing the mouth.
    const look = fwdAlong(side, iExit);
    for (const k of [1, -1]) {
      for (let tries = 0; tries < 8; tries++) {
        const smp = side.sm[Math.min(side.n - 1, iExit + 2 + tries * 3)];
        const p = at(smp, k * (outer(smp, k) + 1.6));
        if (occ.blocked(p.x, p.z, 0.8, p.y - 0.5, p.y + 6, 6)) continue;
        c.reserve(p.x, p.z, 2);
        S(0.8);
        solid.box(frame(p, look), -1, -1.4, -1, 1, 0, 1, CONCRETE_DARK);
        mast(p, 11, col);
        board(fp(frame(p, look), 0, 0, 0.75), look, 6.5, 3.2, 3.2, atlas.notice(icon, 'CUT', ACC_HEX.exit));
        break;
      }
    }
  }
  S();
}

function fwdAlong(t: Track, i: number): number {
  const a = t.sm[0].pos, b = t.sm[Math.min(t.n - 1, i + 6)].pos;
  return headingOf(b.x - a.x, b.z - a.z);
}
