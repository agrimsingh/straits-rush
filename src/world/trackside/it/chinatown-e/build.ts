// Carries the market stalls on across Kreta Ayer Square and sets satay stalls beside the Lau Pa Sat approach.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Track } from '../../../../sim/track';
import type { CrowdsService } from '../../../crowds/api';
import { mergeBufs } from '../../../lookdev/stretch/dress/geo';
import { dressMaterial, shadeMaterial } from '../../../lookdev/stretch/dress/material';
import { fitLight } from '../../../roads/iterate/cross-fit/light';
import { shadeGeometry } from '../chinatown-d/build';
import { loadKit, type Kit } from '../chinatown-d/kit';
import { handover } from '../chinatown-d/plan';
import type { TrafficService } from '../../../traffic/api';
import { layApproach } from './approach';
import { peopleStalls, type Peopled } from './crowd';
import type { Plot } from './ground';
import { ASSETS, DEFAULT, SYSTEM, VARIANTS, type Variant } from './plan';
import { laySquare, surveySquare } from './square';

export interface Built { root: THREE.Group; stats: Record<string, unknown>; show(v: string): unknown; update(cam: THREE.Camera): void; dispose(): void; stall: THREE.Vector4; satay: THREE.Vector4 | null; hold?: boolean; /** Shows or hides the people at the stalls alone. */ folk(on: boolean): void }

interface Part { mesh: THREE.Mesh; shade: THREE.Mesh | null; plot: Plot }

export async function buildKit(ctx: WorldContext, race: RaceSession, t: Track, mode: Variant | 'dev', kit: Kit): Promise<Built | null> {
  const mk = handover.market, next = handover.next;
  if (!mk || !next) return null;
  const hi = budgetTier(ctx.quality) !== 'medium';
  const food = await loadKit(hi ? 8 : 4, ASSETS + 'satay');
  const t0 = performance.now(), undo: (() => void)[] = [];
  if (food) undo.push(() => food.dispose());
  const sm = shadeMaterial();
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks'; root.userData.noReflection = true;
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string, cast: boolean) => {
    const me = new THREE.Mesh(g, m); me.name = `${SYSTEM}-${name}`; me.matrixAutoUpdate = false; me.visible = false;
    me.castShadow = cast && !!ctx.quality.shadows; me.userData.noReflection = true; me.userData.shadowCascades = hi ? 2 : 1;
    root.add(me); undo.push(() => g.dispose()); return me;
  };
  // Both places draw with the material of the Smith Street market, each with its own atlas.
  const material = (k: Kit, gain: number) => {
    const m = fitLight(dressMaterial({ ...mk.kit, atlas: k.atlas, tune: { value: new THREE.Vector4(1.2, 1, 1, 0) } }, !hi, false), gain, 1.8, 0.08);
    undo.push(() => m.dispose()); return m;
  };
  const stallMat = material(kit, 1.0), satayMat = food ? material(food, 1.4) : null;
  undo.push(() => sm.dispose());

  const sv = surveySquare(t, mk, next.bufs);
  next.bufs = [];
  const roads = ctx.world.services.get('roads') as { surfaceAt?(x: number, z: number, y?: number): { y: number } | null } | undefined;
  const base = t.pointAt(0, 2060).y;
  const ground = (x: number, z: number) => { const h = roads?.surfaceAt?.(x, z, base); return h && Math.abs(h.y - base) < 0.6 ? h.y + 0.02 : base; };

  // The barriers this market replaces, kept for dev captures.
  const dress = race.root.getObjectByName(mk.owner)?.getObjectByName('dress-facade') as THREE.Mesh | undefined;
  const stock = next.stock.length && dress ? mesh(mergeBufs(next.stock).geometry(), dress.material as THREE.Material, 'stock', true) : null;
  if (stock) stock.receiveShadow = true;

  const sets = new Map<Variant, Part[]>(), stats: Record<string, unknown> = {};
  const want = (ctx.params.raw.get('it.chinatown-e.set') ?? '').split(',').filter((v): v is Variant => VARIANTS.includes(v as Variant));
  const part = (plot: Plot, m: THREE.Material, name: string): Part => {
    const me = mesh(plot.pen.g.b.geometry(), m, name, hi); me.receiveShadow = true;
    // A separate blended draw costs about a millisecond on the cheaper tier.
    const sg = hi ? shadeGeometry(plot.pen.shades) : null, shade = sg && mesh(sg, sm, `${name}-shade`, false);
    if (shade) shade.renderOrder = 2;
    return { mesh: me, shade, plot };
  };
  for (const v of mode === 'dev' ? (want.length ? want : VARIANTS) : [mode]) {
    const parts = [part(laySquare(sv, mk, kit.rects, v, hi), stallMat, `square-${v}`)];
    if (food && satayMat) parts.push(part(layApproach(t, food.rects, v, hi, ground), satayMat, `satay-${v}`));
    stats[v] = parts.map((p) => ({ tris: p.plot.pen.g.b.tris, people: p.plot.pen.people.length, slots: p.plot.slots.length, ...p.plot.pen.count }));
    sets.set(v, parts);
  }
  race.root.add(root);

  const NEAR = 130, FAR = hi ? 600 : 340;
  let cur: Variant | null = null;
  const update = (cam: THREE.Camera) => {
    for (const [v, parts] of sets) for (const k of parts) {
      const b = k.mesh.geometry.boundingSphere!, d = b.center.distanceTo(cam.position) - b.radius;
      k.mesh.visible = v === cur && d < FAR;
      if (k.shade) k.shade.visible = v === cur && d < NEAR;
    }
  };

  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  const traffic = ctx.services.get('traffic') as TrafficService | undefined;
  let peopled: Variant | null = null, off: (() => void)[] = [], housing: Peopled | null = null;
  const people = (v: Variant | null) => {
    if (v === peopled) return;
    peopled = v;
    for (const f of off.splice(0).reverse()) f();
    housing = null;
    const parts = v ? sets.get(v) : undefined;
    if (!parts) return;
    const plots = parts.map((p) => p.plot);
    // Keep traffic off the closed street. An exclusion mask would make the roads layer rebuild.
    for (const p of plots) for (const ring of p.closed) if (traffic) off.push(traffic.suppress(SYSTEM, { ring, minY: base - 3, maxY: base + 8 }));
    if (!crowds) return;
    housing = peopleStalls(crowds, SYSTEM, plots);
    if (housing) off.push(housing.off);
  };
  let hold = false;
  const show = (v: string) => {
    const to = v === '0' ? null : VARIANTS.includes(v as Variant) ? (v as Variant) : DEFAULT;
    if (!hold) people(to);
    cur = to;
    if (stock) stock.visible = !cur;
    update(ctx.camera);
    const parts = cur ? sets.get(cur) ?? [] : [];
    return { v: cur, tris: parts.reduce((n, k) => n + (k.mesh.visible ? k.mesh.geometry.index!.count / 3 : 0), 0), moved: housing?.moved ?? 0, lost: housing?.lost ?? 0 };
  };
  show(mode === 'dev' ? DEFAULT : mode);
  return {
    root, update, show, stall: stallMat.userData.fit, satay: satayMat?.userData.fit ?? null,
    get hold() { return hold; }, set hold(h) { hold = h; },
    folk(on) { housing?.show(on); },
    stats: { mode, kb: Math.round((food?.bytes ?? 0) / 1024), buildMs: Math.round(performance.now() - t0), ...stats },
    dispose() {
      people(null); off = [];
      root.removeFromParent();
      for (const f of undo.splice(0).reverse()) f();
    },
  };
}
