// Geometry for gantries, roadside signs and cameras.
import { frameAt } from '../kit/geom';
import type { Planting, TileCtx } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import { symPlate } from './catalogue';
import { drawErp } from './draw-erp';
import { ERP_DEPTH, type Gantry } from './gantries';
import type { Assembly } from './hero/assemble';
import { drawHeroErp, HERO_ERP_DEPTH } from './hero/erp';
import { boxTruss, knee, panel, walkway } from './hero/gantry';
import { galv, HAS_GALV, rim } from './hero/model';
import type { FaceOut } from './lamps';
import { nearFurniture, nearShelter } from './obstacles';
import type { Plate, Shape } from './legend';
import { upstream } from './route';
import { keepGantry, keepSign } from './select';
import { front, ngon, post, roundRect, slab, stamp, template, wx, wz } from './shape';
import type { Sign } from './signs';
import { blockedAt, kerbSite, liftOver, replaced, seatY, type Site } from './site';
import { onRace, racing, rich, sightline } from './stretch';

const GALV = 0xe4e2dc, GREY = 0x9aa1a6;
const steel = (m: MeshBuilder) => (HAS_GALV ? galv(m) : m.use('steel', GALV));

/** Tree clearance handed to the vegetation service. */
export type Clearing = Partial<NonNullable<Planting['clearances']>[number]> & { polygon?: [number, number][]; yMin?: number; yMax?: number; margin?: number };

/** Outline of a plate in unit coordinates centred on the origin, plus the texture window it covers. */
export function outline(shape: Shape): number[][] {
  switch (shape) {
    case 'disc': return ngon(0, 0, 0.5, 16);
    case 'oct': return ngon(0, 0, 0.5 / Math.cos(Math.PI / 8), 8, Math.PI / 8);
    case 'tri': return [[0.5, -0.5], [0, 0.5], [-0.5, -0.5]];
    case 'itri': return [[0.5, 0.5], [-0.5, 0.5], [0, -0.5]];
    default: return [[0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [-0.5, -0.5]];
  }
}

function emitFace(out: FaceOut[], p: Plate, x: number, y: number, z: number, heading: number, glow = 0) {
  out.push({ face: p.face, x, y, z, h: heading, w: p.w, t: p.h, s: p.shape, g: glow || (p.face.k === 'vms' ? 2 : 0.3) });
}

/** Backing plate: front surface at local z (facing -Z). */
function backing(m: MeshBuilder, p: Plate, x: number, y: number, z: number, th: number, far: boolean) {
  if (p.shape === 'rect' || far) {
    const x0 = x - p.w / 2, x1 = x + p.w / 2, y0 = y - p.h / 2, y1 = y + p.h / 2;
    m.quad([x0, y0, z + th], [x1, y0, z + th], [x1, y1, z + th], [x0, y1, z + th]);
    if (!far) slab(m, roundRect(x, y, p.w, p.h, 0), z, z + th, 'none');
    return;
  }
  slab(m, outline(p.shape).map(([a, b]) => [x + a * p.w, y + b * p.h]), z, z + th, 'back', false);
}

interface Spot3 { x: number; y: number; z: number }
function legFor(ctx: TileCtx, g: Gantry, p: Site, top: number): Spot3 | null {
  const { city, clear } = ctx, e = g.step.e, h = top - p.y;
  // Fitted structures keep their footings and guardrails well off the race surface.
  if (g.race) return { x: p.x, y: seatY(city, clear, p), z: p.z };
  const pad = g.fitted ? 1.6 : 0.6;
  const hit = (q: Spot3) => blockedAt(clear, q, h, pad) || (!!g.fitted && onRace(clear, q.x, q.z, q.y, 2));
  if (!hit(p)) return { x: p.x, y: seatY(city, clear, p), z: p.z };
  const f = frameAt(e.pts, e.cum, p.s);
  let spare: Spot3 | null = null, limit = p.out + 26;
  for (let o = p.out + 1.5; o < limit; o += 1.5) {
    const l = p.side * (e.width / 2 + o), x = f.x + f.dz * l, z = f.z - f.dx * l;
    if (clear.blocked('props', x, z, pad + 0.2, f.y, top) || (g.fitted && onRace(clear, x, z, f.y, 2))) continue;
    if (e.grade === 'ground' && city.buildingAt(x, z)) break;
    // carry on across a neighbouring carriageway to the next usable kerb
    const s = kerbSite(city, e, p.s, p.side, o + 0.5, 0.5);
    if (!s || hit(s)) continue;
    const at = { x: s.x, y: seatY(city, clear, s), z: s.z };
    if (!nearShelter(city, s.x, s.z, s.y, 1.5, 1.2) && !nearFurniture(city, s.x, s.z, s.y, 0.6, true)) return at;
    if (!spare) { spare = at; limit = Math.min(limit, o + 8); }
  }
  return spare;
}

export interface Resolved { L: Spot3 | null; R: Spot3 | null; y0: number; y1: number }

/** Apply clearance to a gantry. A structure that loses the support it needs is removed whole. */
export function resolveGantry(ctx: TileCtx, g: Gantry): Resolved | null {
  const { city, clear } = ctx, e = g.step.e;
  if (replaced(clear, e) || (g.geo && clear.isReplaced(g.geo))) return null;
  if (g.fitted === 'twin' && racing(clear, g.f.x, g.f.z)) return null;
  const st = city.data.structures[e.structure];
  if (st && clear.skipped(st)) return null;
  let y0 = g.f.y + g.clear, y1 = y0 + gantryDepth(g);
  let L: Spot3 | null = g.left, R: Spot3 | null = g.right;
  if (!clear.empty) {
    const a = g.left ?? { x: g.f.x + wx(g.face, g.half * 0.8, 0), z: g.f.z + wz(g.face, g.half * 0.8, 0) };
    const b = g.right ?? { x: g.f.x + wx(g.face, -g.half * 0.8, 0), z: g.f.z + wz(g.face, -g.half * 0.8, 0) };
    const up = liftOver(clear, a.x, a.z, b.x, b.z, y0, y1, g.kind === 'erp' ? 3.6 : 2.6);
    if (up === null) return null;
    y0 += up + (up ? 0.1 : 0); y1 = y0 + gantryDepth(g);
    L = g.left && legFor(ctx, g, g.left, y1); R = g.right && legFor(ctx, g, g.right, y1);
    if (!L && !R) return null;
    if ((!L || !R) && (g.kind === 'erp' || g.kind === 'height')) return null;
    const A = L ?? a, B = R ?? b;
    if (liftOver(clear, A.x, A.z, B.x, B.z, y0, y1, 0) === null) return null;
  }
  return { L, R, y0, y1 };
}

export const gantryDepth = (g: Gantry) => (g.fitted ? HERO_ERP_DEPTH : g.kind === 'erp' ? (g.truss ? 2.0 : ERP_DEPTH) : g.kind === 'height' ? 1.0 : (g.plate?.h ?? 1.2) + 0.1);

export function drawGantry(ctx: TileCtx, g: Gantry, out: FaceOut[], m: MeshBuilder, clearing: Clearing[] = [], kit?: Assembly) {
  const r = resolveGantry(ctx, g);
  if (!r || !keepGantry(ctx, g, r)) return;
  const { L, R, y0 } = r, far = ctx.lod > 0, { f, face } = g;
  const cx = Math.cos(face), sz = Math.sin(face);
  const lx = (p: { x: number; z: number }) => (p.x - f.x) * cx - (p.z - f.z) * sz;
  // driver left = local +X
  const depth = gantryDepth(g), cant = !L || !R;
  const plate = g.plate, pw = plate?.w ?? 1;
  let px = g.shift ?? 0;
  if (L && !R) px = Math.min(lx(L) - 0.8 - pw / 2, px);
  else if (R && !L) px = Math.max(lx(R) + 0.8 + pw / 2, px);
  const xa = R ? lx(R) : px - pw / 2, xb = L ? lx(L) : px + pw / 2;
  const origin = (dx: number, dz: number): [number, number] => [f.x + wx(face, dx, dz), f.z + wz(face, dx, dz)];
  const seg = far ? 4 : ctx.quality === 'low' ? 6 : 10;

  if (ctx.lod < 2) {
    // Keep trunks off the legs and crowns out of the drivers' view of the panel.
    for (const p of [L, R]) if (p) clearing.push({ corridor: [origin(lx(p), -1), origin(lx(p), 1.5)], halfWidth: 2, affects: 'trees', yMin: p.y - 2, yMax: r.y1 + 2 });
    if (g.kind !== 'height' && !g.truss) {
      const c0 = g.kind === 'erp' ? -g.half : px - pw / 2, c1 = g.kind === 'erp' ? g.half : px + pw / 2;
      // Follow the approach around bends.
      const u = g.race ? { x: f.x - f.dx * 26, z: f.z - f.dz * 26 } : upstream(ctx.city, g.step, f.s, 26), ex = lx(u), ez = Math.min(-12, (u.x - f.x) * sz + (u.z - f.z) * cx);
      clearing.push(sightline(origin, c0, c1, ex, ez, g.kind === 'erp' ? 2.5 : 5.5, y0 - 3, r.y1 + 4, g.kind === 'erp' ? g.half * 0.5 : Math.max(g.half, (c1 - c0) / 2) * 0.9));
    }
  }

  m.reset();
  const fine = !!kit && rich(ctx.quality);
  if (g.fitted) { drawHeroErp(ctx, g, out, m, xa, xb, R!.y, L!.y, y0); return; }
  if (fine && g.kind === 'erp') { drawHeroErp(ctx, g, out, m, xa, xb, R!.y, L!.y, y0); return; }
  if (g.kind === 'erp') {
    // Lifted over a race, the span carries the housing so it reads from the track.
    const shown = g.truss && y0 > g.f.y + g.clear + 0.01 ? { ...g, truss: false } : g;
    drawErp(ctx, shown, out, m, xa, xb, R!.y, L!.y, y0); return;
  }

  // legs
  const beamY = y0 + (g.kind === 'dir' || g.kind === 'vms' ? depth * 0.5 : 0.5);
  for (const p of [L, R]) {
    if (!p) continue;
    const [x, z] = origin(lx(p), 0.4), top = beamY + 0.45;
    const rad = cant ? 0.28 : 0.22;
    const k = m.vertexCount;
    steel(m).cyl(x, p.y - 0.2, z, rad, rad * 0.8, top - p.y + 0.2, seg, !far);
    if (!far) {
      m.groundAO(k, p.y, 2.5, 0.7);
      // sits inside the detailed footing
      const inset = kit ? 0.06 : 0;
      m.use('concreteWeathered', 0xe0dcd4, 0.85).cyl(x, p.y - 0.4, z, rad + 0.2 - inset, rad + 0.14 - inset, 0.75 - inset, seg, true);
      m.use('steelDark').cyl(x, p.y + 0.35 - inset, z, rad + 0.1, rad + 0.1, 0.05, seg, true);
      m.use('paint', 0xc8a030).cyl(x, p.y + 0.9, z, rad + 0.01, rad + 0.005, 0.25, seg, false);
      kit?.extra(`footing:${rad}`, x, p.y, z, face);
    }
  }

  m.place(f.x, 0, f.z, face);
  const span = xb - xa, mid = (xa + xb) / 2;
  if (g.kind === 'height') {
    m.use('steel').box(mid, y0 + 0.5, 0.4, span, 0.35, 0.35, true);
    m.use('paint', 0xe8b820).box(mid, y0 + 0.1, 0.4, Math.min(span - 1, g.half * 2), 0.3, 0.12, true);
    m.use('paint', 0x333333).box(0, y0, 0.36, 1.2, 1.1, 0.05);
    const [x, z] = origin(0, 0.3);
    emitFace(out, symPlate('wHeight', '4.5m', 1.3), x, y0 + 0.55, z, face, 0.5);
    m.reset();
    return;
  }
  // braced two-chord beam
  steel(m);
  if (fine) {
    boxTruss(m, xa, xb, beamY);
    if (L) knee(m, xb, beamY, -1);
    if (R) knee(m, xa, beamY, 1);
    walkway(m, Math.max(xa, px - pw / 2 - 0.5), Math.min(xb, px + pw / 2 + 0.5), beamY);
  } else if (far || cant) m.tube([xa, beamY, 0.4], [xb, beamY, 0.4], 0.2, 0.2, far ? 4 : 8);
  else {
    for (const dy of [-0.4, 0.4]) m.tube([xa, beamY + dy, 0.4], [xb, beamY + dy, 0.4], 0.1, 0.1, 6);
    const n = Math.max(2, Math.round(span / 1.3)), d = span / n;
    for (let i = 0; i < n; i++) m.tube([xa + i * d, beamY + (i % 2 ? 0.4 : -0.4), 0.4], [xa + (i + 1) * d, beamY + (i % 2 ? -0.4 : 0.4), 0.4], 0.045, 0.045, 4);
  }
  if (cant && !far && !fine) {
    const base = L ? xb : xa, s = L ? -1 : 1;
    m.tube([base, beamY, 0.4], [base + s * 2.2, beamY, 0.4], 0.24, 0.2, 8);
  }
  if (plate) {
    const cy = y0 + 0.05 + plate.h / 2;
    const framed = fine && g.kind === 'dir';
    if (framed) panel(m, px, cy, plate.w, plate.h, beamY);
    else {
      m.use('aluminium', g.kind === 'vms' ? 0x404040 : 0xb4b4b0);
      backing(m, plate, px, cy, 0, g.kind === 'vms' ? 0.5 : 0.12, far);
    }
    if (kit && g.kind === 'dir' && !framed) {
      // folded frame around the panel and horizontal stiffeners across its back
      m.use('aluminium', 0xc4c4c0); rim(m, roundRect(px, cy, plate.w + 0.08, plate.h + 0.08, 0), 0.01, 0.05, 0.05);
      for (const k of [-0.3, 0, 0.3]) m.box(px, cy + k * plate.h - 0.04, 0.15, plate.w - 0.2, 0.08, 0.06, true);
    }
    if (!far) {
      m.use('steelDark');
      if (!framed) for (let x = px - plate.w / 2 + 0.6; x < px + plate.w / 2 - 0.3; x += Math.max(1.8, plate.w / 5)) {
        m.box(x, y0 + 0.2, 0.2, 0.1, plate.h - 0.3, 0.16);
        if (g.kind === 'dir') for (const dy of cant ? [0] : [-0.4, 0.4]) m.box(x, beamY + dy - 0.13, 0.38, 0.16, 0.26, 0.3, true);
      }
    }
    const [x, z] = origin(px, -0.02);
    emitFace(out, plate, x, cy, z, face, g.kind === 'vms' ? 2.4 : 0.55);
  }
  m.reset();
}

function cameraBody() {
  return template('cam', (m) => {
    m.use('paint', 0xd8b040).box(0, 0, 0, 0.55, 0.75, 0.7, true);
    m.use('paint', 0xdddddd).box(0, 0.75, -0.05, 0.65, 0.05, 0.9, true);
    m.use('glassOpaque', 0x888888); front(m, -0.2, 0.38, 0.2, 0.65, -0.36);
    m.use('glassOpaque', 0xffffff); front(m, -0.16, 0.1, 0.16, 0.3, -0.36);
  });
}

function drawBlade(m: MeshBuilder, out: FaceOut[], p: Plate, x: number, y: number, z: number, face: number, flip: boolean, far: boolean) {
  const off = ((flip ? -1 : 1) * (p.w / 2 + 0.04)) * -1;
  const cx = x + wx(face, off, 0), cz = z + wz(face, off, 0);
  if (!far) { m.use('aluminium').place(cx, y, cz, face).box(0, -p.h / 2, 0, p.w, p.h, 0.03); m.reset(); }
  for (const h of [face, face + Math.PI]) emitFace(out, p, cx + wx(h, 0, -0.022), y, cz + wz(h, 0, -0.022), h);
}

export function drawSign(ctx: TileCtx, s: Sign, out: FaceOut[], m: MeshBuilder, near: MeshBuilder, clearing: Clearing[] = []) {
  const far = ctx.lod > 0;
  if (far && s.kind !== 'twin') return;
  const total = s.plates.reduce((a, p) => a + p.h + 0.06, 0), H = s.kind === 'camera' ? 4.2 : s.base + total;
  const { clear, city } = ctx;
  if (!clear.empty && !s.fit?.race) {
    const e = city.edge(s.edge), st = city.data.structures[e.structure];
    if (replaced(clear, e) || (s.geo && clear.isReplaced(s.geo)) || (st && clear.skipped(st)) || blockedAt(clear, s, H, s.kind === 'twin' ? 1.2 : 0.4)) return;
  }
  if (!keepSign(ctx, s)) return;
  const y = seatY(city, clear, s), { x, z, face } = s;
  m.reset();
  if (s.kind === 'camera') {
    post(m, x, y, z, 0.12, 0.1, 3.4, 8, 0x8d9296);
    stamp(m, cameraBody(), x, y + 3.35, z, face);
    near.use('paint', 0x9c9a90).place(x, y, z, face).box(0, 0.6, 0.27, 0.45, 0.7, 0.3, true);
    near.reset();
    return;
  }
  if (s.kind === 'blade') {
    post(m, x, y, z, 0.045, 0.04, H + 0.05, 6, 0xe8e8e4);
    drawBlade(m, out, s.plates[0], x, y + s.base + s.plates[0].h / 2, z, face, !!s.flip, far);
    return;
  }
  const w = Math.max(...s.plates.map((p) => p.w));
  const offs = s.kind === 'twin' ? [-w * 0.3, w * 0.3] : [0];
  if (s.kind === 'twin') {
    // Open the view of the board from the approach.
    clearing.push(sightline((a, d) => [x + wx(face, a, d), z + wz(face, a, d)], -w / 2, w / 2, 0, -16, 2, y - 2, y + H + 2, w / 2));
  }
  for (const o of offs) {
    const px = x + wx(face, o, 0), pz = z + wz(face, o, 0);
    if (far) m.use('paint', GREY).cyl(px, y, pz, 0.08, 0.08, H - 0.1, 3, false);
    else post(m, px, y, pz, s.kind === 'twin' ? 0.08 : 0.042, s.kind === 'twin' ? 0.08 : 0.042, H - 0.12, s.kind === 'twin' ? 8 : 6, GREY);
  }
  let top = y + H;
  const zf = s.kind === 'twin' ? -0.12 : -0.06;
  for (const p of s.plates) {
    const cy = top - p.h / 2;
    const b = s.kind === 'twin' ? m : near;
    b.use('aluminium', 0xb8b8b8).place(x, cy, z, face);
    backing(b, p, 0, 0, zf, 0.025, far);
    b.reset();
    emitFace(out, p, x + wx(face, 0, zf - 0.005), cy, z + wz(face, 0, zf - 0.005), face);
    top -= p.h + 0.06;
  }
}
