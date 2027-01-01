// Hand-fitted refinements over cecil-bake's streetscape on Cecil and McCallum Streets: one-off tree
// crowns, fuller planting, a refitted bridge, detailed bins and the frontage around bus stop 03151.
// Everything is generated into cecil-bake's pack and drawn with its materials.
import type * as THREE from 'three';
import type { Track } from '../../../../sim/track';
import type { CrowdSpot } from '../../../crowds/api';
import { BED, FRASERS_ALONG, PROPS, RUNS, TREES, frasers, type Run } from '../cecil-bake/layout';
import type { Frame, Pack, Placement } from '../cecil-bake/pack';
import { cover, kerb, nose, shrub, tapered, type Cover } from './beds';
import { refitBridge } from './bridge';
import type { FitVariant } from './flag';
import { MCC0, MCC1, MCC_TREES, mccallum } from './mccallum';
import { Mats, Rng, clamp, type V } from './mesh';
import { bin, bollard, busLane, cabinet, noCrossing } from './props';
import { CLAD, DUSK, SLABS, SURF } from './shade';
import { cell, drawSigns } from './signs';
import { WAITING, stop } from './stop';
import { growTree, type Form, type TreeSpec } from './trees';

type XZ = [number, number];
type Placed = Placement & { s: number };

/** What cecil-bake's builder lends the fitted layer. */
export interface Host {
  t: Track;
  placed: Placed[];
  spots: CrowdSpot[];
  fans: { s: number; side: number; e: number }[];
  trunks: XZ[];
  /** Height of the Frasers Tower model's ground. */
  frasersY: number;
  edge(s: number, side: number, out?: Frame): Frame;
  at(s: number, side: number, e: number, h?: number): V;
  rigid(s: number, side: number, e: number, y?: number): Frame;
  blocked(x: number, z: number, r: number): boolean;
  solid(x: number, y: number, z: number, r?: number, h?: number): boolean;
  clearOf(x: number, z: number): number;
  hides(s: number, side: number): boolean;
  hush(ring: XZ[]): void;
  clear(ring: XZ[], affects: 'all' | 'understory' | 'trees'): void;
  band(s0: number, s1: number, side: number, e0: number, e1: number): XZ[];
}

/** Soil mound of each baked bed. */
const MOUND: Record<string, number> = { mound: 0.42, mid: 0.3, narrow: 0.18 };
/** Where the tapered bed carries the Frasers mound on toward the bus stop. */
const TAIL: [number, number] = [1672, 1674.2];
/** Where the planted verge along the park shortcut starts, in metres of that path. */
const CUT0 = 112;
/** Where the Bangkok Bank hedge starts. */
const BANK = 1716.5;

const GNEMON: Form[] = ['cone', 'spire', 'full', 'cone', 'spire'];
const KERUNTUM: Form[] = ['vase', 'oval', 'lopsided', 'forked', 'sparse', 'broad', 'oval', 'vase'];
const YOUNG: Form[] = ['sparse', 'vase', 'lopsided', 'forked'];

export function createFit(pack: Pack, variant: FitVariant) {
  const full = variant === 'full', M = new Mats(pack);
  // Foliage tints.
  M.def('cfdeep', 'foliage', 0xd2e0c8, 0.8, 0, 8);
  M.def('cfwarm', 'foliage', 0xfff0c0, 0.8, 0, 8);
  M.def('cffresh', 'foliage', 0xe4ffd0, 0.8, 0, 8);
  M.def('cfolive', 'foliage', 0xe8dcb8, 0.8, 0, 8);
  M.def('cfgrass', 'foliage', 0xf4ffc8, 0.8, 0, 8);
  M.def('cfgold', 'foliage', 0xfff2b0, 0.8, 0, 8);
  M.def('bark2', 'bark', 0x7a6450, 0.9, 0, 0);
  // Bridge.
  M.def('cfclad', 'painted-metal', 0xd6d8da, 0.4, 0, CLAD);
  M.def('cfpost', 'painted-metal', 0x8e9397, 0.45, 0.1, 0);
  M.def('cfceil', 'paint', 0x7e7c78, 0.6, 0, 0);
  M.def('cfrib', 'painted-metal', 0x6c6a66, 0.55, 0, 0);
  M.def('cfsoffit', 'painted-metal', 0x6e7072, 0.6, 0, 1);
  M.def('cfgirder', 'painted-metal', 0x55585b, 0.7, 0, 0);
  // Furniture.
  M.def('cfbin', 'painted-metal', 0x2b5c42, 0.45, 0, 1);
  M.def('cfpost2', 'painted-metal', 0x8a8e92, 0.45, 0.1, 1);
  M.def('cflouvre', 'louvre', 0x55585a, 0.6, 0, 1);
  M.def('cfalu', 'aluminium', 0xc2c4c6, 0.4, 0.1, 0);
  M.def('cfsoffit2', 'paint', 0xc8c4bc, 0.6, 0, 0);
  M.def('cftotem', 'painted-metal', 0x44545e, 0.45, 0.1, 0);
  M.def('cfkerbw', 'kerb', 0x9c9a94, 0.8, 0, 1);
  M.def('cfkerbk', 'kerb', 0x3a3a3c, 0.8, 0, 1);
  M.def('cfwall', 'concrete', 0x9a9c9c, 0.85, 0, 1);
  M.def('cfslab', 'granite-grain', 0x77777a, 0.65, 0, SLABS);

  // Turned so one mouth faces drivers.
  M.put('cfbin', (m) => { m.at(0, 0, 0, 0.6, -0.8); bin(m, 0.85); });
  M.put('cfbollard', (m) => bollard(m));
  M.put('cfnoped', noCrossing);
  M.put('cflane', busLane);
  M.put('cfcab', (m) => cabinet(m));
  M.put('cfstop', stop);
  const b0 = pack.models.get('bridge'), b1 = pack.models.get('bridge_far');
  if (b0 && b1) M.put('cfbridge', (m) => refitBridge(m, m.far ? b1 : b0, cell('height')));

  // ---- layout changes
  const runs: Run[] = RUNS.map((r) => {
    if (r.side > 0 && r.s0 === 1719) return { ...r, s0: BANK };
    return r;
  });
  const props: typeof PROPS = [
    ...PROPS.filter(([model, s, side]) => !(side > 0 && s > 1670 && s < 1690 && (model === 'bin' || model === 'bollard')))
      .map(([model, s, side, e]): (typeof PROPS)[number] => [model === 'bin' ? 'cfbin' : model === 'bollard' ? 'cfbollard' : model, s, side, e]),
    ['cfbollard', 1676.2, 1, 0.7], ['cfbollard', 1678.8, 1, 0.7], ['cfbollard', 1681.4, 1, 0.7], ['cfbollard', 1684, 1, 0.7],
    ['cfnoped', 1709.8, -1, 0.8],
  ];
  const trees: typeof TREES = [...TREES, ['royal-palm', 1722.5, 1, 1.5, 13], ['royal-palm', 1731, 1, 1.6, 14]];

  // ---- trees
  const count: Record<string, number> = {};
  const spec = (species: string, s: number, h: number, stakes: boolean): TreeSpec => {
    const R = new Rng(s * 3.1), key = species + (stakes ? 'y' : ''), i = (count[key] = (count[key] ?? -1) + 1);
    const vary = full ? 1 : 0.6;
    if (species === 'gnetum') {
      const form = GNEMON[i % GNEMON.length]!;
      const w = { full: 3.3, cone: 3.0, spire: 2.5 }[form as 'full'] ?? 3;
      const hh = [1.06, 0.9, 1.0, 1.1, 0.94][i % 5]!;
      return { form, h: h * (1 + (hh - 1) * vary), w: w * R.r(0.94, 1.06), clear: R.r(1.5, 2.1), tint: R.pick(['cardd', 'cfdeep', 'cffresh']), cells: [0, 1, 2, 3, 4, 3], fill: 1, lean: R.r(0.1, 0.5) * vary };
    }
    const list = stakes ? YOUNG : KERUNTUM, form = list[i % list.length]!;
    const k = (h / 6.5) ** 0.7;
    const w = { vase: 3.0, oval: 2.6, lopsided: 2.8, forked: 2.9, sparse: 2.4, broad: 3.4 }[form as 'vase'] ?? 3;
    const hh = { vase: 1.05, oval: 1.12, lopsided: 0.95, forked: 1.0, sparse: 0.88, broad: 1.0 }[form as 'vase'] ?? 1;
    return {
      form, h: h * (1 + (hh - 1 + R.r(-0.08, 0.08)) * vary), w: (2.8 + (w - 2.8) * vary) * k * (stakes ? 0.9 : 1),
      clear: R.r(1.6, 2.3) * (form === 'sparse' ? 1.1 : 1), tint: R.pick(['card', 'cfwarm', 'cffresh', 'cfolive', 'cfdeep']),
      cells: form === 'broad' || form === 'forked' ? [5, 3, 1, 5, 4] : form === 'sparse' ? [0, 1, 2, 3] : [1, 2, 3, 4, 4],
      fill: form === 'sparse' ? 0.8 : 1.1, lean: R.r(0.15, 0.6) * vary,
    };
  };
  const tree = (species: string, s: number, p: V, h: number, stakes = false): Placed => {
    const name = `cftree${Math.round(s * 10)}${species[0]}`, T = spec(species, s, h, stakes), a = new Rng(s).r(0, 6.283);
    M.put(name, (m) => growTree(m, T, s * 7.3));
    return { model: name, s, frame: { x: p[0], y: p[1], z: p[2], ax: Math.cos(a), az: Math.sin(a), ox: -Math.sin(a), oz: Math.cos(a) } };
  };

  // ---- planting over the baked beds
  const kinds = new Map<string, number>();
  const coverFor = (model: string): string | null => {
    const [bed, kind, low] = model.split('-');
    if (!bed || !kind || !BED[bed]) return null;
    const c: Cover = kind === 'strap' ? 'strap' : kind === 'hedge' ? 'hedge' : 'mixed';
    const i = (kinds.get(model) ?? 0) + 1; kinds.set(model, i);
    const v = i % 4, name = `cf-${model}-${v}`;
    if (!pack.models.has(name)) M.put(name, (m) => cover(m, c, 0, 6, () => BED[bed]![0], MOUND[bed]!, v * 17 + bed.length, (low ? 0.6 : 1) * (full ? 1.1 : 0.95)), 6);
    return name;
  };

  const fence: Frame[] = [], reach = [Infinity, Infinity, -Infinity, -Infinity];
  function dress(H: Host) {
    const add = (p: Placed) => H.placed.push(p);
    const tmp = H.edge(1600, 1);
    const along = (model: string, s0: number, s1: number, side: number, out = 0, len = 6, sz = 1) =>
      add({ model, s: s0, frame: H.edge(s0, side), bend: (u) => { const f = H.edge(s0 + u, side, tmp); f.x += f.ox * out; f.z += f.oz * out; return f; }, sx: (s1 - s0) / len, sz, u0: s0 - 1500 });

    // Fuller cover in place of the baked cover, and planted ends.
    for (const p of H.placed) {
      if (p.bend) {
        const c = coverFor(p.model);
        if (c) p.model = c;
        else if (p.model === 'walk') p.model = 'cfwalk';
      }
    }
    for (const p of [...H.placed]) {
      const bed = p.model.endsWith('cap') ? p.model.slice(0, -3) : '';
      if (!BED[bed]) continue;
      const r = runs.find((q) => (q.s0 === p.s || q.s1 === p.s) && (q.bed === bed || q.busy === bed));
      const c: Cover = r?.plants === 'strap' ? 'strap' : r?.plants === 'hedge' ? 'hedge' : 'mixed';
      if (r?.side === 1 && (p.s === TAIL[0] || (full && p.s === 1630))) { p.model = 'none'; continue; }
      const name = `cfnose-${bed}-${c}`;
      if (!pack.models.has(name)) M.put(name, (m) => nose(m, c, BED[bed]![0], MOUND[bed]!, bed.length * 5, r?.low ? 0.7 : 1));
      add({ ...p, model: name });
    }

    // The mound runs on toward the stop and ends in rounded shrubs (kartaview-1880853929-f290).
    {
      const L = TAIL[1] - TAIL[0], w = (x: number) => 2.4 - 1.5 * clamp(x / (L * 0.7));
      M.put('cftail', (m) => {
        tapered(m, L, w, 0.2);
        cover(m, 'strap', 0, 1.0, w, 0.26, 91, 0.85);
        cover(m, 'balls', 0.7, L + 0.3, w, 0.2, 92, 0.95);
      }, L);
      along('cftail', TAIL[0], TAIL[1], 1, 0, L);
      H.hush(H.band(TAIL[0], TAIL[1] + 0.5, 1, 0, 2.6));
      H.hush(H.band(1676.4, 1678, 1, 1.7, 3.1));
    }

    // Bus stop 03151.
    {
      const [x, z] = frasers(0, 0), [ax, az] = FRASERS_ALONG;
      const f: Frame = { x, y: H.frasersY, z, ax, az, ox: -az, oz: ax };
      const old = H.placed.find((p) => p.model === 'stopfit');
      if (old) old.model = 'none';
      add({ model: 'cfstop', s: 1690, frame: f });
      WAITING.forEach(([u, d, pose], i) => H.spots.push({ pos: { x: x + ax * u - az * d, y: f.y + 0.26, z: z + az * u + ax * d }, heading: Math.atan2(az, -ax) + ((i % 3) - 1) * 0.5, pose }));
    }

    const free = (p: V, r = 0.8) => !H.blocked(p[0], p[2], r) && !H.solid(p[0], p[1], p[2], r * 0.8, 5) && H.clearOf(p[0], p[2]) > 0.8 && !H.trunks.some(([a, b]) => Math.hypot(a - p[0], b - p[2]) < 3.2);
    const plant = (species: string, s: number, side: number, e: number, h: number, y: number, stakes = false) => {
      for (const ds of [0, 1, -1, 2, -2]) {
        const p = H.at(s + ds, side, e, y);
        if (H.hides(s + ds, side) || !free(p)) continue;
        if (H.fans.some((q) => q.side === side && s + ds > q.s - 5 && s + ds < q.s + 1.5 && Math.abs(q.e - e) < 2.2)) continue;
        H.trunks.push([p[0], p[2]]);
        add(tree(species, s + ds, p, h, stakes));
        if (stakes) add({ model: 'stakes', frame: H.rigid(s + ds, side, e, p[1]), s });
        return true;
      }
      return false;
    };
    // Gnetum is recorded up to s 1681; carry the row on along the tower.
    plant('gnetum', 1666, 1, 1.5, 8.2, 0.45);
    // One more young keruntum on the GB Building lawn.
    plant('keruntum', 1700, -1, 3.4, 6, 0.07, true);

    // Blue bus lane board (LTA 3001, s 1642), in the gap of the tree row.
    add({ model: 'cflane', s: 1638.5, frame: H.rigid(1638.5, 1, 1.1, H.at(1638.5, 1, 1.1, 0.4)[1]) });

    // A second layer of shrubs behind the path before the Frasers pavilion (kartaview-1887750617-f2).
    M.put('cfback', (m) => {
      const R = new Rng(7);
      tapered(m, 12, () => 1.6, 0.15);
      cover(m, 'mixed', 0, 12, () => 1.6, 0.15, 33, 1.5);
      for (let x = 1; x < 12; x += R.r(2, 3.2)) shrub(m, R, [x, 0.3, 1.3], R.r(0.6, 0.9), R.r(0.9, 1.3), [10, 12, 15, 11]);
    }, 12);
    along('cfback', 1648.5, 1655, 1, 5.5, 12);

    // Cabinet beside the taxi stand (kartaview-1880854121).
    {
      const f = H.edge(1716, -1), q = H.at(1716, -1, 4.3, 0.2);
      add({ model: 'cfcab', s: 1716, frame: { x: q[0], y: q[1], z: q[2], ax: f.ax, az: f.az, ox: -f.az, oz: f.ax } });
    }

    // Planted strip and railed terrace before Oxley Tower, behind the event barrier on McCallum Street.
    {
      const edge = (s: number, out: Frame): Frame => {
        const f = H.t.frameAt(0, s), d = -f.R;
        out.x = f.x + f.fz * d; out.z = f.z - f.fx * d; out.y = H.t.pointAt(0, s, d).y;
        out.ax = f.fx; out.az = f.fz; out.ox = -f.fz; out.oz = f.fx;
        return out;
      };
      const f0 = edge(MCC0, H.edge(1600, -1)), tmp3 = { ...f0 };
      M.put('cfmcc', mccallum, MCC1 - MCC0);
      add({ model: 'cfmcc', s: MCC0, frame: f0, bend: (u) => edge(MCC0 + u, tmp3), u0: 0 });
      MCC_TREES.forEach(([u, e, T], i) => {
        const f = edge(MCC0 + u, tmp3), a = 1.3 + i * 2.4, name = `cfmcctree${i}`;
        M.put(name, (m) => growTree(m, T, 77 + i * 13));
        add({ model: name, s: MCC0 + u, frame: { x: f.x + f.ox * e, y: f.y + 0.25, z: f.z + f.oz * e, ax: Math.cos(a), az: Math.sin(a), ox: -Math.sin(a), oz: Math.cos(a) }, tone: 1.25 });
      });
    }

    // Where the shortcut rejoins Cecil Street (`full` only) its timber fence gives way to the planted verge of
    // mapillary-547213024342470-fwd, which runs on into the Frasers mound.
    const cp = H.t.data.paths.findIndex((p) => p.id === 'park-cut');
    if (full && cp > 0) {
      const end = H.t.data.paths[cp]!.length - 0.01, join = 1630;
      const edge = (u: number, out: Frame): Frame => {
        if (u > end) return H.edge(Math.min(join + 2, 1621 + (u - end)), 1, out);
        const f = H.t.frameAt(cp, u), d = f.L, x = f.x + f.fz * d, z = f.z - f.fx * d;
        out.x = x; out.z = z; out.y = H.t.pointAt(cp, u, d).y; out.ax = f.fx; out.az = f.fz; out.ox = f.fz; out.oz = -f.fx;
        return out;
      };
      const tmp2 = H.edge(1600, 1), last = end + (join - 1621);
      for (let v = 0; v < 3; v++) M.put(`cfcut${v}`, (m) => { kerb(m, 6); tapered(m, 6, () => 2.2, 0.34); cover(m, 'strap', 0, 6, () => 2.2, 0.4, 51 + v * 9, 1.15); }, 6);
      const n = Math.round((last - CUT0) / 6), L = (last - CUT0) / n;
      for (let i = 0; i < n; i++) {
        const u = CUT0 + i * L;
        add({ model: `cfcut${i % 3}`, s: 1610, frame: edge(u, H.edge(1600, 1)), bend: (k) => edge(u + k, tmp2), sx: L / 6, u0: u });
      }
      const ring: XZ[] = [], back: XZ[] = [];
      for (let u = CUT0 - 1; u <= last; u += 1) {
        const f = edge(u, tmp2);
        if (u <= end) {
          fence.push({ ...f });
          reach[0] = Math.min(reach[0]!, f.x - 2); reach[1] = Math.min(reach[1]!, f.z - 2); reach[2] = Math.max(reach[2]!, f.x + 2); reach[3] = Math.max(reach[3]!, f.z + 2);
        }
        if ((u - CUT0) % 3 === 0) { ring.push([f.x, f.z]); back.unshift([f.x + f.ox * 3, f.z + f.oz * 3]); }
      }
      H.hush([...ring, ...back]); H.clear([...ring, ...back], 'understory');
      for (const u of [118, 128]) {
        for (const du of [0, 1.5, -1.5, 3]) {
          const f = edge(u + du, tmp2), p: V = [f.x + f.ox * 1.6, f.y + 0.4, f.z + f.oz * 1.6];
          if (H.blocked(p[0], p[2], 0.8) || H.solid(p[0], p[1], p[2], 0.6, 5) || H.clearOf(p[0], p[2]) < 0.7) continue;
          H.trunks.push([p[0], p[2]]);
          add({ ...tree('gnetum', 1500 + u, p, 8.2), s: 1610 });
          break;
        }
      }
    }
  }

  /** Whether a point of the kit belongs to the fence that the planted verge replaces. */
  const cut = (x: number, y: number, z: number) => {
    if (x < reach[0]! || z < reach[1]! || x > reach[2]! || z > reach[3]!) return false;
    let best: Frame | null = null, bd = 9;
    for (const f of fence) { const d = (f.x - x) ** 2 + (f.z - z) ** 2; if (d < bd) { bd = d; best = f; } }
    if (!best) return false;
    const dx = x - best.x, dz = z - best.z, e = dx * best.ox + dz * best.oz, h = y - best.y;
    return e > -0.3 && e < 1.0 && h > -0.05 && h < 1.45;
  };

  M.put('cfwalk', (m) => {
    m.occ(1).use('cfslab').grid([0, 0.22, 0.28], [6, 0.22, 0.28], [6, 0.2, 3.28], [0, 0.2, 3.28], [0, 1, 0], m.far ? 1 : 4);
    m.occ(0.64).use('kerb').poly([[0, -0.3, 3.28], [6, -0.3, 3.28], [6, 0.2, 3.28], [0, 0.2, 3.28]], [0, 0, 1]);
  }, 6);

  return {
    variant, runs, props, trees, tree, dress, fence, cut,
    bridge: b0 && b1 ? 'cfbridge' : 'bridge',
    signs: (t: THREE.CanvasTexture) => { drawSigns(t); return t; },
    shade: { id: variant, surf: SURF, dusk: DUSK.replace('cfK', full ? '0.5' : '0.35') },
    leafGain: full ? 1.3 : 1.2,
  };
}
export type Fit = ReturnType<typeof createFit>;
