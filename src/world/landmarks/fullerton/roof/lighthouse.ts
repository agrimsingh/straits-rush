// The Lighthouse: a glazed hall with a faceted bay and balcony, under a terrace with two peaked tents and a hipped pavilion.
import { surface, type Surface, type Vec3 } from '../../_kit/kit';
import type { V } from '../plan';
import { Bv, Bx, F, Hz, K, eachEdge, glass, hip, mould, offsetKeep, on, walls, type G } from './geo';
import { HOUSE, HS, Y, hash } from './layout';
import { R } from './mat';
import { bed, bistro, lounge } from './props';

const { w, d, bay, bayW, floor, head, deck, eave, peak } = HS;
export const HALL: V[] = [[-w, d], [-bayW, d], [-bayW + 1.1, d + bay], [bayW - 1.1, d + bay], [bayW, d], [w, d], [w, -d], [-w, -d]];
export const TERRACE: V[] = offsetKeep(HALL, 0.45);
const BALC: V[] = [[-bayW - 1.0, d], [-bayW + 0.7, d + bay + 1.0], [bayW - 0.7, d + bay + 1.0], [bayW + 1.0, d]];
export const TENTS: [number, number][] = [[-4.9, 0.6], [4.9, 0.6]];
const TW = 1.9;

const clear = surface({ color: 0x2a3640, roughness: 0.05, metalness: 0.7, opacity: 0.55, variation: 0 });

function tent(b: G, x: number, z: number, half: number) {
  const n = b.pick(6, 3, 2), h = peak - eave;
  // Four concave panels meeting at the peak.
  const g = (u: number, v: number): Vec3 => {
    const a = 2 * u - 1, t = Math.pow(v, 1.2), m = 1 - t * 0.985, sag = (1 - a * a) * m;
    return [a * half * m, eave + h * Math.pow(t, 1.9) - 0.12 * sag * Math.sin(t * Math.PI), half * m * (1 - 0.06 * sag)];
  };
  for (let i = 0; i < 4; i++) b.at(x, 0, z, (i * Math.PI) / 2, () => {
    b.shade({ glow: 0.3 }, () => b.grid(R.canvas, n, n, g));
    b.shade({ glow: 2.0 }, () => b.grid(R.canvas, n, n, g, { flip: true }));
    Bx(b, R.canvas, -half, half, eave - 0.22, eave + 0.08, half - 0.12, half - 0.06, 'k');
    b.cylinder(R.post, half - 0.1, deck, half - 0.1, b.near ? 0.06 : 0.1, eave - deck, 6, { top: false });
    if (b.near) { drape(b, half - 0.15, -1, half - 0.16); drape(b, -half + 0.15, 1, half - 0.16); }
  });
  if (b.near) { b.cylinder(R.steel, x, peak - 0.1, z, 0.04, 0.5, 4); b.ellipsoid(R.lamp, [x, eave + 0.3, z], 0.16, 6, 4); }
}
/** Curtain gathered and tied back toward a post. dir points into the opening. */
function drape(b: G, x: number, dir: number, z: number, top = eave - 0.2, bot = deck + 0.05) {
  const f = (u: number, v: number): Vec3 => {
    const tie = Math.abs(v - 0.38), wd = 0.12 + (v > 0.38 ? 0.75 * Math.pow(tie / 0.62, 1.3) : 0.25 * (tie / 0.38));
    return [x + dir * u * wd, bot + (top - bot) * v, z + 0.05 * Math.sin(u * 12.6)];
  };
  b.shade({ glow: 0.8 }, () => { b.grid(R.drape, 4, 4, f, { flip: dir < 0 }); b.grid(R.drape, 4, 4, f, { flip: dir > 0 }); });
}

function rail(b: G, ring: V[], y: number, closed: boolean, lit: boolean) {
  const n = closed ? ring.length : ring.length - 1;
  for (let i = 0; i < n; i++) {
    const a = ring[i], c = ring[(i + 1) % ring.length];
    eachEdge([a, c], (f, L, j) => j === 0 && on(b, f, () => {
      const top: Surface = lit ? R.led : R.steel;
      Bx(b, top, 0, L, y + 1.0, y + 1.07, -0.04, 0.04, 'tbk');
      if (b.lod === 2) return;
      if (lit) F(b, R.led, 0, L, y + 0.02, y + 0.08, 0.02);
      if (!b.near) { F(b, R.steel, 0, L, y + 0.5, y + 0.56, 0); return; }
      F(b, clear, 0, L, y + 0.1, y + 0.98, 0);
      const m = Math.max(1, Math.round(L / 1.4));
      for (let k = 0; k <= m; k++) { const x = (L * k) / m; Bx(b, R.steel, x - 0.025, x + 0.025, y, y + 1.0, -0.025, 0.025, 'k'); }
    }));
  }
}

function interior(b: G) {
  const I = offsetKeep(HALL, -0.2);
  b.cap(R.floorIn, I, floor);
  b.cap(R.ceilIn, I, head + 0.1, true);
  // Back bar and a dividing core.
  Bx(b, R.wallIn, -3, 3, floor, head + 0.1, -d + 0.4, -d + 2.2, 'k');
  Bx(b, R.wood, -2.4, 2.4, floor, floor + 1.05, -d + 3.0, -d + 3.6, 'tk');
  Hz(b, R.cushion, -2.5, 2.5, -d + 2.95, -d + 3.7, floor + 1.06);
  for (const y of [1.4, 1.9, 2.4]) { Bx(b, R.wood, -2.2, 2.2, floor + y, floor + y + 0.05, -d + 2.2, -d + 2.5); F(b, R.lamp, -2.1, 2.1, floor + y + 0.3, floor + y + 0.34, -d + 2.22); }
  for (const [x, z] of [[-5, 2.4], [5, 2.4], [0, 3.6], [-5.2, -1.8], [5.2, -1.8]]) {
    lounge(b, x, floor, z, 3);
    b.cylinder(R.iron, x, head - 0.7, z, 0.01, 0.8, 3, { top: false });
    b.cylinder(R.lamp, x, head - 1.0, z, 0.25, 0.3, 8, { rTop: 0.15, bottom: true });
  }
  for (let x = -6; x <= 6; x += 2) for (const z of [-3, 0.5, 3.5]) Hz(b, R.lamp, x - 0.1, x + 0.1, z - 0.1, z + 0.1, head + 0.08, false);
}

function hallEdge(b: G, L: number, i: number) {
  const n = Math.max(1, Math.round(L / 1.55)), s = L / n, back = i >= 6;
  if (!b.near) {
    glass(b, R.hallFar, 0, L, floor, head, -0.1, back ? 0.2 : 0.5, 300 + i);
    for (let k = 0; k < n; k++) { const x = k * s, t = k === 0 ? 0.18 : 0.09; Bx(b, R.white, x - t, x + t, floor, head + 0.1, -0.15, 0.04, ''); }
    Bx(b, R.white, 0, L, head - 0.6, head - 0.46, -0.15, 0, 'b');
    return;
  }
  F(b, clear, 0, L, floor, head, -0.12);
  for (let k = 0; k <= n; k++) {
    const x = k * s, t = k === 0 || k === n ? 0.16 : 0.06;
    Bv(b, R.white, x - t, x + t, floor, head + 0.1, -0.25, 0.02, 0.02, 'k');
  }
  Bx(b, R.white, 0, L, head - 0.55, head - 0.47, -0.2, -0.05, 'tbk');
  Bx(b, R.white, 0, L, floor, floor + 0.1, -0.2, -0.05, 'tk');
  // Blinds and sheers, varied per light.
  for (let k = 0; k < n; k++) {
    const r = hash(i * 13 + k * 3.1), x0 = k * s + 0.08, x1 = (k + 1) * s - 0.08;
    const drop = r < 0.85 ? 0.2 + r * 0.15 : 0.9;
    b.shade({ glow: 0.6 + r * 0.6 }, () => { F(b, R.blind, x0, x1, head - drop, head, -0.3); K(b, R.blind, x0, x1, head - drop, head, -0.31); });
    if (r > 0.92 && back) b.shade({ glow: 1.2 }, () => F(b, R.blind, x0, x0 + 0.45, floor, head, -0.36));
  }
}

export function lighthouse(b: G) {
  on(b, HOUSE, () => {
    // Plinth.
    walls(b, R.white, offsetKeep(HALL, 0.15), Y.roof, floor);
    b.cap(R.pave, offsetKeep(HALL, 0.15), floor - 0.01);
    if (b.near) interior(b);
    eachEdge(HALL, (f, L, i) => on(b, f, () => hallEdge(b, L, i)));
    // Fascia and terrace slab.
    mould(b, R.white, TERRACE, [[-0.6, head], [-0.6, head + 0.1], [-0.05, head + 0.1], [0, head + 0.15], [0, deck - 0.05], [-0.05, deck]]);
    b.cap(R.white, offsetKeep(TERRACE, -0.6), head, true);
    b.cap(R.decking, offsetKeep(TERRACE, -0.05), deck);
    rail(b, offsetKeep(TERRACE, -0.12), deck, true, true);
    // Balcony around the bay.
    const bz = BALC;
    for (let i = 0; i < 3; i++) eachEdge([bz[i], bz[i + 1]], (f, L, j) => j === 0 && on(b, f, () => F(b, R.white, 0, L, floor - 0.25, floor + 0.02, 0)));
    b.cap(R.decking, bz, floor + 0.02); b.cap(R.white, bz, floor - 0.25, true);
    rail(b, bz, floor, false, false);
    if (b.near) for (const k of [-2.6, 2.6]) { b.cylinder(R.planter, k, floor, d + 0.6, 0.25, 0.4, 8); b.ellipsoid(R.bloom, [k, floor + 0.65, d + 0.6], 0.38, 8, 5); }

    // Central pavilion with a long hipped roof.
    const pw = 2.95, z0 = -d + 0.3, z1 = d - 0.9;
    for (const x of [-pw + 0.15, pw - 0.15]) for (const z of [z0 + 0.15, (z0 + z1) / 2, z1 - 0.15]) Bx(b, R.post, x - 0.08, x + 0.08, deck, eave, z - 0.08, z + 0.08, 'k');
    b.shade({ glow: 0.3 }, () => {
      Bx(b, R.canvas, -pw, pw, eave - 0.25, eave + 0.1, z0, z1, 'k');
      hip(b, R.canvas, -pw, pw, z0, z1, eave + 0.1, 1.15, pw - 0.01);
    });
    b.shade({ glow: 2.2 }, () => Hz(b, R.canvas, -pw, pw, z0, z1, eave + 0.05, false));
    if (b.near) {
      drape(b, -pw + 0.2, 1, z1 - 0.15); drape(b, pw - 0.2, -1, z1 - 0.15);
      for (const x of [-1.4, 1.4]) for (const z of [1.6, -1.2]) { bistro(b, x, deck, z); b.ellipsoid(R.lamp, [x, eave - 0.5, z], 0.14, 6, 4); }
    }
    for (const k of [-1, 1]) lounge(b, k * 4.9, deck, -2.9, 3);
    for (const [x, z] of TENTS) { tent(b, x, z, TW); if (b.near) bistro(b, x, deck, z); }
    if (b.lod < 2) for (const k of [-1, 1]) bed(b, k < 0 ? -w : bayW + 0.4, k < 0 ? -bayW - 0.4 : w, d - 0.25, d + 0.2, deck, 0.45, R.hedge, 5 + k);
    // Stair enclosure behind.
    Bx(b, R.whiteDim, -1.6, 1.6, deck, eave, -d + 0.2, -d + 1.6, 'k');
  });
}
