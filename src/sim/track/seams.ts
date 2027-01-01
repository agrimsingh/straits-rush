// Finds gaps in the walls around branch junctions.
import { makeSurfaceHit, type Contact, type Track } from './track';

export interface SeamLeak { path: string; x: number; z: number; s: number }

const bare = { floor: false };

/**
 * Slides a kart-sized disc outward from points around every split and merge, resolving wall
 * contacts as a controller would. Reports places where it leaves the surface through walled edges.
 */
export function findSeamLeaks(t: Track, radius = 1, reach = 60): SeamLeak[] {
  const out: SeamLeak[] = [];
  const g = makeSurfaceHit();
  const buf: Contact[] = Array.from({ length: 6 }, () => ({ nx: 0, nz: 0, depth: 0, rideable: false }));
  const ground = (x: number, y: number, z: number) => t.ground(x, y, z, 1.5, g, bare) && y - g.y < 2;
  const walled = (path: number, s: number, d: number) => { const m = t.sampleAt(path, s); return (d > 0 ? m.edgeL : m.edgeR) === 'wall' && m.solid; };
  // Ground left outside a slanted join is unreachable.
  const behind = (x: number, y: number, z: number, c: { x: number; z: number }) => {
    const n = Math.ceil(Math.hypot(x - c.x, z - c.z) / 0.5);
    for (let i = 1; i <= n; i++) if (t.walls(c.x + ((x - c.x) * i) / n, y, c.z + ((z - c.z) * i) / n, 0.3, buf)) return true;
    return false;
  };
  const seen = new Set<string>();
  const probe = (path: number, s0: number, s1: number) => {
    for (let s = s0; s <= s1; s += 3) {
      const m = t.sampleAt(path, s);
      if (!m.solid) continue;
      for (const f of [-0.7, 0, 0.7]) for (let a = -5; a <= 5; a++) {
        const p = t.poseAt(path, s, f * m.halfWidth);
        if (!ground(p.x, p.y, p.z) || behind(p.x, p.y, p.z, t.pointAt(path, s))) continue;
        let x = p.x, y = g.y, z = p.z, lp = t.info.path, ls = t.info.s, ld = t.info.d;
        const h = p.heading + a * 0.3, vx = -Math.sin(h) * 0.35, vz = -Math.cos(h) * 0.35;
        for (let i = 0; i < 70; i++) {
          x += vx; z += vz;
          for (let pass = 0; pass < 2; pass++) {
            const n = t.walls(x, y, z, radius, buf);
            if (!n) break;
            let c = buf[0];
            for (let k = 1; k < n; k++) if (buf[k].depth > c.depth) c = buf[k];
            x += c.nx * (c.depth + 1e-3); z += c.nz * (c.depth + 1e-3);
          }
          if (ground(x, y, z)) { y = g.y; lp = t.info.path; ls = t.info.s; ld = t.info.d; continue; }
          const l = t.locateOn(lp, x, y, z, ls);
          if (l.outside < 0.8) continue;
          if (walled(lp, l.s, ld) && walled(lp, l.s - 3, ld) && walled(lp, l.s + 3, ld)) {
            const key = `${Math.round(x / 8)},${Math.round(z / 8)}`;
            if (!seen.has(key)) { seen.add(key); out.push({ path: t.data.paths[lp].id, x: Math.round(x), z: Math.round(z), s: Math.round(l.s) }); }
          }
          break;
        }
      }
    }
  };
  for (const p of t.data.paths) {
    const b = p.branch;
    if (!b) continue;
    // Open-edged branches are meant to be left.
    const closed = (a: number, b: number) => p.samples.every((m) => m.s < a || m.s > b || !m.solid || (m.edgeL === 'wall' && m.edgeR === 'wall'));
    const a1 = Math.min(p.length, reach), b0 = Math.max(0, p.length - reach);
    if (closed(0, a1)) probe(p.index, 0, a1);
    if (closed(b0, p.length)) probe(p.index, b0, p.length);
  }
  return out;
}
