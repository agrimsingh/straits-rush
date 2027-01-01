// Replaces the barriers beside Smith Street with market stalls.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Track } from '../../../../sim/track';
import type { CrowdHandle, CrowdsService } from '../../../crowds/api';
import { dressMaterial, shadeMaterial } from '../../../lookdev/stretch/dress/material';
import { Cutter } from '../../../lookdev/stretch/dress/road';
import { fitLight } from '../../../roads/iterate/cross-fit/light';
import type { Kit } from './kit';
import { cleared, layMarket, survey, type Laid } from './market';
import type { Shade } from './pen';
import { DEFAULT, SYSTEM, VARIANTS, handover, type Variant } from './plan';

export interface Built { root: THREE.Group; stats: Record<string, unknown>; show(v: string): unknown; update(cam: THREE.Camera): void; dispose(): void; stall: THREE.Vector4; hold?: boolean }

export async function buildKit(ctx: WorldContext, race: RaceSession, t: Track, mode: Variant | 'dev', kit: Kit): Promise<Built | null> {
  const mk = handover.market;
  if (!mk) return null;
  const t0 = performance.now(), hi = budgetTier(ctx.quality) !== 'medium';
  const undo: (() => void)[] = [];
  const sm = shadeMaterial();
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks'; root.userData.noReflection = true;
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string, cast: boolean) => {
    const me = new THREE.Mesh(g, m); me.name = `${SYSTEM}-${name}`; me.matrixAutoUpdate = false; me.visible = false;
    me.castShadow = cast && !!ctx.quality.shadows; me.userData.noReflection = true; me.userData.shadowCascades = hi ? 2 : 1;
    root.add(me); undo.push(() => g.dispose()); return me;
  };

  // The market draws with the dressing material of the stretch and its own atlas.
  const sv = survey(t, mk);
  const stallMat = fitLight(dressMaterial({ ...mk.kit, atlas: kit.atlas, tune: { value: new THREE.Vector4(1.2, 1, 1, 0) } }, !hi, false), 1.0, 1.8, 0.08);
  undo.push(() => { stallMat.dispose(); sm.dispose(); });
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  const dress = race.root.getObjectByName(mk.owner);
  const loose = cleared(mk);
  // Cuts of the stock dressing, kept reversible for dev captures.
  const cuts: (() => () => void)[] = [];
  let uncut: (() => void)[] = [];
  if (loose && dress) {
    const box = new THREE.Box3();
    for (let s = 720; s <= 780; s += 10) { const p = t.pointAt(0, s); box.expandByPoint(new THREE.Vector3(p.x, p.y, p.z)); }
    box.expandByScalar(12);
    cuts.push(() => {
      const c = new Cutter();
      for (const o of dress.children) if (/^dress-(facade|props|detail|shade)$/.test(o.name)) c.cut(o as THREE.Mesh, box, loose);
      return () => c.restore();
    });
  }
  mk.bufs = [];

  const sets = new Map<Variant, { mesh: THREE.Mesh; shade: THREE.Mesh | null; laid: Laid }>(), stats: Record<string, unknown> = {};
  const want = (ctx.params.raw.get('it.chinatown-d.set') ?? '').split(',').filter((v): v is Variant => VARIANTS.includes(v as Variant));
  for (const v of mode === 'dev' ? (want.length ? want : VARIANTS) : [mode]) {
    const laid = layMarket(sv, mk, kit.rects, v, hi), b = laid.pen.g.b;
    const m = mesh(b.geometry(), stallMat, `market-${v}`, hi); m.receiveShadow = true;
    // A separate blended draw costs about a millisecond on the cheaper tier.
    const sg = hi ? shadeGeometry(laid.pen.shades) : null, shade = sg && mesh(sg, sm, `market-${v}-shade`, false);
    if (shade) shade.renderOrder = 2;
    stats[v] = { tris: b.tris, vendors: laid.pen.people.length, ...laid.pen.count };
    sets.set(v, { mesh: m, shade, laid });
  }
  race.root.add(root);

  const NEAR = 130, FAR = hi ? 600 : 340;
  let cur: Variant | null = null;
  const update = (cam: THREE.Camera) => {
    for (const [v, k] of sets) {
      const b = k.mesh.geometry.boundingSphere!, d = b.center.distanceTo(cam.position) - b.radius;
      k.mesh.visible = v === cur && d < FAR;
      if (k.shade) k.shade.visible = v === cur && d < NEAR;
    }
  };
  // Spectators step aside for the stalls; the stretch's own groups are replaced in place.
  let held: CrowdHandle[] = [], peopled: Variant | null = null;
  const people = (v: Variant | null) => {
    if (!crowds || v === peopled) return;
    peopled = v;
    const laid = v ? sets.get(v)?.laid : undefined, fans = laid?.fans ?? mk.site.fans, street = laid?.street ?? mk.site.people, guests = laid?.guests ?? mk.site.guests;
    const tier = budgetTier(ctx.quality), share = tier === 'ultra' || tier === 'cinematic' ? 0.85 : hi ? 0.7 : 0.5;
    held = [
      crowds.place({ id: mk.owner + ':fans', owner: 'lookdev', count: fans.length, fixedCount: true, style: 'spectator', inRaces: true, radius: 200, spots: fans }),
      crowds.place({ id: mk.owner + ':street', owner: 'lookdev', count: Math.round(street.length * share), style: 'tourist', inRaces: true, radius: 160, spots: street }),
      crowds.place({ id: mk.owner + ':guests', owner: 'lookdev', count: guests.length, fixedCount: true, style: 'tourist', inRaces: true, radius: 120, spots: guests }),
    ].filter(Boolean);
  };
  undo.push(() => { for (const h of held) h.release(); });
  let hold = false;
  const show = (v: string) => {
    const next = v === '0' ? null : VARIANTS.includes(v as Variant) ? (v as Variant) : DEFAULT;
    if (!hold) people(next);
    if (next && !cur) uncut = cuts.map((f) => f());
    if (!next && cur) { for (const f of uncut) f(); uncut = []; }
    cur = next;
    for (const o of handover.stock) o.visible = !cur;
    update(ctx.camera);
    const k = cur ? sets.get(cur) : undefined;
    return { v: cur, tris: k?.mesh.visible ? k.mesh.geometry.index!.count / 3 : 0 };
  };
  show(mode === 'dev' ? DEFAULT : mode);
  return {
    root, update, show, stall: stallMat.userData.fit,
    get hold() { return hold; }, set hold(h) { hold = h; },
    stats: { mode, kb: Math.round(kit.bytes / 1024), buildMs: Math.round(performance.now() - t0), ...stats },
    dispose() {
      for (const f of uncut) f(); uncut = [];
      root.removeFromParent();
      for (const f of undo.splice(0).reverse()) f();
    },
  };
}

export function shadeGeometry(list: Shade[]): THREE.BufferGeometry | null {
  const P: number[] = [], U: number[] = [], A: number[] = [], I: number[] = [];
  for (const { pts, nrm, hw, a, round } of list) {
    const base = P.length / 3, n = pts.length;
    pts.forEach((p, i) => {
      const [nx, nz] = nrm[i]!, along = round ? i - 1 : 0, k = !round && (i === 0 || i === n - 1) ? a * 0.5 : a;
      for (const s of [-1, 1]) { P.push(p[0] + nx * hw * s, p[1] + 0.06, p[2] + nz * hw * s); U.push(s, along); A.push(0, 0, 0, k); }
      if (i) {
        // Wound to face up.
        const q = base + i * 2, o = pts[i - 1]!, up = (p[0] - o[0]) * nz - (p[2] - o[2]) * nx > 0;
        if (up) I.push(q - 2, q - 1, q, q - 1, q + 1, q); else I.push(q - 2, q, q - 1, q - 1, q, q + 1);
      }
    });
  }
  if (!I.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('dUv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('dCol', new THREE.Float32BufferAttribute(A, 4));
  g.setIndex(I); g.computeBoundingSphere();
  return g;
}
