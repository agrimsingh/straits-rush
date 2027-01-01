// Night fittings traced into the lightmap of the hotel body.
import { defineBake, type BakeLight, type Vec3 } from '../../_kit/kit';
import { H, eastF, inFrame } from '../plan';
import { basePiers, doors } from './facade';
import { BAY, ELEVS, ENT, FIT, PORTAL, TER, TUR, TURRET_ELEVS, Zone, hash, type Elev } from './layout';

const WARM = 0xffc080;
const up = { type: 'uplight' as const, color: WARM, soften: 0.55, wrap: 0.3, radius: 0.12, feather: 0.7 };

function fittings(e: Elev, out: BakeLight[]) {
  const P = (x: number, y: number, z: number): Vec3 => { const p = e.F.at(x, z); return [p[0], y, p[1]]; };
  const D = (x: number, y: number, z: number): Vec3 => [e.F.d[0] * x + e.F.n[0] * z, y, e.F.d[1] * x + e.F.n[1] * z];
  const fits = Array.from({ length: e.n }, (_, i) => e.s0 + i * e.step);
  const v = (i: number) => 0.75 + 0.5 * hash(e.i * 17 + i);
  const d = e.depth;

  if (e.zone === Zone.Turret) {
    fits.forEach((x, i) => out.push({ ...up, pos: P(x, H.deck + 0.4, TUR.s + 0.9), target: P(x, 29, TUR.s), cone: 24, intensity: 2.6 * v(i), reach: 3, range: 10 }));
    out.push({ type: 'strip', points: [P(-2.6, TUR.plinth + 0.1, TUR.k + 0.5), P(2.6, TUR.plinth + 0.1, TUR.k + 0.5)], dir: D(0, 1, -0.6), color: WARM, intensity: 1.8, reach: 1.0, range: 4, wrap: 0.3 });
    out.push({ type: 'strip', points: [P(-2.4, H.cap - 0.9, TUR.k + 0.9), P(2.4, H.cap - 0.9, TUR.k + 0.9)], dir: D(0, 1, 0), color: WARM, intensity: 1.6, reach: 1, range: 4 });
    return;
  }
  for (const o of doors(e)) if (o.kind !== 'dim' && o.h[2] < 0.7) {
    const x = (o.h[0] + o.h[1]) / 2;
    out.push({ type: 'spot', pos: P(x, o.h[3] - 0.15, -0.2), color: WARM, cone: 60, intensity: 1.6, reach: 1.5, range: 6, wrap: 0.3 });
    out.push({ type: 'area', pos: P(x, 2.4, 0.3), u: D(1.1, 0, 0), v: [0, 1.5, 0], dir: D(0, 0, 1), color: 0xffc48c, intensity: 1.0, reach: 1.8, range: 7, share: e.hero && o.group === 99 });
  }
  if (e.zone === Zone.Entry) for (const k of [-1, 1]) out.push({ type: 'point', pos: P(e.L / 2 + k * PORTAL.globe, 3.6, 0.75), color: 0xffd0a0, intensity: 1.3, reach: 1.2, range: 5, radius: 0.2, wrap: 0.3 });
  else basePiers(e).forEach(([x], i) => {
    // Grazing beam from the lens of the fitting on the plinth.
    out.push({ ...up, pos: P(x, FIT.y + 0.08, FIT.z + 0.14), target: P(x, 6, 0.1), cone: 18, intensity: 1.2 * v(i + 70), reach: 2.8, range: 8, soften: 0.6, wrap: 0.2, radius: 0.05 });
  });
  if (e.zone === Zone.Plain) return;

  if (e.zone <= Zone.Entry) {
    e.cols.forEach((x, i) => {
      for (const k of [-1, 1]) out.push({ ...up, pos: P(x + k * (e.r + 0.3), H.base + 0.5, e.cz + 0.7), target: P(x + k * 0.35, H.colTop - 1, e.cz + 0.55), cone: 11, intensity: 16 * v(i), reach: 2.6, range: 14, soften: 0.4, wrap: 0.2 });
    });
    fits.forEach((x, i) => {
      out.push({ ...up, pos: P(x, H.base + 0.3, -d + 0.8), target: P(x, 16, -d), cone: 13, intensity: 1.3 * v(i), reach: 2.6, range: 12 });
      out.push({ type: 'point', pos: P(x, BAY.lamp, -d + 0.6), color: WARM, intensity: 1.6, reach: 0.9, range: 4, radius: 0.18 });
    });
    e.mids.forEach((x, i) => {
      out.push({ type: 'point', pos: P(x, BAY.pendant, -d + 1.45), color: WARM, intensity: 0.9 * v(i + 40), reach: 1.3, range: 6, radius: 0.3, soften: 0.3 });
      out.push({ ...up, pos: P(x, H.colTop - 2.2, -d + 1.2), cone: 50, intensity: 1.0 * v(i + 40), reach: 2, range: 5 });
      if (e.zone === Zone.Colon) out.push({ type: 'strip', points: [P(x - 1.5, H.base + 0.15, -0.35), P(x + 1.5, H.base + 0.15, -0.35)], dir: D(0, 1, -1), color: WARM, intensity: 1.6, reach: 0.6, range: 2.5, wrap: 0.3 });
      out.push({ type: 'strip', points: [P(x - e.step * 0.45, ENT.soffit - 0.5, 0.75), P(x + e.step * 0.45, ENT.soffit - 0.5, 0.75)], dir: D(0, 1, -0.5), color: WARM, intensity: 1.5 * v(i), reach: 0.7, range: 3, wrap: 0.3 });
    });
    if (e.zone === Zone.Entry) for (const x of [1.5, e.L - 1.5]) out.push({ ...up, pos: P(x, H.base + 0.3, 0.9), target: P(x, 17, 0), cone: 22, intensity: 2.6, reach: 4, range: 13 });
  } else {
    fits.forEach((x, i) => out.push({ ...up, pos: P(x, H.base + 0.3, 1.0), target: P(x, 17, 0.1), cone: 15, intensity: 2.4 * v(i), reach: 3.6, range: 13 }));
    if (e.f!.tag === undefined && e.i !== 28) out.push({ ...up, pos: P(fits[0], 0.6, 1.0), target: P(fits[0], 6, 0.1), cone: 25, intensity: 1.4, reach: 3, range: 8 });
    out.push({ type: 'strip', points: [P(1, ENT.soffit - 0.5, 0.75), P(e.L - 1, ENT.soffit - 0.5, 0.75)], dir: D(0, 1, -0.5), color: WARM, intensity: 1.0, reach: 0.7, range: 3, wrap: 0.3 });
  }
  fits.forEach((x, i) => out.push({ type: 'point', pos: P(x, H.cornice + 0.35, 0.7), color: WARM, intensity: 1.0 * v(i), reach: 0.8, range: 3, shadows: false }));

  if (e.zone === Zone.Colon) {
    fits.forEach((x, i) => out.push({ ...up, pos: P(x, H.deck + 0.4, TER.wall + 0.9), target: P(x, TER.soffit, TER.wall + 0.2), cone: 26, intensity: 1.0 * v(i), reach: 2.5, range: 8 }));
    e.mids.forEach((x, i) => {
      out.push({ ...up, pos: P(x, TER.soffit - 1.8, TER.wall + 1.2), cone: 60, intensity: 1.2 * v(i + 9), reach: 1.8, range: 5 });
      out.push({ type: 'strip', points: [P(x - e.step * 0.4, H.deck + 0.1, 0.15), P(x + e.step * 0.4, H.deck + 0.1, 0.15)], dir: D(0, 1, -1), color: WARM, intensity: 2.5, reach: 0.8, range: 2.5, wrap: 0.3 });
    });
  } else if (e.zone === Zone.Wing) {
    out.push({ type: 'strip', points: [P(e.L / 2 - 2.4, 25.2, -0.7), P(e.L / 2 + 2.4, 25.2, -0.7)], dir: D(0, 1, -0.8), color: WARM, intensity: 1.4, reach: 1, range: 4, wrap: 0.3 });
  } else if (e.zone === Zone.Portico) {
    fits.forEach((x) => out.push({ ...up, pos: P(x, H.deck + 0.4, -d - 0.2), target: P(x, 28, -d - 1.6), cone: 35, intensity: 1.8, reach: 3, range: 9 }));
  }
}

let cache: BakeLight[] | undefined;
const lights = () => (cache ??= (() => { const o: BakeLight[] = []; for (const e of [...ELEVS, ...TURRET_ELEVS]) fittings(e, o); return o; })());

export default defineBake({
  folder: 'fullerton/body/r3',
  lights, size: [3072, 1024, 0], aoRadius: 4, aoFloor: 0.15, rays: 32, bounce: 0.6, spill: 0.35, maxLight: 10,
  regions: [
    { test: (x, y, z) => { const [s, o] = inFrame(eastF, [x, z]); return Math.abs(s) < 46 && o > -11 && y > -0.5; }, density: 1.6 },
    { test: (_x, y) => y > -0.5, density: 1 },
  ],
});
