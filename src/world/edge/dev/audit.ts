// Measures how much of a course's collision edge the trackside kit already shows, and finds clear views of closures.
import * as THREE from 'three';
import type { EdgeShape } from '../../../sim/race/edge/types';
import type { Track } from '../../../sim/track/track';
import { parseStyle } from '../../trackside/themes';
import type { DressingMeta, Trackside } from '../../trackside/types';
import type { Shot } from '../cameras';
import { Volumes } from '../guard';
import { authored, FOOT, LEN, type Layout, type Spot } from '../layout';
import type { Site } from '../site';

function coverOf(kit: Trackside) {
  const v = new Volumes();
  for (const b of kit.edgeCover?.barriers ?? []) v.line(b.points.map(([x, y, z]) => ({ x, y, z })), 1.6, 2, 3);
  return v;
}

/** Metres of collision wall by what stands on it before edge visuals are added. */
export function auditCourse(t: Track, shape: EdgeShape, kit: Trackside, L: Layout) {
  const cover = coverOf(kit), meta = (t.data.meta?.dressing ?? {}) as DressingMeta;
  const m = { walls: 0, kitBarrier: 0, waterMarkers: 0, wallRide: 0, rail: 0, courseBuilt: 0, junctionTrim: 0, invisible: 0, openDrop: 0 };
  for (const w of t.data.walls) for (let i = 0; i + 1 < w.points.length; i++) {
    const a = w.points[i], b = w.points[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(len / 2));
    for (let j = 0; j < n; j++) {
      const f = (j + 0.5) / n, x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f, z = a.z + (b.z - a.z) * f, d = len / n;
      const q = t.data.paths[w.path].samples[t.locateOn(w.path, x, y, z).index];
      m.walls += d;
      if (w.invisible) m.invisible += d;
      else if (cover.hits(x, z, y, y + 1)) m.kitBarrier += d;
      else if (w.rideable || (w.side > 0 ? q.rideL : q.rideR)) m.wallRide += d;
      else if (q.kind === 'water') m.waterMarkers += d;
      else if (q.kind === 'rail' || !q.solid) m.rail += d;
      else if (q.kind === 'interior' || authored(parseStyle(q.style, meta.styles))) m.courseBuilt += d;
      else m.junctionTrim += d;
    }
  }
  const ids = new Set(t.data.walls.map((w) => w.id));
  for (const s of shape.spans) if (s.kind !== 'air' && !ids.has(s.id.slice(0, s.id.lastIndexOf(':'))))
    for (let i = 1; i < s.points.length; i++) m.openDrop += Math.hypot(s.points[i].x - s.points[i - 1].x, s.points[i].z - s.points[i - 1].z);
  const cross = shape.spans.filter((s) => s.crossing);
  const placed = L.spots.filter((s) => s.kind === 'closure');
  const behind = placed.filter((s) => { for (let d = 0; d <= 12; d += 0.5) if (cover.hits(s.x + s.fx * d, s.z + s.fz * d, s.y, s.y + 1, 1)) return true; return false; }).length;
  return {
    metres: Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Math.round(v)])),
    sideStreets: cross.length, sideStreetsWithoutBarrier: cross.filter((s) => !s.dressed).length,
    closures: placed.length, closuresBehindKitBarrier: behind, gapFills: L.spots.filter((s) => s.kind === 'gap').length,
  };
}

/** Triangles of the kit near a point. */
function nearby(kit: Trackside, c: Spot, R: number) {
  const out: number[] = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  kit.group.updateMatrixWorld(true);
  for (const name of ['solid', 'detail', 'sign', 'fence', 'feature']) for (const o of kit.layers[name] ?? []) o.traverse((n) => {
    const mesh = n as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    const g = mesh.geometry, P = g.attributes.position, I = g.index;
    if (!P) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const s = g.boundingSphere!.clone().applyMatrix4(mesh.matrixWorld);
    if (Math.hypot(s.center.x - c.x, s.center.z - c.z) > s.radius + R) return;
    const cnt = I ? I.count : P.count;
    for (let i = 0; i + 2 < cnt; i += 3) {
      v[0].fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      if (Math.abs(v[0].x - c.x) > R + 20 || Math.abs(v[0].z - c.z) > R + 20 || v[0].y > c.y + 12 || v[0].y < c.y - 6) continue;
      for (let k = 1; k < 3; k++) v[k].fromBufferAttribute(P, I ? I.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld);
      out.push(v[0].x, v[0].y, v[0].z, v[1].x, v[1].y, v[1].z, v[2].x, v[2].y, v[2].z);
    }
  });
  // Barriers whose near geometry streams in later still count.
  const H: Record<string, number> = { fence: 4, hoarding: 1.7, hedge: 1.8, glass: 0.2, balustrade: 0.3, timber: 0.2 };
  for (const b of kit.edgeCover?.barriers ?? []) for (let i = 1; i < b.points.length; i++) {
    const [ax, ay, az] = b.points[i - 1], [bx, by, bz] = b.points[i], h = H[b.kind] ?? 1.05;
    if (Math.hypot(ax - c.x, az - c.z) < R + 10) out.push(ax, ay, az, bx, by, bz, bx, by + h, bz, ax, ay, az, bx, by + h, bz, ax, ay + h, az);
  }
  for (const p of kit.edgeCover?.posts ?? []) if (p.r >= 0.6 && Math.hypot(p.x - c.x, p.z - c.z) < R)
    for (const [dx, dz] of [[0.5, 0], [0, 0.5]]) out.push(p.x - dx, p.y + 1.4, p.z - dz, p.x + dx, p.y + 1.4, p.z + dz, p.x + dx, p.y + 2.9, p.z + dz, p.x - dx, p.y + 1.4, p.z - dz, p.x + dx, p.y + 2.9, p.z + dz, p.x - dx, p.y + 2.9, p.z - dz);
  return out;
}

function blocked(T: number[], o: THREE.Vector3, p: THREE.Vector3) {
  const ray = new THREE.Ray(o, p.clone().sub(o)), len = ray.direction.length(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), h = new THREE.Vector3();
  ray.direction.divideScalar(len);
  for (let i = 0; i < T.length; i += 9) {
    a.fromArray(T, i); b.fromArray(T, i + 3); c.fromArray(T, i + 6);
    if (ray.intersectTriangle(a, b, c, false, h) && h.distanceTo(o) < len - 0.3) return true;
  }
  return false;
}

/** The views from the course in which closures are least hidden by kit barriers, boards and spectators. */
export function clearShots(L: Layout, t: Track, kit: Trackside, site: Site, time: number, n = 2): (Shot & { seen: number })[] {
  const crowd: THREE.Vector3[] = [];
  for (const a of kit.spectators) for (const r of a.rows) for (let i = 0; i < r.points.length; i++) {
    const p = r.points[i], q = r.points[i + 1] ?? p, k = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 1.5));
    for (let j = 0; j < k; j++) crowd.push(new THREE.Vector3(p.x + ((q.x - p.x) * j) / k, p.y + 1, p.z + ((q.z - p.z) * j) / k));
  }
  const found: { s: Spot; cam: number[]; score: number; seen: number }[] = [];
  for (const s of L.spots) {
    if (s.kind !== 'closure' && s.kind !== 'gap') continue;
    const path = s.path ?? 0, l = t.locateOn(path, s.x, s.y, s.z), side = Math.sign(l.offset) || 1;
    const targets: { p: THREE.Vector3; w: number }[] = [];
    for (const i of L.items) {
      if (Math.hypot(i.x - s.x, i.z - s.z) > s.width / 2 + 3 || Math.abs(i.y - s.y) > 2) continue;
      const f = FOOT[i.model];
      if (LEN[i.model]) targets.push({ p: new THREE.Vector3(i.x, i.y + 0.7, i.z), w: 1 });
      else if (f && f[3] > 1.5) for (const dx of [-0.6, 0, 0.6]) targets.push({ p: new THREE.Vector3(i.x + i.fz * dx * f[0], i.y + f[3] - 1.3, i.z - i.fx * dx * f[0]), w: f[3] > 3 ? 3 : 1.5 });
    }
    if (!targets.length) continue;
    const T = nearby(kit, s, 30), people = crowd.filter((c) => Math.hypot(c.x - s.x, c.z - s.z) < 35);
    let best: (typeof found)[0] | null = null;
    for (const back of [10, 15, 20]) for (const lat of [-0.6, -0.2, 0.3]) {
      const c = t.pointAt(path, l.s - back, side * lat * l.halfWidth, 3.2);
      const o = new THREE.Vector3(c.x, c.y, c.z), dist = Math.hypot(o.x - s.x, o.z - s.z);
      if (dist < 13 || dist > 32) continue;
      let seen = 0, all = 0;
      for (const { p, w } of targets) {
        all += w;
        const seg = new THREE.Line3(o, p), q = new THREE.Vector3();
        if (people.some((h) => seg.closestPointToPoint(h, true, q).distanceTo(h) < 0.9)) continue;
        if (!blocked(T, o, p)) seen += w;
      }
      // An open street continuing behind the closure reads best.
      let open = 0;
      for (let d = 4; d <= 24; d += 5) if (!site.solid(s.x - s.fx * d, s.y, s.z - s.fz * d)) open += 0.2;
      const frac = seen / all, score = (seen / Math.sqrt(dist)) * frac * (0.5 + open) * (s.kind === 'gap' ? 3 : 1);
      const r = (v: number) => Math.round(v * 10) / 10;
      if (!best || score > best.score) best = { s, score, seen: Math.round(frac * 100) / 100, cam: [o.x, o.y, o.z, s.x, s.y + 2, s.z, 55].map(r) };
    }
    if (best) found.push(best);
  }
  return found.sort((a, b) => b.score - a.score).slice(0, n).map((f, i) => ({ name: `closure-${i + 1}`, time, cam: f.cam, seen: f.seen }));
}
