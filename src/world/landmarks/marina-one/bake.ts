// Baked occlusion and night light for Marina One.
import { defineBake, type BakeLight, type Vec3 } from '../_kit/kit';
import { CANOPY, frontAt, frontLen, HOME_FRONTS, LINK_INSET, OFFICE_FRONTS, WALKWAY } from './fronts';
import { BOLLARDS, DECK, homeCurve, LINK, MID, O, officeBulge, officeCurve, POSTS, TERRACES, UPLIGHTS } from './layout';

const WARM = 0xffcc9c, SPILL = 0xffd2a8;
// Stored brighter than shown, so dim areas keep their precision in the 8-bit lightmap.
const STORE = 4;

function lights(): BakeLight[] {
  const out: BakeLight[] = [];
  for (const s of [-1, 1]) {
    for (const f of [...OFFICE_FRONTS, ...HOME_FRONTS]) {
      const l = frontLen(f), n = Math.max(1, Math.round(l / 9)), dir: Vec3 = [f.out[0], 0, f.out[1] * s];
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) / n) * l;
        // Spill from the lobby onto the colonnade.
        out.push({ type: 'area', pos: frontAt(f, s, u, 3, -f.inset + 0.6), u: [(-dir[2]) * (l / n / 2 - 0.5), 0, dir[0] * (l / n / 2 - 0.5)], v: [0, 2.5, 0], dir, color: SPILL, intensity: 0.6, reach: 3, range: 14, wrap: 0.3 });
        // Downlights under the overhang.
        const y = (f.kind === 'home' ? 4.8 : f.id !== 'court' && Math.abs(u - f.doors[0]) < WALKWAY.half ? WALKWAY.y : f.ceil) - 0.4;
        if (y < 20) out.push({ type: 'spot', pos: frontAt(f, s, u, y, -f.inset / 2), dir: [0, -1, 0], cone: 55, color: WARM, intensity: 0.8, reach: y * 0.8, range: y * 2.2, radius: 0.3 });
        else out.push({ type: 'point', pos: frontAt(f, s, u, 5, -2.5), color: WARM, intensity: 0.5, reach: 4, range: 14, soften: 0.4, shadows: false });
      }
      // Low fittings grazing up the columns.
      const home = f.kind === 'home', m = Math.max(2, Math.round(l / (home ? 9 : 9.4))), e = home ? 1.5 : 1.3;
      for (let i = 0; i <= m; i++) {
        const u = Math.min(l - e, Math.max(e, (l * i) / m));
        out.push({ type: 'uplight', pos: frontAt(f, s, u, 0.6, -2.9), target: frontAt(f, s, u, 9, -2.2), cone: 28, feather: 0.7, color: WARM, intensity: 1.1, reach: 4, range: 16, radius: 0.15 });
      }
      if (f.ceil > 20) out.push({ type: 'strip', points: [frontAt(f, s, 2, f.ceil - 1.5, -3), frontAt(f, s, l - 2, f.ceil - 1.5, -3)], color: WARM, intensity: 0.5, reach: 3, range: 12, spacing: 4, shadows: false });
    }
    // Curved courtyard frontages.
    for (const c of [officeCurve(6, officeBulge(0) + 1.5), homeCurve(6, 0.8)]) for (let i = 1; i < c.length - 1; i++)
      out.push({ type: 'point', pos: [c[i][0], 3.5, MID + s * c[i][1]], color: SPILL, intensity: 0.9, reach: 4, range: 14, soften: 0.4, wrap: 0.3 });
    // Sky garden.
    out.push({ type: 'point', pos: [O.x0 + 2.5, O.garden0 + 3, MID + s * 40], color: WARM, intensity: 0.6, reach: 8, range: 25, shadows: false });
    out.push({ type: 'point', pos: [-30, O.garden0 + 3, MID + s * (O.z1 - 2.5)], color: WARM, intensity: 0.6, reach: 8, range: 25, shadows: false });
  }
  // Link lobbies and canopy.
  for (const z of [-12, 0, 12]) {
    out.push({ type: 'area', pos: [LINK.x0 + LINK_INSET - 0.6, 3, MID + z], u: [0, 0, 5.5], v: [0, 2.5, 0], dir: [-1, 0, 0], color: SPILL, intensity: 1.2, reach: 3, range: 16, wrap: 0.3 });
    out.push({ type: 'area', pos: [LINK.x1 - LINK_INSET + 0.6, 3, MID + z], u: [0, 0, 5.5], v: [0, 2.5, 0], dir: [1, 0, 0], color: SPILL, intensity: 1.2, reach: 3, range: 16, wrap: 0.3 });
    out.push({ type: 'spot', pos: [CANOPY.x0 + 3, CANOPY.y - 0.5, MID + z], dir: [0, -1, 0], cone: 60, color: WARM, intensity: 1.1, reach: 5, range: 14, radius: 0.4 });
  }
  for (const x of [DECK.x0 + 4, DECK.x1 - 4]) for (const z of [-6, 6]) out.push({ type: 'spot', pos: [x, DECK.y0 - 0.5, MID + z], dir: [0, -1, 0], cone: 55, color: WARM, intensity: 1.0, reach: 7, range: 18, radius: 0.4 });
  // Garden.
  for (const [x, z] of BOLLARDS) out.push({ type: 'point', pos: [x, 1.0, z], color: WARM, intensity: 1.1, reach: 1.8, range: 8, soften: 0.3, wrap: 0.3, shadows: false });
  for (const [x, z] of POSTS) out.push({ type: 'spot', pos: [x, 4.0, z], dir: [0, -1, 0], cone: 65, color: WARM, intensity: 1.2, reach: 4, range: 16, radius: 0.3, wrap: 0.2 });
  for (const [x, y, z] of UPLIGHTS) out.push({ type: 'point', pos: [x, y + 0.8, z], color: 0xffd8a0, intensity: 1.0, reach: 2, range: 7, soften: 0.4, shadows: false });
  for (const t of TERRACES) if (t.step === 0 && t.ring.length > 20) {
    const pts = [...t.ring, t.ring[0]].map(([x, z]): Vec3 => { const dx = x - t.c[0], dz = z - t.c[1], l = Math.hypot(dx, dz); return [x + (dx / l) * 0.4, 0.45, z + (dz / l) * 0.4]; });
    out.push({ type: 'strip', points: pts, color: WARM, intensity: 0.6, reach: 1, range: 4, spacing: 3, shadows: false });
  }
  return out.map((l) => ({ ...l, intensity: (l.intensity ?? 1) * STORE }));
}

export default defineBake({
  lights, size: [2048, 1024, 0], aoRadius: 5, aoFloor: 0.14, aoStrength: 1.25, vertexAo: 0.5, rays: 48, bounce: 0.8, spill: 0.3 * STORE, ground: 0,
  maxLight: 3 * STORE, lightGain: 1 / STORE,
  regions: [{ min: [-100, -5, -110], max: [100, 50, 110], density: 1 }, { density: 0.3 }],
});
