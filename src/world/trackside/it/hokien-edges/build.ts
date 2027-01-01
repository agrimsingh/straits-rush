// Swaps the earlier race dressing of Upper Hokien Street for a quieter one in a running race.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import { G } from '../../../lookdev/stretch/dress/geo';
import { Route, Site } from '../../../lookdev/stretch/dress/site';
import { S0, S1, SYSTEM as STRETCH } from '../../../lookdev/stretches/hokien/plan';
import { WALK } from '../../../lookdev/stretches/hokien/road';
import type { Trackside } from '../../types';
import { bake, earlier, lowRail, modules, slimRail } from './dress';
import { FROM, RAIL, SYSTEM, TO } from './flag';

export async function build(ctx: WorldContext, race: RaceSession, kit: Trackside) {
  const t = trackOf(race.track), host = race.root.getObjectByName(STRETCH);
  const src = (host?.children ?? []).filter((c) => /^hokien-(all|barrier|props)$/.test(c.name)) as THREE.Mesh[];
  if (!t || !host || !src.length) return null;
  const hi = budgetTier(ctx.quality) !== 'medium';
  const R = new Route(t, S0, S1), site = new Site(R, {}, hi), mods = modules(site);

  const box = new THREE.Box3();
  for (let s = FROM - 4; s <= TO + 6; s += 6) for (const sd of [1, -1]) box.expandByPoint(new THREE.Vector3(...R.out(s, sd, 6)));
  box.expandByScalar(2);
  const near = (x: number, z: number) => x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z;

  // ---- The earlier barriers and flags.
  const was = earlier(site, mods);
  let dropped = 0;
  const cuts = src.map((m) => {
    const g = m.geometry, P = g.attributes.position!, full = g.index;
    if (!full) return () => {};
    const hit = new Uint8Array(P.count);
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i); if (near(x, z) && was(x, P.getY(i), z)) hit[i] = 1; }
    const A = full.array as Uint32Array, keep = A.slice();
    let n = 0;
    for (let i = 0; i < A.length; i += 3) {
      if (hit[A[i]!] && hit[A[i + 1]!] && hit[A[i + 2]!]) { dropped++; continue; }
      keep[n++] = A[i]!; keep[n++] = A[i + 1]!; keep[n++] = A[i + 2]!;
    }
    const cut = new THREE.BufferAttribute(keep.slice(0, n), 1);
    return (on: boolean) => g.setIndex(on ? cut : full);
  });

  if (!dropped) return null;

  // ---- The earlier grind rail, collapsed in place inside the batch it shares.
  const rail = t.data.rails.find((r) => r.name === RAIL);
  const stunts = kit.group.getObjectByName('trackside-stunts-d');
  const folds: ((on: boolean) => void)[] = [];
  if (rail && stunts) {
    const rb = new THREE.Box3();
    for (const p of rail.points) rb.expandByPoint(new THREE.Vector3(p.x, p.y, p.z));
    rb.expandByScalar(4);
    const p0 = rail.points[0]!;
    stunts.traverse((o) => {
      const m = o as THREE.Mesh, P = m.isMesh ? (m.geometry.attributes.position as THREE.BufferAttribute) : null;
      if (!P) return;
      const reach = m.name.endsWith('fx') ? 3.2 : 1.4, saved: number[] = [];
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        if (x < rb.min.x || x > rb.max.x || z < rb.min.z || z > rb.max.z) continue;
        const l = R.loc(x, z, 400);
        if (l.s > rail.s0 - 4.5 && l.s < rail.s1 + 1.5 && Math.abs(l.offset - rail.offset) < reach) saved.push(i, x, y, z);
      }
      if (saved.length) folds.push((on) => {
        for (let k = 0; k < saved.length; k += 4) on ? P.setXYZ(saved[k]!, p0.x, p0.y, p0.z) : P.setXYZ(saved[k]!, saved[k + 1]!, saved[k + 2]!, saved[k + 3]!);
        P.needsUpdate = true;
      });
    });
  }
  const top = (s: number) => {
    const n = rail!.points.length, f = Math.max(0, Math.min(1, (s - rail!.s0) / (rail!.s1 - rail!.s0))) * (n - 1), i = Math.min(n - 2, Math.floor(f));
    return rail!.points[i]!.y + (rail!.points[i + 1]!.y - rail!.points[i]!.y) * (f - i) - R.p(s, rail!.offset)[1];
  };

  // ---- What takes its place.
  const g = new G(); g.q = hi ? 1 : 0.55;
  if (rail && folds.length) slimRail(g, R, rail.s0, rail.s1, rail.offset, top, hi);
  for (const sd of [1, -1]) {
    const own = mods.filter((q) => q.side === sd), a = own[0]!.s, b = own[own.length - 1]!.s + 2.5;
    const n = Math.round((b - a) / 3), P = Array.from({ length: n + 1 }, (_, i) => R.out(a + ((b - a) * i) / n, sd, 0.3, WALK));
    lowRail(g, P, hi);
  }
  bake(site, g.b);
  const s0 = src[0]!, m = new THREE.Mesh(g.b.geometry(), s0.material);
  m.name = SYSTEM; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = s0.castShadow;
  m.userData = { ...s0.userData, perfLayer: 'tracks' };
  host.add(m);

  const stats = { tris: g.b.tris, dropped, rail: folds.length };
  let shown = true;
  const set = (on: boolean) => {
    shown = on; m.visible = on;
    for (const c of cuts) c(on);
    for (const f of folds) f(on);
    return on ? { on, ...stats } : { on };
  };
  set(true);
  const centre = box.getCenter(new THREE.Vector3());
  return {
    stats, set,
    update(cam: THREE.Camera) {
      if (!shown) return;
      m.visible = centre.distanceTo(cam.position) < 380; m.material = s0.material;
    },
    dispose() { set(false); m.geometry.dispose(); m.removeFromParent(); },
  };
}
export type Live = NonNullable<Awaited<ReturnType<typeof build>>>;
