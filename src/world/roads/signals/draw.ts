// Emits geometry and lamp descriptors for planned poles.
import { frameAt, wrapAngle } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import { A_AMBER, A_BEACON, A_FAR, A_GREEN, A_RED, A_STOP, A_WAIT, A_WALK, G_BLOCK, G_DISC, G_GLOBE, G_MAN_STOP, G_MAN_WALK, type Lamp } from './lamps';
import type { Head, Pole } from './layout';
import { back, bracket, COL, front, hood, housing, roundRect, slab, stamp, template, wx, wz } from './shape';
import { keepPole } from './select';
import { blockedAt, kerbSite, liftOver, replaced, seatY, spanBlocked } from './site';

/** Vehicle head: lens radius and aspect pitch. */
export const LENS = 0.13, PITCH = 0.34, STANDOFF = 0.34;
/** Centre heights above the foot. */
const HEAD_Y = 3.2, PED_Y = 3.05, BEACON_Y = 2.75, BEACON_R = 0.17, MAST_SCALE = 1.25;
const BOARD_H = PITCH * 3 + 0.22;

type Detail = 0 | 1 | 2;

function vehicleHead(d: Detail) {
  return template('vh' + d, (m) => {
    const H = PITCH * 3 + 0.05, W = 0.37, bw = W + 0.22, bh = BOARD_H;
    m.use('plastic', COL.board);
    if (d === 2) { front(m, -bw / 2 + 0.04, -bh / 2 + 0.04, bw / 2 - 0.04, bh / 2 - 0.04, 0); back(m, -bw / 2 + 0.04, -bh / 2 + 0.04, bw / 2 - 0.04, bh / 2 - 0.04, 0); return; }
    slab(m, roundRect(0, 0, bw, bh, d ? 0 : 0.05, 1), 0.012, 0.032, 'both', !d);
    m.use('paint', 0xffffff);
    const e = 0.045, x = bw / 2 - 0.03, y = bh / 2 - 0.03, c = 0, z = 0.004;
    front(m, -x + c, -y, x - c, -y + e, z); front(m, -x + c, y - e, x - c, y, z);
    front(m, -x, -y + c, -x + e, y - c, z); front(m, x - e, -y + c, x, y - c, z);
    m.use('plastic', COL.head);
    front(m, -W / 2, -H / 2, W / 2, H / 2, 0);
    if (d) housing(m, 0, W, H, 0.03, 0.22, 0.05);
    for (let i = -1; i <= 1; i++) {
      m.use('plastic', COL.head);
      if (!d) {
        // one moulded section per aspect, with a bezel and rear ribs
        housing(m, i * PITCH, W, PITCH - 0.015, 0.03, 0.24, 0.06);
        slab(m, roundRect(0, i * PITCH, W, PITCH - 0.01, 0), -0.03, 0, 'none');
      }
      m.use('plastic', 0x3a3d41);
      hood(m, 0, i * PITCH, LENS + (d ? 0.03 : 0.035), d ? 0.26 : 0.32, d ? 0.002 : -0.03, d ? 5 : 9);
    }
    if (!d) {
      m.use('plastic', COL.head);
      for (let i = -1; i <= 1; i++) front(m, -W / 2, i * PITCH - PITCH / 2 + 0.005, W / 2, i * PITCH + PITCH / 2 - 0.005, -0.03);
      m.use('steelDark'); bracket(m, 0.36, 0.2, STANDOFF + 0.02); bracket(m, -0.36, 0.2, STANDOFF + 0.02);
      m.use('aluminium', 0x999999).box(0, -0.2, 0.27, W + 0.1, 0.04, 0.04); m.box(0, 0.2, 0.27, W + 0.1, 0.04, 0.04);
    }
  });
}

function walkHead(d: Detail) {
  return template('wh' + d, (m) => {
    m.use('plastic', COL.head);
    if (d === 2) return;
    housing(m, 0, 0.36, 0.7, 0, 0.2, 0.04);
    front(m, -0.18, -0.35, 0.18, 0.35, 0);
    for (const s of [-1, 1]) hood(m, 0, s * 0.17, 0.165, 0.22, 0.002, d ? 4 : 7);
    if (!d) bracket(m, 0, 0.18, 0.32);
  });
}

function buttonBox() {
  return template('btn', (m) => {
    m.use('plastic', COL.head);
    slab(m, roundRect(0, 0, 0.16, 0.3, 0.07, 2), -0.16, -0.06);
    m.use('aluminium').box(0, -0.1, -0.165, 0.08, 0.08, 0.012);
  });
}

function lamp(out: Lamp[], x: number, y: number, z: number, heading: number, r: number, slot: number, aspect: number, glyph: number, phase = 0) {
  out.push({ x, y, z, heading, r, slot, aspect, glyph, phase });
}

/** Draw one head with its lens plane centred at (x, y, z). */
function drawHead(m: MeshBuilder, out: Lamp[], h: Head, x: number, y: number, z: number, d: Detail, k = 1) {
  const fz = d === 0 && h.kind !== 'walk' ? -0.04 * k : -0.012;
  const at = (dy: number, r: number, a: number, g: number) => lamp(out, x + wx(h.heading, 0, fz), y + dy, z + wz(h.heading, 0, fz), h.heading, r, h.slot, a, g);
  if (h.kind === 'walk') {
    if (d === 2) return;
    stamp(m, walkHead(d), x, y, z, h.heading, k);
    at(0.17, 0.145, A_STOP, G_MAN_STOP); at(-0.17, 0.145, A_WALK, G_MAN_WALK);
    return;
  }
  if (d < 2 || (h.kind === 'main' && !h.secondary)) stamp(m, vehicleHead(d), x, y, z, h.heading, k);
  if (d === 2) { if (h.kind === 'main' || !h.secondary) at(0, 0.42, A_FAR, G_DISC); return; }
  at(PITCH * k, LENS * k, A_RED, h.glyph); at(0, LENS * k, A_AMBER, h.glyph); at(-PITCH * k, LENS * k, A_GREEN, h.glyph);
}

/** Height of the mast head centre: the lowest edge of the backboard stays at mast.y or above. */
export const mastCentre = (p: Pole) => (p.mast?.y ?? 0) + (BOARD_H / 2) * MAST_SCALE + 0.05;

export interface Placing { x: number; y: number; z: number; moved: boolean; mast: boolean; lift?: number }

/** Resolve clearance. Returns the foot of the pole to build, and whether it was relocated or stripped. */
export function resolve(ctx: TileCtx, p: Pole): Placing | null {
  if (p.at) return p.at;
  const { city, clear } = ctx, e = city.edge(p.edge);
  if (replaced(clear, e)) return null;
  const st = city.data.structures[e.structure];
  if (st && clear.skipped(st)) return null;
  const M = p.mast;
  const up = M ? liftOver(clear, p.x, p.z, M.x, M.z, M.y, mastCentre(p) + 1.7) : null, lift = up ? up + 0.1 : 0;
  const mastTop = M ? mastCentre(p) + 1.7 + lift : 0, mastOk = up !== null;
  const h = p.kind === 'beacon' ? 3 : 4, full = mastOk ? mastTop - p.y : h;
  if (!blockedAt(clear, p, full)) return { x: p.x, y: seatY(city, clear, p), z: p.z, moved: false, mast: mastOk, lift };
  // Far-side masts keep their place beside a race like primaries do.
  if (p.kind !== 'signal' || !(mastOk || p.heads.some((q) => q.kind !== 'walk' && !q.secondary))) return null;
  // Step the primary outward past the cleared corridor so its heads stay in view; drop it when there is no room.
  const reach = mastOk ? 14 : 6, f = frameAt(e.pts, e.cum, p.s);
  for (let o = p.out + 1; o <= p.out + reach; o += 1) {
    const l = p.side * (e.width / 2 + o);
    if (blockedAt(clear, { x: f.x + f.dz * l, y: f.y, z: f.z - f.dx * l }, h)) continue;
    const s = kerbSite(city, e, p.s, p.side, o + 0.3, 0.3);
    if (!s || blockedAt(clear, s, full)) return null;
    const keep = mastOk && !!M && !spanBlocked(clear, s.x, s.z, p.x, p.z, M.y + lift, mastTop);
    if (o > p.out + 6 && !keep) return null;
    return { x: s.x, y: seatY(city, clear, s), z: s.z, moved: true, mast: keep, lift };
  }
  return null;
}

/** Top of a signal pole above its foot. */
function poleTop(p: Pole, mast = !!p.mast) {
  if (mast) return mastCentre(p) - p.y + 1.65;
  return p.heads.some((h) => h.kind !== 'walk') ? HEAD_Y + 0.45 : PED_Y + 0.6;
}

export function drawPole(ctx: TileCtx, p: Pole, out: Lamp[], near: MeshBuilder, m: MeshBuilder): boolean {
  const r = resolve(ctx, p);
  if (!r || !keepPole(ctx, p, r)) return false;
  const d: Detail = ctx.lod > 0 ? 2 : ctx.quality === 'low' ? 1 : 0;
  const seg = ctx.lod ? 3 : ctx.quality === 'high' || ctx.quality === 'ultra' ? 10 : d ? 6 : 8;
  const { x, y, z } = r;
  m.reset();

  if (p.kind === 'beacon') {
    if (ctx.lod === 0) {
      const n = 9, sh = BEACON_Y / n;
      for (let i = 0; i < n; i++) {
        m.use('paint', i % 2 ? COL.white : COL.black, i === 0 ? 0.7 : 1).cyl(x, y + i * sh - (i ? 0 : 0.1), z, 0.06, 0.06, sh + (i ? 0 : 0.1), d ? 6 : 8, false);
      }
      m.use('paint', COL.black).cyl(x, y + BEACON_Y, z, 0.07, 0.11, 0.06, 8, true);
    } else if (ctx.lod > 1) return true;
    else m.use('paint', 0x808080).cyl(x, y, z, 0.07, 0.07, BEACON_Y, 3, false);
    lamp(out, x, y + BEACON_Y + 0.05 + BEACON_R * 0.9, z, 0, BEACON_R, 0, A_BEACON, G_GLOBE, p.phase);
    return true;
  }

  if (ctx.lod === 0 || p.mast || p.heads.some((h) => h.kind === 'main' && !h.secondary)) {
    const top = poleTop(p, r.mast) + (r.mast ? r.lift ?? 0 : 0);
    const rad = r.mast ? 0.24 : 0.1;
    if (ctx.lod) m.use('paint', COL.pole).cyl(x, y, z, rad * 1.1, rad * 0.7, top, 3, false);
    else {
      // tapered post on a flared foot and bolted base plate
      m.use('paint', COL.pole).cyl(x, y, z, rad, rad * 0.62, top, seg, true);
      m.use('paint', COL.black, 0.8).cyl(x, y - 0.1, z, rad + 0.05, rad + 0.01, 0.45, seg, false);
      m.use('castIron').cyl(x, y - 0.1, z, rad + 0.11, rad + 0.1, 0.15, seg, true);
      if (r.mast) m.use('concreteWeathered', 0xffffff, 0.85).cyl(x, y - 0.2, z, 0.5, 0.46, 0.28, seg, true);
      if (!d) {
        m.use('steelDark');
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78, q = rad + 0.07; m.box(x + Math.cos(a) * q, y + 0.05, z + Math.sin(a) * q, 0.035, 0.04, 0.035); }
        m.cyl(x, y + top, z, rad * 0.66, rad * 0.3, 0.06, seg, false);
        m.use('paint', COL.black).box(x, y + 0.6, z - rad * 0.95, 0.09, 0.3, 0.05);
      }
    }
  }

  for (const h of p.heads) {
    if (r.moved && (h.kind === 'walk' || h.secondary)) continue;
    let dy = h.kind === 'walk' ? PED_Y : HEAD_Y;
    // keep pedestrian heads out of the vehicle backboards
    if (h.kind === 'walk' && p.heads.some((o) => o.kind !== 'walk' && Math.abs(wrapAngle(o.heading - h.heading)) < 2.0)) dy = HEAD_Y - 1.03;
    const off = (h.kind === 'walk' ? 0.31 : STANDOFF) + (r.mast ? 0.1 : 0), lx = -h.shift, lz = -off;
    drawHead(m, out, h, x + wx(h.heading, lx, lz), y + dy, z + wz(h.heading, lx, lz), d);
  }
  if (r.mast && p.mast) {
    const lift = r.lift ?? 0, cy = mastCentre(p) + lift, ay = cy + 0.8;
    const ex = p.mast.x - x, ez = p.mast.z - z, len = Math.hypot(ex, ez), ux = ex / len, uz = ez / len;
    m.use('paint', COL.pole).tube([x, ay, z], [p.mast.x + ux * 0.6, ay + 0.15, p.mast.z + uz * 0.6], 0.17, 0.09, Math.max(3, seg - 2), !d);
    if (ctx.lod === 0) {
      // knee brace kept above the mast clearance; the second chord stiffens the arm
      m.tube([x, p.mast.y + lift + 0.1, z], [x + ux * 2.6, ay + 0.05, z + uz * 2.6], 0.07, 0.07, d ? 4 : 6);
      m.tube([x, ay + 0.75, z], [x + ux * Math.min(len, 5), ay + 0.1, z + uz * Math.min(len, 5)], 0.05, 0.04, d ? 3 : 5);
      if (!d) for (const by of [ay - 0.25, ay + 0.2]) m.use('castIron').cyl(x, by - 0.04, z, 0.19, 0.19, 0.08, seg, false);
    }
    for (const h of p.mast.heads) {
      const lx = -h.shift * MAST_SCALE;
      const hx = p.mast.x + wx(h.heading, lx, 0.1), hz = p.mast.z + wz(h.heading, lx, 0.1);
      if (d < 2) m.use('paint', COL.head).box(hx, cy + 0.3, hz, 0.1, 0.7, 0.1);
      drawHead(m, out, h, p.mast.x + wx(h.heading, lx, -0.15), cy, p.mast.z + wz(h.heading, lx, -0.15), d, MAST_SCALE);
    }
  }
  if (!d && !r.moved) for (const b of p.buttons) {
    stamp(near, buttonBox(), x, y + 1.1, z, b.heading);
    lamp(out, x + wx(b.heading, 0, -0.17), y + 1.16, z + wz(b.heading, 0, -0.17), b.heading, 0.03, b.slot, A_WAIT, G_BLOCK);
  }
  return true;
}
