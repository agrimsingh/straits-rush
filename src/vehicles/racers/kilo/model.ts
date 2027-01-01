/** Kilo's hard-surface construction. Authored in kart space in the bind (driving) pose. */
import * as THREE from 'three';
import { BONE_POS, FIT, SKELETON } from '../../core/fit';
import { Builder, L, ball, box, cyl, frontArc, lathe, loft, cornerPath, rrect, setKitLod, slab, surf, tube, type Mat, type P2, type Part, type Place, type Sect, type V } from './kit';
import { ANTENNA, BARREL, ROD_GAP, DRUM, DRUM_R, HEAD, LAMP, MODE, RAMS, VISOR, kiloExtras, type Ram } from './layout';

const WHITE: Mat = { c: 0xc6c8c2, r: 0.34, m: 0 };
const LIME: Mat = { c: 0x93bd2e, r: 0.38, m: 0 };
const GREY: Mat = { c: 0x59606a, r: 0.45, m: 0.15 };
const GRAPH: Mat = { c: 0x30353c, r: 0.48, m: 0.35 };
const DARK: Mat = { c: 0x1c1e21, r: 0.6, m: 0.2, wear: 0.4 };
const RUBBER: Mat = { c: 0x232425, r: 0.78, m: 0, mode: MODE.rubber };
const STEEL: Mat = { c: 0x9a9ea2, r: 0.34, m: 1, mode: MODE.metal };
const GUN: Mat = { c: 0x55595e, r: 0.38, m: 1, mode: MODE.metal };
const CHROME: Mat = { c: 0xc8ccd0, r: 0.12, m: 1, mode: MODE.metal, wear: 0.1 };
const BRASS: Mat = { c: 0xb08d50, r: 0.34, m: 1, mode: MODE.metal };
const ROPE: Mat = { c: 0x6a655c, r: 0.55, m: 0.7, mode: MODE.drum };
const CABLE: Mat = { c: 0x5e5c58, r: 0.5, m: 1, mode: MODE.braid };
const GLASS: Mat = { c: 0x0b0a09, r: 0.06, m: 0, mode: MODE.visor };
const AMBER: Mat = { c: 0xc86a10, r: 0.15, m: 0, mode: MODE.lamp };

const H = Math.PI / 2;
/** Rotations that point a part's +Y along an axis. */
const PX: V = [0, 0, -H], NX: V = [0, 0, H], PZ: V = [H, 0, 0], NZ: V = [-H, 0, 0];
/** Rotations that point a slab's +Z face outward. */
const FZ: V = [0, Math.PI, 0], FX: V = [0, H, 0];

export const BUDGET = [24000, 5000, 1200];
const SOURCE_REV = 1;
export const BONES = [...SKELETON.map((b) => b.name as string), ...kiloExtras().map((e) => e.name)];

export function buildKilo(level: number, dense = false): Builder {
  setKitLod(level, dense);
  dense &&= level === 0;
  const B = new Builder(BONES);
  const hi = level === 0, mid = level < 2, lo = level === 2;
  const add = (g: Part, m: Mat, o?: Place) => { B.add(g, m, o); };

  /** Hex bolt seated at `at`, head pointing along rot. */
  const bolt = (at: V, rot: V | null, r = 0.0055, m = STEEL) => {
    if (!hi) return;
    add(lathe([[r, -0.002], [r, r * 0.7, -2], [r * 0.7, r], [0, r]], { n: 6 }), m, { at, rot: rot ?? [0, 0, 0] });
  };
  const bolts = (c: V, rad: number, n: number, rot: V | null, r = 0.004) => {
    if (!hi) return;
    B.in(c, rot, () => { for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; bolt([Math.cos(a) * rad, 0, Math.sin(a) * rad], null, r); } });
  };
  /** Capped pivot: boss, washer and centre nut, pointing along +Y of rot. */
  const pivot = (at: V, rot: V, r: number, h: number, m = GRAPH) => B.in(at, rot, () => {
    add(lathe([[r, -0.01], [r, h * 0.7, r * 0.15], [r * 0.72, h, -2], [0, h]], { n: 18 }), m);
    if (hi && r > 0.031) { add(cyl(r * 0.45, 0.006, { n: 12, open: 'bot' }), GUN, { at: [0, h + 0.002, 0] }); bolt([0, h + 0.004, 0], null, r * 0.22); }
  });
  const lamp = (at: V, rot: V | null, ch: number, r: number) => B.in(at, rot, () => {
    if (mid) add(lathe([[r * 1.3, -0.004], [r * 1.3, r * 0.45, r * 0.2], [r * 0.95, r * 0.55, -2], [r * 0.9, r * 0.3]], { n: 16 }), DARK);
    const d = (p: THREE.Vector3): P2 => [p.x / r, p.z / r];
    add(lathe(lo ? [[r, 0], [0, r * 0.8]] : [[r, 0.0, -1], [r * 0.95, r * 0.7, -1], [r * 0.6, r * 1.05, -1], [0, r * 1.15, -1]], { n: 16 }), AMBER, { aux: ch, decal: d });
    if (hi) for (const a of [0.6, 0.6 + H]) B.in([0, 0, 0], [0, a, 0], () => add(tube([[-r * 1.2, r * 0.4, 0], [-r * 0.9, r * 1.1, 0], [0, r * 1.35, 0], [r * 0.9, r * 1.1, 0], [r * 1.2, r * 0.4, 0]], 0.0016, { n: 3, smooth: 6 }), GUN));
  });
  /** Indicator channel that follows the mirrored side. */
  const sideCh = () => (B.mirror ? LAMP.left : LAMP.right);
  const cable = (pts: V[], r: number, blend: string) => {
    if (!hi) return;
    add(tube(pts, r, { n: 8, smooth: pts.length * 3 - 2 }), CABLE, { blend, aux: Math.round(r * 10000) });
    const a = new THREE.Vector3(...pts[0]), b = new THREE.Vector3(...pts[1]).sub(a).normalize();
    B.along(pts[0], a.add(b).toArray(), [1, 0.1, 0], () => add(cyl(r * 1.45, r * 3, { n: 8, open: 'bot' }), BRASS, { at: [0, r, 0] }));
  };

  const ram = (r: Ram) => {
    if (!mid || (r.id === 'wa' && !hi)) return;
    const keep = B.cur;
    const len = Math.hypot(r.pa[0] - r.pb[0], r.pa[1] - r.pb[1], r.pa[2] - r.pb[2]);
    const rad = r.r, bl = len * BARREL, ext = len * ROD_GAP;
    const eye = () => {
      if (!hi) return;
      add(cyl(rad, rad * 1.6, { n: 9, b: 0 }), GUN, { rot: PX });
    };
    B.on(`ram_${r.id}R_barrel`);
    B.along(r.pa, r.pb, [1, 0, 0.01], () => {
      eye();
      const y0 = rad * 0.7, stretch: [string, number] = [`ram_${r.id}R_mouth`, bl], a = bl * 0.6, c = bl * 0.6 + rad;
      add(lathe(hi ? [[0, y0], [rad * 1.12, y0, -2], [rad * 1.12, y0 + rad, -2], [rad, y0 + rad, -2], [rad, bl - rad, -2], [rad * 1.15, bl - rad, -2], [rad * 1.15, bl, -2], [rad * 0.5, bl]]
        : [[rad, 0], [rad, bl], [0, bl]], { n: 12 }), GREY, { stretch });
      if (hi) {
        add(cyl(rad * 0.38, rad, { n: 6, b: 0 }), BRASS, { at: [0, bl * 0.38, rad * 1.2], rot: PZ });
        add(lathe([[rad * 1.06, a], [rad * 1.06, c]], { n: 12 }), LIME, { stretch });
      }
    });
    B.on(`ram_${r.id}R_rod`);
    B.along(r.pb, r.pa, [1, 0, 0.01], () => {
      eye();
      const inner = len - ext;
      const rod = tube([[0, 0, 0], [0, inner, 0]], rad * 0.52, { n: 10 });
      // Rod shaft: outer end on the rod bone, buried end on the tip bone so it can pay out.
      const start = B.bone.length;
      add(rod, CHROME);
      const tip = B.id(`ram_${r.id}R_tip`), half = (B.bone.length - start) / 6;
      for (let k = half; k < half * 2; k++) B.bone[start + k * 3] = tip;
    });
    B.cur = keep;
  };

  /** Limb frame from a to b; `up` says which way local Z faces world up. */
  const limb = (a: readonly number[], b: readonly number[], hint: V, fn: (len: number, up: number) => void) =>
    B.along(a, b, hint, (len) => fn(len, new THREE.Vector3().setFromMatrixColumn(B.M, 2).y > 0 ? 1 : -1));
  /**
   * Drafted casting along local Y through rows of [t, halfX, halfZ, zOffset]. Ends are chamfered.
   */
  const cast = (y0: number, y1: number, rows: number[][], r: number, o: { ch?: number; flip?: number; caps?: boolean; rough?: boolean; lite?: boolean } = {}) => {
    const ch = o.ch ?? 0.01, fl = o.flip ?? 1;
    const S = (row: number[], ins = 0, dy = 0): Sect => ({ y: y0 + (y1 - y0) * row[0] + dy, x: row[1] - ins, z: row[2] - ins, r: Math.max(0.004, r - ins * 0.5), cz: (row[3] ?? 0) * fl });
    const a = rows[0], z = rows[rows.length - 1];
    const secs = lo ? [S(a), S(z)] : o.rough ? rows.map((q) => S(q)) : hi && ch > 0.005 && !o.lite ? [S(a, ch), S(a, ch * 0.3, ch * 0.3), S(a, 0, ch), ...rows.slice(1, -1).map((q) => S(q)), S(z, 0, -ch), S(z, ch * 0.3, -ch * 0.3), S(z, ch)]
      : hi ? [S(a, ch), S(a, 0, ch), ...rows.slice(1, -1).map((q) => S(q)), S(z, 0, -ch), S(z, ch)] : [S(a), ...rows.slice(1, -1).map((q) => S(q)), S(z)];
    const caps = (o.caps ?? true) && !o.rough;
    return loft(secs, { c: o.rough ? 2 : 3, e: hi && !o.rough && !o.lite ? 2 : 1, capTop: caps, capBot: caps, crease: 0.5 });
  };
  // Seams sit on the upper face; below the casting's mid plane the pattern slides out of range.
  const panel = (sx: number, sy: number, up: number, cy: number): Partial<Place> =>
    ({ mode: MODE.panel, aux: 0, decal: (p) => [p.x * sx + (p.z * up < 0 ? 0.5 : 0), (p.y - cy) * sy] });

  // ================= pelvis =================
  B.on('hips');
  {
    const z = 0.165;
    add(loft([
      { y: 0.302, x: 0.07, z: 0.08, r: 0.04, cz: z }, { y: 0.33, x: 0.1, z: 0.118, r: 0.045, cz: z },
      { y: 0.445, x: 0.105, z: 0.125, r: 0.045, cz: z }, { y: 0.475, x: 0.08, z: 0.09, r: 0.04, cz: z + 0.01 },
    ], { c: 3 }), GRAPH);
    B.in([0, 0.392, z - 0.124], FZ, () => {
      add(slab([[-0.03, -0.065, 0.012], [0.03, -0.065, 0.012], [0.05, 0.03, 0.012], [0.036, 0.06, 0.01], [-0.036, 0.06, 0.01], [-0.05, 0.03, 0.012]], 0.03, { b: 0.005, open: true }), WHITE);
      bolt([0.022, 0.035, 0.015], PZ); bolt([-0.022, 0.035, 0.015], PZ);
    });
  }

  // ================= winch drum =================
  const [, dy, dz] = DRUM, R = DRUM_R, W2 = 0.1;
  B.on('drum');
  B.in(DRUM, PX, () => {
    const pr: number[][] = [];
    const turns = 12;
    if (hi) { for (let i = 0; i < turns; i++) { const s = (2 * W2) / turns, y0 = -W2 + i * s; pr.push([R - 0.004, y0, -2], [R, y0 + s * 0.5, -1]); } pr.push([R - 0.004, W2, -1]); }
    else pr.push([R, -W2], [R, W2]);
    add(lathe(pr, { n: dense ? 17 : L(20, 26, 30) }), ROPE, { decal: (p, d) => [d[0], p.y] });
    for (const s of [-1, 1]) B.in([0, s * W2, 0], s > 0 ? null : [Math.PI, 0, 0], () => {
      add(lathe(lo ? [[R, 0], [R + 0.02, 0.005], [R + 0.02, 0.02]] : [[R - 0.012, -0.003], [R + 0.02, 0, 0.005], [R + 0.02, 0.016, 0.005], [0.04, 0.02]], { n: 26 }), GREY,
        { mode: MODE.panel, aux: 2, decal: (p) => [p.x, p.z] });
      // painted index marks on the rim make rotation readable
      if (mid) for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.4; add(box(0.012, 0.02, 0.04, { r: 0.003, step: 1 }), LIME, { at: [Math.cos(a) * (R + 0.018), 0.008, Math.sin(a) * (R + 0.018)], rot: [0, -a, 0] }); }
    });
    // ferruled rope end lashed to the drum
    if (mid) for (const [a, y] of [[0.3, 0.035], [3.4, -0.04]]) B.in([0, y, 0], [0, a, 0], () => {
      add(cyl(0.0125, 0.05, { n: 10 }), LIME, { at: [0, 0, -R + 0.004], rot: PX });
    });
  });

  B.on('spine');
  add(box(0.28, 0.05, 0.12, { r: 0.014, seg: 1, bot: [0.6, 0.9], skip: '+y' }), GRAPH, { at: [0, dy - 0.118, dz] });

  // ================= chest =================
  B.on('chest');
  const CZ = 0.195;
  {
    const body: Sect[] = [
      { y: 0.678, x: 0.14, z: 0.098, r: 0.035, cz: CZ },
      { y: 0.69, x: 0.155, z: 0.118, r: 0.04, cz: CZ },
      { y: 0.77, x: 0.176, z: 0.138, r: 0.045, cz: CZ - 0.012 },
      { y: 0.845, x: 0.176, z: 0.136, r: 0.045, cz: CZ - 0.008 },
      { y: 0.872, x: 0.162, z: 0.12, r: 0.045, cz: CZ },
      { y: 0.885, x: 0.135, z: 0.098, r: 0.04, cz: CZ + 0.004 },
    ];
    add(loft(lo ? [body[1], body[2], body[4]] : body, { c: 3, e: 2, capTop: 0.004, crease: 0.8 }), WHITE);
    // graphite lower guard over the drum
    if (mid) add(loft([{ y: 0.668, x: 0.13, z: 0.09, r: 0.03, cz: CZ }, { y: 0.688, x: 0.16, z: 0.123, r: 0.042, cz: CZ - 0.002 }, { y: 0.708, x: 0.164, z: 0.128, r: 0.043, cz: CZ - 0.005 }, { y: 0.712, x: 0.15, z: 0.11, r: 0.04, cz: CZ }], { c: 3, capTop: false }), GRAPH);
    // breast shield and race number
    B.in([0, 0.792, CZ - 0.148], [-0.08, 0, 0], () => B.in([0, 0, 0], FZ, () => {
      if (mid) add(slab([[-0.078, -0.07, 0.012], [0.078, -0.07, 0.012], [0.112, 0.02, 0.014], [0.1, 0.066, 0.014], [-0.1, 0.066, 0.014], [-0.112, 0.02, 0.014]], 0.036, { b: 0.005, open: true }), GRAPH, { at: [0, 0, -0.01] });
      add(slab(rrect(0.156, 0.104, 0.012), 0.01, { b: 0.0025, open: true }), WHITE, { at: [0, -0.002, 0.012 - (mid ? 0 : -0.004)], mode: MODE.plate, decal: (p) => [p.x / 1.04, p.y / 1.04] });
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) bolt([sx * 0.069, -0.002 + sy * 0.043, 0.017], PZ, 0.0034);
    }));
    // neck collar
    add(lathe(lo ? [[0.1, 0.875], [0.085, 0.905]] : [[0.105, 0.875], [0.105, 0.892, 0.006], [0.088, 0.906, 0.008], [0.062, 0.906, -2], [0.058, 0.89]], { n: 24, sz: 0.88 }), GRAPH, { at: [0, 0, 0.185] });
    if (hi) for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; bolt([Math.cos(a) * 0.076, 0.906, 0.185 + Math.sin(a) * 0.076 * 0.88], null, 0.004); }

    // rear power pack
    B.in([0, 0.8, 0.33], [0.1, 0, 0], () => {
      add(box(0.21, 0.16, 0.07, { r: 0.018, seg: 1, skip: '-z', top: [1, 0.95], bot: [0.85, 0.9] }), GRAPH);
      add(slab(rrect(0.165, 0.11, 0.014), 0.012, { b: 0.003, open: true }), WHITE, { at: [0, 0.012, 0.04], mode: MODE.plate, decal: (p) => [p.x / 1.1, p.y / 1.1] });
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) bolt([sx * 0.073, 0.012 + sy * 0.046, 0.046], PZ, 0.0036);
      if (mid) add(box(0.11, 0.016, 0.01, { r: 0.004, seg: 1, skip: '-z' }), AMBER, { at: [0, -0.06, 0.034], aux: LAMP.status, decal: (p) => [p.x / 0.055, p.y / 0.008] });
      if (mid) {
        for (const sx of [-1, 1]) {
          add(lathe([[0.012, -0.075], [0.024, -0.06, 0.012], [0.024, 0.055, 0.012], [0.01, 0.068]], { n: 14, seg: 2 }), GREY, { at: [sx * 0.122, 0, -0.008] });
          if (hi) add(cyl(0.0265, 0.016, { n: 14, open: 'both' }), DARK, { at: [sx * 0.122, 0.0, -0.008] });
          if (hi) add(cyl(0.011, 0.03, { n: 8, open: 'bot' }), GUN, { at: [sx * 0.122, 0.078, -0.008] });
        }
        // grab rail
        if (hi) add(tube([[-0.07, 0.07, 0], [-0.07, 0.094, 0.008], [-0.055, 0.106, 0.01], [0.055, 0.106, 0.01], [0.07, 0.094, 0.008], [0.07, 0.07, 0]], 0.007, { n: 6, smooth: L(12, 5) }), STEEL);
      }
    });
    // two-tone yard horn on the left deck
    if (mid) B.in([-0.112, 0.884, 0.13], null, () => {
      add(box(0.034, 0.02, 0.045, { r: 0.005, skip: '-y' }), GUN);
      for (const [x, len] of hi ? [[-0.012, 0.085], [0.013, 0.06]] : [[-0.012, 0.085]]) B.in([x, 0.02, 0.02], NZ, () => {
        add(lathe(hi ? [[0, -0.006], [0.01, 0, 0.004], [0.01, 0.014, -2], [0.0055, 0.018, -1], [0.007, len * 0.65, -1], [0.0135, len, -2], [0.0115, len, -2], [0.003, len * 0.7]] : [[0.008, 0], [0.006, len * 0.5], [0.013, len], [0, len * 0.8]], { n: 12 }), BRASS);
      });
    });
    if (mid) lamp([0.112, 0.884, 0.125], null, LAMP.horn, 0.013);
  }

  // ================= neck & head =================
  B.on('neck');
  add(lathe([[0.056, 0.87, -1], [0.05, 0.91, -1], [0.05, 0.95, -1]], { n: 16 }), GUN, { at: [0, 0, 0.18] });
  if (hi) add(cyl(0.064, 0.014, { n: 16 }), DARK, { at: [0, 0.912, 0.18] });

  B.on('head');
  {
    const vy = VISOR.y, hx = 0.136, hz = 0.12, cz = HEAD[2];
    const sec = (y: number, k: number, dz0 = 0, kz = k): Sect => ({ y, x: hx * k, z: hz * kz, r: 0.06 * k, rz: 0.075 * kz, cz: cz + dz0 });
    const warp = (p: THREE.Vector3) => { const t = Math.max(0, 1 - (p.x / hx) ** 2); p.z += (p.z < cz ? -1 : 0.6) * 0.016 * t; };
    const L3 = (a: Sect[]) => (lo && a.length > 3 ? [a[0], a[a.length >> 1], a[a.length - 1]] : a);
    // lower housing
    add(loft(L3([sec(0.922, 0.6, 0.01), sec(0.93, 0.84, 0.004), sec(0.942, 0.98), sec(0.962, 1), sec(0.968, 0.975)]), { warp, c: 4, e: 3, capTop: false }), WHITE);
    if (hi) add(loft([sec(0.96, 0.9), sec(1.06, 0.9)], { warp, c: 2, capTop: false, capBot: false }), DARK);
    const span = 0.205;
    const glassAt = (u: number, v: number, o: THREE.Vector3, off = 0) => {
      const out = 0.004 * Math.sin(clamp01(v) * Math.PI) - 0.006 + off;
      const [x, z] = frontArc(hx + out, hz + out, 0.06 + out, 0.075 + out, (u - 0.5) * 2 * span);
      warp(o.set(x, vy + (v - 0.5) * 0.092, cz + z));
    };
    add(surf(L(24, 10, 6), L(3, 1, 1), glassAt, [0, vy, cz], (u, v) => [(u - 0.5) * 2 * span, (v - 0.5) * 0.092]), GLASS, { aux: 0 });
    if (hi) for (const v of [0.08, 0.93]) {
      const pts: V[] = [], o = new THREE.Vector3();
      for (let i = 0; i <= 30; i++) { glassAt(i / 30, v, o, 0.005); pts.push(o.toArray() as V); }
      add(tube(pts, 0.0055, { n: 4, smooth: 18 }), RUBBER);
    }
    // rear shell behind the glass
    add(surf(L(16, 8, 4), 1, (u, v, o) => { const [x, z] = frontArc(hx, hz, 0.06, 0.075, (u - 0.5) * 0.46); warp(o.set(x, 0.955 + v * 0.115, cz - z)); }, [0, 1, cz]), WHITE);
    // lantern hood
    add(loft(lo ? [sec(1.046, 1.045, -0.007), sec(1.066, 1.045, -0.007)] : [sec(1.043, 0.9, -0.004), sec(1.046, 1.045, -0.007), sec(1.062, 1.045, -0.007), sec(1.068, 1.0)], { warp, c: 4, e: 3, capTop: false, capBot: false, crease: 0.75 }), GRAPH);
    add(loft([sec(1.066, 1.0), sec(1.09, 0.99)], { warp, c: 4, e: 3, capTop: false, capBot: false }), LIME);
    add(loft(L3([sec(1.089, 0.99), sec(1.104, 0.965), sec(1.118, 0.89), sec(1.128, 0.76), sec(1.133, 0.6)]), { warp, c: 4, e: 3, capTop: 0.005, capBot: false }), WHITE);
    // visor end cheeks with trunnion
    for (const s of [-1, 1]) {
      if (mid) add(box(0.024, 0.1, 0.04, { r: 0.008, seg: 1 }), WHITE, { at: [s * (hx - 0.009), vy + 0.002, cz - 0.012] });
      B.in([s * (hx - 0.004), vy, cz + 0.005], s > 0 ? PX : NX, () => {
        add(lathe(lo ? [[0.036, 0], [0.03, 0.02], [0, 0.02]] : [[0.037, -0.01], [0.037, 0.014, 0.006], [0.028, 0.022, -2], [0, 0.022]], { n: 20 }), GRAPH);
        if (mid) add(cyl(0.018, 0.008, { n: 14, open: 'bot' }), LIME, { at: [0, 0.025, 0] });
      });
    }
    if (mid) {
      // lantern cap
      add(lathe([[0.046, 1.13], [0.046, 1.142, 0.005], [0.032, 1.147, -2], [0.032, 1.157, -2], [0.043, 1.159, -2], [0.04, 1.167, 0.006], [0.02, 1.174, -1], [0, 1.176]], { n: 20 }), GREY, { at: [-0.012, 0, cz + 0.004] });
      if (hi) add(cyl(0.0335, 0.007, { n: 20, b: 0, open: 'both' }), DARK, { at: [-0.012, 1.152, cz + 0.004] });
    }
    if (hi) for (const a of [0.8, 2.34, 3.94]) bolt([Math.cos(a) * 0.07 - 0.006, 1.134, cz + Math.sin(a) * 0.055], null, 0.0045);
    // rear hatch and marker
    if (mid) add(box(0.14, 0.066, 0.024, { r: 0.01, skip: '-z' }), GRAPH, { at: [0, vy + 0.004, cz + hz + 0.006], mode: MODE.grille, decal: (p) => [p.x * 1.25, p.y * 1.25] });
    if (mid) add(cyl(0.016, 0.03, { n: 12, r2: 0.011, open: 'bot' }), GUN, { at: [ANTENNA[0][0], ANTENNA[0][1], ANTENNA[0][2]] });
  }

  B.along(ANTENNA[0], ANTENNA[2], [1, 0, 0], (len) => {
    const l0 = len / 2 - 0.002;
    B.on('ant0');
    if (mid) add(lathe(hi ? [[0.01, 0.012, -1], [0.0115, 0.018, -1], [0.009, 0.022, -1], [0.0105, 0.026, -1], [0.008, 0.03, -1], [0.0095, 0.034, -1], [0.006, 0.042, -1]] : [[0.01, 0.01], [0.006, 0.04]], { n: 10 }), RUBBER);
    add(cyl(0.006, l0, { n: 8, b: 0, open: 'both' }), DARK, { at: [0, l0 / 2 + 0.004, 0] });
    B.on('ant1');
    if (mid) add(ball(0.0068, 8), GRAPH, { at: [0, l0 + 0.004, 0] });
    add(cyl(0.005, len - l0 - 0.01, { n: 8, b: 0, r2: 0.0045, open: 'both' }), STEEL, { at: [0, (l0 + len - 0.01) / 2, 0] });
    if (mid) add(cyl(0.0095, 0.012, { n: 10 }), DARK, { at: [0, len - 0.013, 0] });
    add(ball(0.0125, 12), AMBER, { at: [0, len + 0.002, 0], aux: LAMP.beacon, s: [1, 1.15, 1], decal: (p) => [p.x / 0.025, p.z / 0.025] });
  });

  // ================= paired parts =================
  for (const mirror of [false, true]) { B.mirror = mirror; paired(); }
  B.mirror = false;
  return B;

  function lug(p: readonly number[], dx: number, dy0 = 0, dz0 = 0) {
    if (!hi) return;
    const end: V = [p[0] + dx, p[1] + dy0, p[2] + dz0];
    B.along(end, p, [0, 0.3, 1], (len) => add(cyl(0.012, len, { n: 8, b: 0, open: 'both' }), GRAPH, { at: [0, len / 2, 0] }));
  }

  function paired() {
    const hip = BONE_POS.thighR, [sh, el, wa] = RAMS;
    B.on('hips');
    if (hi) add(cyl(0.06, 0.06, { n: 18, open: 'both' }), DARK, { at: [0.1, hip[1], hip[2]], rot: PX });
    lug(wa.pa, 0, -0.01, -0.04);
    // braided supply hose from the pelvis to the yoke
    cable([[0.07, 0.45, 0.1], [0.1, 0.47, 0.07], [0.143, 0.5, 0.1], [0.145, dy - 0.05, dz - 0.03]], 0.0085, 'spine');

    // yoke cheek
    B.on('spine');
    add(slab([[-0.055, 0.125, 0.02], [0.055, 0.125, 0.02], [0.066, -0.005, 0.06], [0.032, -0.125, 0.025], [-0.032, -0.125, 0.025], [-0.066, -0.005, 0.06]], 0.026, { b: 0.005, seg: 3, open: hi }), WHITE, { at: [0.139, dy, dz], rot: FX });
    if (mid) pivot([0.151, dy, dz], PX, 0.042, 0.022, GRAPH);
    bolts([0.173, dy, dz], 0.0255, 5, PX, 0.0035);
    cable([[0.162, dy + 0.025, dz + 0.02], [0.18, dy + 0.0, dz + 0.07], [0.178, dy + 0.05, dz + 0.09], [0.15, 0.7, dz + 0.05]], 0.008, 'chest');

    // chest flank
    B.on('chest');
    if (mid) add(lathe([[0.074, -0.03], [0.074, 0.014, 0.01], [0.062, 0.03, 0.006], [0, 0.032]], { n: 24 }), GRAPH, { at: [0.162, 0.785, 0.185], rot: PX });
    if (hi) B.in([0.134, 0.805, CZ - 0.142], [0, Math.PI + 0.35, 0], () => add(box(0.036, 0.064, 0.03, { r: 0.007, skip: '-z' }), DARK, { mode: MODE.grille, decal: (p) => [p.x * 4.4, p.y * 1.25] }));
    if (hi) {
      add(slab([[-0.04, 0.08, 0.01], [0.03, 0.08, 0.01], [0.02, -0.02, 0.018], [-0.02, -0.02, 0.018]], 0.02, { b: 0.004 }), GRAPH, { at: [sh.pa[0] - 0.02, sh.pa[1], sh.pa[2]], rot: FX });
      add(box(0.05, 0.04, 0.06, { r: 0.01, seg: 1 }), GRAPH, { at: [sh.pa[0] - 0.035, sh.pa[1] + 0.065, sh.pa[2] - 0.02] });
    }
    lug(wa.pb, 0, 0.04, -0.05);

    // ---------- pauldron ----------
    const S = BONE_POS.upperArmR;
    B.on('clavicleR');
    if (hi) add(cyl(0.052, 0.05, { n: 16, open: 'both' }), GUN, { at: [0.2, S[1] + 0.01, S[2]], rot: PX });
    B.on('upperArmR');
    add(ball(0.062, L(16, 12)), GUN, { at: [S[0] + 0.05, S[1] - 0.01, S[2]] });

    B.on('pauldronR');
    {
      const cx = 0.268, cz = 0.18, ox = 0.084, oz = 0.116;
      const q = (y: number, kx: number, kz: number, dx = 0): Sect => ({ y, x: ox * kx, z: oz * kz, r: 0.03 * kx + 0.004, rz: 0.036 * kz + 0.004, cx: cx + dx, cz });
      // the inner top rises toward the neck like a cast guard
      const tilt = (p: THREE.Vector3) => { p.y -= (p.x - cx) * Math.max(0, p.y - 0.77) * 1.4; };
      const sl = lo ? [q(0.74, 1, 1), q(0.865, 0.97, 0.95), q(0.905, 0.72, 0.68, -0.012)]
        : [q(0.738, 0.93, 0.94), q(0.746, 1, 1), q(0.86, 0.98, 0.94, -0.001), q(0.872, 0.955, 0.91, -0.003), q(0.9, 0.82, 0.75, -0.011), q(0.906, 0.76, 0.69, -0.013)];
      add(loft(sl, { c: 3, e: 1, capTop: true, warp: tilt, crease: 0.85 }), WHITE, { mode: MODE.chevron, decal: () => [0, 0] });
      const path = cornerPath(ox + 0.001, oz + 0.001, 0.036, 0.762, cz, cx);
      path.unshift([cx - 0.06, 0.762, cz - oz - 0.001]); path.splice(1, 0, [cx, 0.762, cz - oz - 0.001]);
      path.push([cx, 0.762, cz + oz + 0.001], [cx - 0.06, 0.762, cz + oz + 0.001]);
      // local section: x = up, y = T x up = inward for this winding
      const sect: P2[] = (lo ? [[1.1, -0.3], [0, 0.4], [-1.1, -0.3], [0, -1]] : hi ? [[1.1, 0.3], [-1.1, 0.3], [-1.35, -0.15], [-1.1, -0.7], [-0.65, -1], [-0.2, -1], [0, -0.8], [0.2, -1], [0.65, -1], [1.1, -0.7], [1.35, -0.15]] : [[1.3, 0.2], [-1.3, 0.2], [-0.8, -1], [0.8, -1]]) as P2[];
      add(tube(path, 0.017, { smooth: dense ? 26 : L(18, 8, 4), sec: ccw(sect), up: [0, 1, 0], caps: !lo }), RUBBER);
      for (const z of [-0.05, 0.05]) bolt([cx + ox + 0.017, 0.762, cz + z], PX, 0.005);
      if (mid) {
        if (hi) add(loft([q(0.722, 0.82, 0.8), q(0.742, 0.95, 0.95)], { c: 2, capTop: false }), GRAPH);
        add(box(0.05, 0.014, 0.11, { r: 0.005, skip: '-y' }), GREY, { at: [cx - 0.04, 0.911, cz], rot: [0, 0, -0.19] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) bolt([cx - 0.04 + sx * 0.017, 0.917 - sx * 0.0033, cz + sz * 0.046], [0, 0, -0.19], 0.0036);
        add(box(0.03, 0.04, 0.035, { r: 0.008, skip: '+y' }), GRAPH, { at: [sh.pb[0], sh.pb[1] + 0.006, sh.pb[2] - 0.012] });
      }
      lamp([cx + 0.02, 0.9, cz], null, sideCh(), 0.018);
    }
    for (const r of RAMS) ram(r);

    // ---------- upper arm ----------
    const E = BONE_POS.foreArmR, W = BONE_POS.handR;
    const dn = new THREE.Vector3(E[0] - S[0], E[1] - S[1], E[2] - S[2]).normalize(), fw = new THREE.Vector3(W[0] - E[0], W[1] - E[1], W[2] - E[2]).normalize();
    const hinge = new THREE.Vector3().crossVectors(dn, fw).normalize();
    const hq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), hinge);
    B.on('upperArmR');
    // bridge from the joint out to the centre of the pauldron
    if (hi) add(cyl(0.045, 0.06, { n: 14, open: 'both' }), GUN, { at: [S[0] + 0.045, S[1] - 0.01, S[2]], rot: PX });
    const S2: V = [S[0] + 0.05, S[1] - 0.01, S[2]];
    limb(S2, E, hinge.toArray() as V, (len) => {
      add(cast(0, len, [[0, 0.034, 0.036], [1, 0.03, 0.03]], 0.014, { rough: true }), GRAPH);
      if (mid) add(cast(len * 0.36, len * 0.78, [[0, 0.046, 0.047], [1, 0.042, 0.043]], 0.018, { lite: true }), WHITE);
    });
    lug(el.pa, -0.05);
    add(cyl(0.048, 0.092, { n: 22, b: 0.006 }), GUN, { at: E, q: hq });
    if (mid) B.in(E, hq, () => { pivot([0, -0.045, 0], [Math.PI, 0, 0], 0.03, 0.01, GRAPH); });

    // ---------- forearm ----------
    B.on('foreArmR');
    limb(E, W, hinge.toArray() as V, (len, up) => {
      add(cyl(0.032, len * 0.85, { n: 12, open: 'both' }), GUN, { at: [0, len * 0.52, 0] });
      add(cast(len * 0.17, len * 0.83, [[0, 0.05, 0.052, 0.006], [0.35, 0.053, 0.055, 0.008], [1, 0.041, 0.04, 0.003]], 0.02, { flip: up, ch: 0.012 }), WHITE,
        panel(1, 0.85, up, len * 0.5));
      if (mid) {
        add(cast(len * 0.66, len * 0.74, [[0, 0.0495, 0.049, 0.0055], [1, 0.048, 0.0475, 0.005]], 0.02, { flip: up, ch: 0.003, caps: false }), GREY);
        add(lathe([[0.04, len * 0.8], [0.038, len * 0.88, 0.005], [0.03, len * 0.9], [0, len * 0.9]], { n: 16 }), GRAPH);
      }
      for (const s of [-1, 1]) bolt([s * 0.02, len * 0.3, up * 0.061], [up > 0 ? H : -H, 0, 0], 0.0042);
      if (hi) add(tube([[0, len * 0.25, -up * 0.035], [0, len * 0.4, -up * 0.058], [0, len * 0.65, -up * 0.052], [0, len * 0.82, -up * 0.03]], 0.007, { n: 6, smooth: 8 }), CABLE, { aux: 70 });
    });
    // crank arm carried by the forearm
    if (hi) {
      const c = new THREE.Vector3(...E).addScaledVector(hinge, 0.062), to = new THREE.Vector3(...el.pb).addScaledVector(hinge, -0.014);
      B.along(c.toArray(), to.toArray(), hinge.toArray() as V, (len) => {
        add(cyl(0.03, 0.012, { n: 18 }), GRAPH, { rot: PX });
        add(box(0.012, len + 0.03, 0.03, { r: 0.005, step: 1 }), GRAPH, { at: [0, len / 2, 0] });
      });
    }

    // ---------- gripper ----------
    B.on('handR');
    if (mid) add(ball(0.031, 12), GUN, { at: W });
    const G = FIT.gripR, ax = new THREE.Vector3(...FIT.wheelAxis), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3().crossVectors(ax, X);
    const wq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, ax));
    B.along(W, new THREE.Vector3(0.048, 0, 0.01).applyQuaternion(wq).add(new THREE.Vector3(...G)).toArray(), [0, 1, 0], (len) => add(cyl(0.03, len + 0.01, { n: 12, r2: 0.034, open: 'both' }), GRAPH, { at: [0, len / 2, 0] }));
    B.in(G, wq, () => {
      // rim runs along Y, spoke toward -X, driver toward +Z
      if (lo) { add(box(0.09, 0.09, 0.07), GRAPH, { at: [0.015, 0, 0] }); return; }
      add(box(0.032, 0.1, 0.062, { r: 0.012, seg: 1 }), GRAPH, { at: [0.047, 0, 0.002] });
      if (hi) add(box(0.012, 0.07, 0.044, { r: 0.005, skip: '-x' }), WHITE, { at: [0.064, 0, 0.002] });
      const R0 = 0.019;
      // Each jaw is one cast C-profile wrapped round the rim.
      const jaw = (y: number, s: number, reach: number, wd: number) => {
        const o: number[][] = [], n = hi ? 4 : 2;
        for (let i = 0; i <= n; i++) { const a = 0.1 + ((reach - 0.1) * i) / n, rr = R0 + 0.024 - (i / n) * 0.008; o.push([Math.cos(a) * rr, Math.sin(a) * rr * s, i === n ? 0.005 : 0.008]); }
        for (let i = n; i >= 0; i--) { const a = 0.1 + ((reach - 0.1) * i) / n, rr = R0 + 0.004; o.push([Math.cos(a) * rr, Math.sin(a) * rr * s, i === n ? 0.005 : i === 0 ? 0.004 : 0.006]); }
        o.splice(0, 0, [0.045, 0.024 * s, 0.006]); o.push([0.045, 0.0, 0.003]);
        // slab x,y -> frame x,z
        add(slab(o, wd, { b: 0.004, seg: 1 }), GREY, { at: [0, y, 0], rot: [H, 0, 0] });
        if (hi) {
          add(cyl(0.008, wd + 0.01, { n: 8, b: 0.002 }), STEEL, { at: [0.034, y, 0.016 * s] });
          add(lathe([[R0, -wd * 0.35], [R0 + 0.008, -wd * 0.35], [R0 + 0.008, wd * 0.35], [R0, wd * 0.35]], { n: 14, closed: true, arc: s > 0 ? [0.6, reach - 0.15] : [-(reach - 0.15), -0.6] }), RUBBER, { at: [0, y, 0] });
        }
      };
      jaw(0.034, -1, 2.7, 0.026); jaw(-0.034, -1, 2.7, 0.026); jaw(0, 1, 2.9, 0.042);
    });

    // ---------- leg ----------
    const K = BONE_POS.shinR, F = BONE_POS.footR;
    B.on('thighR');
    if (mid) add(ball(0.068, 16), GUN, { at: [hip[0] + 0.018, hip[1], hip[2]] });
    limb([hip[0] + 0.016, hip[1] - 0.006, hip[2] - 0.02], [K[0], K[1] - 0.012, K[2]], [1, 0, 0], (len, up) => {
      if (mid) add(cast(0, len, [[0, 0.05, 0.045], [1, 0.04, 0.04]], 0.018, { rough: true }), GRAPH);
      add(cast(len * (lo ? 0 : 0.14), len * (lo ? 1 : 0.82), [[0, 0.066, 0.052, 0.012], [0.4, 0.066, 0.054, 0.014], [1, 0.055, 0.044, 0.01]], 0.024, { flip: up, ch: 0.014 }), WHITE,
        panel(0.75, 0.6, up, len * 0.45));
      if (mid) add(cast(len * 0.7, len * 0.76, [[0, 0.0615, 0.0505, 0.0112], [1, 0.0605, 0.0495, 0.0108]], 0.025, { flip: up, ch: 0.003, caps: false }), GREY);
    });
    add(cyl(0.05, 0.104, { n: 20, b: 0.006 }), GUN, { at: K, rot: PX });
    if (hi) pivot([K[0] + 0.05, K[1], K[2]], PX, 0.036, 0.012, GRAPH);

    B.on('shinR');
    if (mid) add(cast(-0.03, 0.035, [[0, 0.054, 0.05], [1, 0.04, 0.036]], 0.02, { ch: 0.012, lite: true }), GREY, { at: [K[0], K[1] + 0.022, K[2] - 0.016], rot: [-0.6, 0, 0] });
    limb(K, F, [1, 0, 0], (len, up) => {
      if (mid) add(cast(0, len, [[0, 0.036, 0.034], [1, 0.03, 0.03]], 0.014, { rough: true }), GRAPH);
      add(cast(len * (lo ? 0.05 : 0.36), len * (lo ? 1 : 0.84), [[0, 0.05, 0.038, -0.006], [0.45, 0.053, 0.046, 0.006], [1, 0.044, 0.038, 0.004]], 0.02, { flip: up, ch: 0.012, lite: true }), WHITE,
        panel(0.9, 0.75, up, len * 0.62));
      if (hi) for (const s of [-1, 1]) add(cyl(0.009, len * 0.6, { n: 8, open: 'both' }), STEEL, { at: [s * 0.036, len * 0.6, -up * 0.036] });
    });

    B.on('footR');
    if (mid) add(cyl(0.036, 0.092, { n: 14 }), GUN, { at: F, rot: PX });
    B.in(F, [0.75, 0, 0], () => {
      add(box(0.116, 0.064, 0.17, { r: 0.018, seg: 1, taperZ: [0.95, 0.7], skip: hi ? '-y' : '' }), GREY, { at: [0, -0.036, -0.06] });
      if (mid) {
        add(box(0.122, 0.022, 0.182, { r: 0.007, step: 1 }), RUBBER, { at: [0, -0.07, -0.06] });
        add(box(0.104, 0.03, 0.062, { r: 0.012, skip: '-y' }), WHITE, { at: [0, -0.014, -0.108], rot: [-0.1, 0, 0] });
      }
    });
  }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ccw = (p: P2[]): P2[] => (p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) < 0 ? [...p].reverse() : p);


/** Bump SOURCE_REV after editing geometry so that a stale bake falls back to live generation. */
export const SIG = (() => { let h = 2166136261; const s = BONES.join() + JSON.stringify(RAMS) + SOURCE_REV; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; })();
