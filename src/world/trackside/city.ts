// Site knowledge from the baked city: water under supports, buildings to avoid, real side streets to close.
import { clearanceMask, type Track } from '../../sim/track';
import { featureBounds, featureDistance, inShape, type AreaShape, type Building, type GeoData } from '../data';
import type { SiteInfo, StreetCut } from './types';

class Hash<T> {
  private m = new Map<number, T[]>();
  private k(i: number, j: number) { return (i + 2048) * 4096 + j + 2048; }
  add(v: T, x0: number, z0: number, x1: number, z1: number) {
    for (let i = Math.floor(x0 / 32); i <= Math.floor(x1 / 32); i++) for (let j = Math.floor(z0 / 32); j <= Math.floor(z1 / 32); j++) {
      const k = this.k(i, j), l = this.m.get(k); if (l) l.push(v); else this.m.set(k, [v]);
    }
  }
  some(x: number, z: number, r: number, f: (v: T) => boolean) {
    for (let i = Math.floor((x - r) / 32); i <= Math.floor((x + r) / 32); i++) for (let j = Math.floor((z - r) / 32); j <= Math.floor((z + r) / 32); j++) {
      const l = this.m.get(this.k(i, j)); if (l) for (const v of l) if (f(v)) return true;
    }
    return false;
  }
  get(x: number, z: number): T[] { return this.m.get(this.k(Math.floor(x / 32), Math.floor(z / 32))) ?? []; }
}

const MINOR = new Set(['service']);

export async function loadSite(geo: GeoData, track: Track): Promise<SiteInfo> {
  const mask = clearanceMask(track);
  const [tiles, roads] = await Promise.all([geo.loadTiles(mask.tiles(40)), geo.loadRoads()]);
  const seen = new Set<string>(), piers = new Hash<AreaShape>();
  const roofs = new Hash<{ s: AreaShape; h: number }>();
  const water = new Hash<{ s: AreaShape; y: number }>(), solid = new Hash<AreaShape>(), decks = new Hash<{ ax: number; az: number; bx: number; bz: number; hw: number }>();
  for (const t of tiles) {
    for (const w of t.water) {
      if (!w.cutsLand) continue;
      const b = featureBounds(w); if (b) water.add({ s: w, y: w.surfaceY ?? geo.waterY }, b.minX, b.minZ, b.maxX, b.maxZ);
    }
    for (const pr of t.piers) if (pr.form === 'area') { const b = featureBounds(pr); if (b) piers.add(pr, b.minX, b.minZ, b.maxX, b.maxZ); }
    for (const b of (await geo.featuresInTile<Building>(t, 'buildings')) as Building[]) {
      if (seen.has(b.id)) continue; seen.add(b.id);
      if (b.layer < 0 || b.height < 2 || b.minHeight > 10 || mask.shouldSuppress(b.footprint, { layer: 'buildings', id: b.id })) continue;
      for (const p of b.parts?.length ? b.parts : [b]) {
        if (p.minHeight > 10) continue;
        const r = featureBounds(p); if (r) { solid.add(p, r.minX, r.minZ, r.maxX, r.maxZ); roofs.add({ s: p, h: p.height || b.height }, r.minX, r.minZ, r.maxX, r.maxZ); }
      }
    }
  }
  const waterAt = (x: number, z: number) => { for (const w of water.get(x, z)) if (inShape(w.s, x, z)) return w.y; return null; };

  const d = track.data, main = d.paths[0]!, B = d.bounds, cuts: StreetCut[] = [];
  const outside = (x: number, z: number) => {
    const l = track.locateOn(0, x, 5, z);
    const q = main.samples[Math.min(l.index, main.samples.length - 1)]!;
    return { l, q, out: Math.abs(l.offset) - (q.halfWidth + (l.offset > 0 ? q.shoulderL : q.shoulderR)) };
  };
  for (const e of roads.edges) {
    const P = e.points;
    if (!P.length || e.tunnel || P[0]![0] < B.minX - 300 || P[0]![0] > B.maxX + 300 || P[0]![1] < B.minZ - 300 || P[0]![1] > B.maxZ + 300) continue;
    const structure = e.bridge || !!e.elevation?.ramp;
    for (let i = 0; i < P.length - 1; i++) {
      const [ax, az] = P[i]!, [bx, bz] = P[i + 1]!, hw = e.width / 2;
      if (structure) { const m = hw + 12; decks.add({ ax, az, bx, bz, hw: m }, Math.min(ax, bx) - m, Math.min(az, bz) - m, Math.max(ax, bx) + m, Math.max(az, bz) + m); }
    }
    if (MINOR.has(e.class) || e.width < 5 || e.length < 8 || e.bridge) continue;
    for (let i = 0; i < P.length - 1; i++) {
      const [ax, az] = P[i]!, [bx, bz] = P[i + 1]!, L = Math.hypot(bx - ax, bz - az);
      if (L < 0.5) continue;
      const A = outside(ax, az);
      if (Math.abs(A.out) > L + 8) continue;
      const Bq = outside(bx, bz);
      // Only streets that leave the corridor at a clear angle.
      if (Math.abs(Bq.out - A.out) / L < 0.6 && !(A.out < 3 && Bq.out < 3 && Math.sign(A.l.offset) !== Math.sign(Bq.l.offset))) continue;
      const lim = 3;
      const [O, I, P0, P1] = Bq.out > A.out ? [Bq, A, P[i]!, P[i + 1]!] : [A, Bq, P[i + 1]!, P[i]!];
      const sg = Math.sign(O.l.offset);
      const inOut = I.l.offset * sg - O.q.halfWidth - (sg > 0 ? O.q.shoulderL : O.q.shoulderR);
      if (O.out < lim || inOut >= lim || (O.out - inOut) / L < 0.6) continue;
      const t = (lim - inOut) / (O.out - inOut), [x0, z0] = P0, [x1, z1] = P1;
      const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      const H = outside(x, z);
      if (H.q.kind !== 'road' || waterAt(x, z) !== null || Math.abs(H.q.pos.y - geo.heightAt(x, z)) > 1.5) continue;
      const other = track.locate(x + ((x1 - x0) / L) * 10, H.q.pos.y, z + ((z1 - z0) / L) * 10);
      if (other.outside < 3) continue;
      if (cuts.some((c) => Math.hypot(c.x - x, c.z - z) < 25)) continue;
      if (solid.some(x, z, 2, (s) => inShape(s, x, z))) continue;
      cuts.push({ s: H.l.s, side: H.l.offset > 0 ? 1 : -1, x, z, y: H.q.pos.y, dx: (x1 - x0) / L, dz: (z1 - z0) / L, width: Math.min(24, e.width) });
    }
  }
  cuts.sort((a, b) => b.width - a.width);

  const wetAt = (x: number, z: number) => waterAt(x, z) !== null && !piers.get(x, z).some((s) => inShape(s, x, z));
  const blocked = (x: number, z: number, r: number) => solid.some(x, z, r, (s) => (r < 0.05 ? inShape(s, x, z) : featureDistance(s as Building, x, z) <= r));

  return {
    waterAt,
    inBuilding: blocked,
    roofAt: (x, z) => { let h = 0; for (const r of roofs.get(x, z)) if (r.h > h && inShape(r.s, x, z)) h = r.h; return h; },
    blocked: (x, z, r) => wetAt(x, z) || (r > 1.5 && (wetAt(x + r, z) || wetAt(x - r, z) || wetAt(x, z + r) || wetAt(x, z - r))) || blocked(x, z, r),
    onCityDeck: (x, z) => decks.get(x, z).some((k) => {
      const ex = k.bx - k.ax, ez = k.bz - k.az, t = Math.max(0, Math.min(1, ((x - k.ax) * ex + (z - k.az) * ez) / (ex * ex + ez * ez || 1)));
      return Math.hypot(x - k.ax - ex * t, z - k.az - ez * t) < k.hw;
    }),
    cuts: cuts.slice(0, Math.ceil(d.length / 250)),
  };
}
