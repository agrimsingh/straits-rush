// Circuit hardware on the stretches of marina-night that circuit-c leaves out: Blender-built modules of precast
// wall, faced boards, energy-absorbing blocks, debris fence, race cues and dividers. `?it.circuit-b=0` turns it off.
import * as THREE from 'three';
import type { GameSystem, WorldContext } from '../../../../core/world-types';
import type { Trackside } from '../../types';
import { Modules } from './draw';
import { LAYOUT_KEYS, LOOKS, layout, type Look } from './layout';
import { loadPack, type Pack } from './pack';
import { FLAG, hosts, lastRecord, wanted, type Host, type Record as Rec } from './record';

const DEFAULT = 'street';

interface Live { rec: Rec; kit: Trackside; pack: Pack; mods: Modules; look: Look | null; hosts: Host[]; undo: (() => void)[]; stale: boolean; ms: number }

function hide(h: Host): () => void {
  const undo: (() => void)[] = [];
  for (const [g, ranges] of h.ranges) {
    const I = g.index; if (!I) continue;
    const A = I.array as Uint32Array, was = A.slice();
    const gone = new Uint8Array(g.attributes.position!.count);
    for (const [a, b] of ranges) gone.fill(1, a, b);
    for (let i = 0; i < A.length; i += 3) { const v = A[i]!; if (gone[v]) A[i + 1] = A[i + 2] = v; }
    I.needsUpdate = true;
    undo.push(() => { A.set(was); I.needsUpdate = true; });
  }
  return () => undo.forEach((u) => u());
}

function apply(L: Live) {
  L.undo.splice(0).forEach((u) => u());
  L.stale = false; L.hosts = [...hosts];
  const k = L.look;
  L.mods.group.visible = !!k;
  if (!k) return;
  const t0 = performance.now();
  const box = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5));
  L.undo.push(L.kit.cut!({ layers: ['solid', 'detail', 'feature', 'sign', 'fence'], box, hit: (x, y, z) => L.rec.has(x, y, z, k.later, !!k.impact) }));
  for (const h of L.hosts) if (!h.deck || k.impact) L.undo.push(hide(h));
  L.mods.set(layout(L.rec, L.pack, k, L.hosts));
  L.ms = Math.round(performance.now() - t0);
}

export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const W = () => window as unknown as { __cb?: unknown };
  const stop = () => { gen++; if (live) { live.undo.splice(0).forEach((u) => u()); live.mods.dispose(); live = null; } if (typeof window !== 'undefined') delete W().__cb; };
  const frame = (ctx: WorldContext) => {
    const L = live; if (!L) return;
    if (L.stale || L.hosts.length !== hosts.size || L.hosts.some((r) => !hosts.has(r))) apply(L);
    const k = L.look; if (!k) return;
    L.mods.u.cbK.value.set(k.gain, k.board, k.metal, k.glow);
    L.mods.u.cbK2.value.set(k.sat, k.occ, k.mesh, k.wire);
    L.mods.group.visible = L.kit.group.visible && L.kit.isLayerVisible('solid');
    L.mods.update(ctx.camera);
  };
  return {
    id: 'it-circuit-b', order: 40, inSandbox: false,
    enabled: () => wanted(),
    async onRaceStart(race, ctx) {
      stop();
      const h = ctx.env.timeOfDay;
      if (race.track.def.id !== 'marina-night' || (h > 6.5 && h < 19.3)) return;
      const my = gen, kit = ctx.services.get('trackside') as Trackside | undefined, rec = lastRecord();
      if (!kit?.cut || !rec) return;
      const [pack] = await Promise.all([loadPack(ctx), kit.ready?.catch(() => {})]);
      if (!pack || my !== gen) return;
      const L: Live = (live = { rec, kit, pack, mods: new Modules(pack), look: LOOKS[ctx.params.raw.get(FLAG) ?? ''] ?? LOOKS[DEFAULT]!, hosts: [], undo: [], stale: true, ms: 0 });
      race.root.add(L.mods.group);
      W().__cb = {
        get stats() { return { ...L.mods.stats, edges: rec.edges.length + rec.late.edges.length, rails: rec.rails.length, cues: rec.cues.length, hosts: L.hosts.length, ms: L.ms, bytes: pack.bytes }; },
        rec,
        /** Switch looks in place: a name, overrides of the default, or null for the untouched kit. */
        tune(k: string | (Partial<Look> & { base?: string }) | null) {
          const next = k === null ? null : typeof k === 'string' ? LOOKS[k]! : { ...LOOKS[k.base ?? DEFAULT]!, ...k };
          const same = next && L.look && LAYOUT_KEYS.every((p) => next[p] === L.look![p]);
          L.look = next; if (!same) L.stale = true;
          frame(ctx);
        },
      };
      frame(ctx);
    },
    lateUpdate(_f, ctx) { frame(ctx); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
