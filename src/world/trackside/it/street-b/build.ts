// Replaces the barriers beside chosen street stretches with the temporary race kit.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import { SURVEY } from '../../../lookdev/stretches/merchant/plan';
import { inExit } from '../../../lookdev/stretches/meadows/survey';
import { addClearance, trunksNear } from '../../../vegetation/core/api';
import type { Trackside } from '../../types';
import { itperfOn } from '../itperf/flag';
import { warmUp } from '../itperf/warm';
import { layFixed } from '../streetfix/layout';
import { fixModules } from '../streetfix/modules';
import { openFrom, streetfix } from '../streetfix/plan';
import { merge, type Item, type Kit } from './kit';
import { edgeAt, lay, type Ground, type Shade } from './layout';
import { kitMaterial, shadeMaterial } from './material';
import { SPANS, SYSTEM, handover, type Span, type Variant } from './plan';

export interface Built { root: THREE.Group; stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }

interface EdgeSpec { s: [number, number]; side: number; kerb: string; ground: string; width: number; path?: string; fence?: string; plant?: string; island?: boolean }
interface RoadsLike { surfaceAt(x: number, z: number, y?: number): { y: number; kind: string } | null }

const CHUNK = 50;

export async function buildKit(ctx: WorldContext, race: RaceSession, t: Track, v: Variant, kit: Kit): Promise<Built | null> {
  const plan = SPANS[t.data.id], ts = ctx.services.get('trackside') as Trackside | undefined;
  if (!plan || !ts?.cut) return null;
  const t0 = performance.now(), hi = budgetTier(ctx.quality) !== 'medium';
  const undo: (() => void)[] = [];
  const roads = ctx.world.services.get('roads') as RoadsLike | undefined;
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const cols = [...(ctx.world.colliders ?? [])].filter((c) => c.wallAt && c.id.startsWith('landmark:'));
  const owner = `it:${SYSTEM}`;
  undo.push(() => ctx.exclusions.removeOwner(owner));
  const has = (id: string) => !!race.root.getObjectByName(`lookdev-stretch-${id}`);
  const survey = has('merchant') ? await assetIO.tryJson<{ edges: EdgeSpec[]; cars?: number[][] }>(SURVEY) : null;

  const { material, tune } = kitMaterial(kit.atlas, kit.rects.wear!);
  if (v === 'club') tune.value.set(1.1, 0.85, 0.97, 1);
  if (streetfix.on) Object.assign(kit.modules, fixModules());
  const sm = shadeMaterial();
  undo.push(() => { material.dispose(); sm.dispose(); });
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks'; root.userData.noReflection = true;
  const chunks: { name: string; it: Item[]; near: THREE.Mesh | null; far: THREE.Mesh | null; shade: THREE.Mesh | null; c: THREE.Sphere }[] = [];
  let items = 0, farTris = 0;
  const mesh = (g: THREE.BufferGeometry | null, m: THREE.Material, name: string, cast: boolean) => {
    if (!g) return null;
    const me = new THREE.Mesh(g, m); me.name = `${SYSTEM}-${name}`; me.matrixAutoUpdate = false; me.receiveShadow = m === material;
    me.castShadow = cast && !!ctx.quality.shadows; me.userData.noReflection = true; me.userData.shadowCascades = hi ? 3 : 2;
    root.add(me); return me;
  };

  for (const span of plan.spans) {
    if (span.owner !== 'kit' && !has(span.owner)) continue;
    const s1 = Math.min(span.s1, t.data.length - 0.01), sp: Span = { ...span, s1 }, open = openFrom(sp) !== null;
    const box = new THREE.Box3();
    for (let s = sp.s0; s <= s1 + 4; s += 5) { const p = t.pointAt(0, Math.min(s, s1)); box.expandByPoint(new THREE.Vector3(p.x, p.y, p.z)); }
    box.expandByScalar(28);
    const mid = box.getCenter(new THREE.Vector3()), rad = box.getSize(new THREE.Vector3()).length() / 2;
    const y0 = t.pointAt(0, (sp.s0 + s1) / 2).y;
    const out = (s: number, side: number, e: number) => t.pointAt(0, s, side * (edgeAt(t, s, side) + e));
    const loc = (x: number, y: number, z: number, hint?: number) => {
      const l = t.locateOn(0, x, y, z, hint), side = l.offset > 0 ? 1 : -1;
      return { s: l.s, side, e: Math.abs(l.offset) - edgeAt(t, l.s, side), y: l.y };
    };

    // Obstacles.
    const taken: [number, number, number][] = trunksNear(mid.x, mid.z, rad).filter((q) => Math.abs(q.y - y0) < 5).map((q) => [q.x, q.z, q.radius + 0.2]);
    const lamps: [number, number][] = [];
    if (sp.owner === 'kit') for (const f of ts.footprints ?? []) if (f.kind === 'lamp' && f.x > box.min.x && f.x < box.max.x && f.z > box.min.z && f.z < box.max.z) { lamps.push([f.x, f.z]); taken.push([f.x, f.z, 0.4]); }
    if (sp.owner !== 'kit') taken.push(...handover.taken);
    if (sp.owner === 'merchant') for (const c of survey?.cars ?? []) taken.push([c[0]!, c[1]!, 2.6]);

    // Spectators already standing beside this stretch, as the nearest distance per 2 m cell.
    const cells = new Map<number, number>(), key = (s: number, side: number) => Math.floor(s / 2) * 2 + (side > 0 ? 1 : 0);
    const mark = (s: number, side: number, e: number) => { for (let d = -2; d <= 2; d += 2) { const k = key(s + d, side); cells.set(k, Math.min(cells.get(k) ?? Infinity, e)); } };
    const stands = ts.spectators.filter((a) => a.kind === 'stand');
    if (sp.owner !== 'merchant') for (const a of ts.spectators) {
      if (a.s1 < sp.s0 - 5 || a.s0 > s1 + 5) continue;
      for (const r of a.rows) {
        const p = r.points[0]!, q = r.points[r.points.length - 1]!;
        const A = loc(p.x, p.y, p.z, a.s0), B = loc(q.x, q.y, q.z, a.s1);
        for (let s = Math.min(A.s, B.s); s <= Math.max(A.s, B.s) + 1; s += 2) mark(s, a.side, Math.min(A.e, B.e));
      }
    }
    if (sp.owner !== 'kit') for (const f of handover.fans) {
      const l = loc(f.pos.x, f.pos.y, f.pos.z);
      if (l.s > sp.s0 - 5 && l.s < s1 + 5 && l.e < 8) mark(l.s, l.side, l.e);
    }
    const known = (s: number, side: number) => cells.get(key(s, side)) ?? Infinity;

    const spec = (s: number, side: number) => survey?.edges.find((q) => q.side === side && s >= q.s[0] && s <= q.s[1]);
    const solid = (x: number, y: number, z: number) => {
      const b = blds?.buildingAt(x, z, y + 1);
      if (b && !b.excluded) return true;
      if (sp.owner !== 'merchant' && ts.site?.inBuilding?.(x, z, 0)) return true;
      if (sp.owner !== 'merchant' && (ts.site?.waterAt?.(x, z) ?? null) !== null) return true;
      if (sp.owner === 'meadows' && inExit(x, z, 1)) return true;
      return cols.some((c) => !!c.wallAt!({ x, y: y + 1, z }, 0.3));
    };
    const roomC = new Map<number, number>();
    const walls = t.data.walls.filter((w) => w.path === 0 && !w.invisible && !w.rideable);
    const G: Ground = {
      room(s, side) {
        const k = key(s, side); let d = roomC.get(k);
        if (d !== undefined) return d;
        d = 8;
        if (sp.owner === 'merchant') {
          const q = spec(s, side);
          d = q ? q.width + (q.path ? 1.8 : 0) : 1;
          if (q?.fence === 'green' || q?.island) d = 0.5;
          else if (q?.fence) d = 1.0;
          else if (q?.ground === 'asphalt') d = 6;
          if (side > 0 && s > 808 && s < 834) d = 0.5;
        }
        for (let e = 0.5; e < d; e += 0.5) {
          const p = out(s, side, e);
          if (solid(p.x, p.y, p.z) || (e > 1.5 && t.locate(p.x, p.y, p.z).outside < 0.3)) { d = e - 0.5; break; }
        }
        roomC.set(k, d); return d;
      },
      dy(s, side, e) {
        if (sp.owner === 'merchant') { const q = spec(s, side); return q && q.kerb !== 'none' ? 0.16 : 0.01; }
        const p = out(s, side, Math.max(0, e)), h = roads?.surfaceAt(p.x, p.z, p.y);
        const y = h ? h.y : ctx.world.groundHeight(p.x, p.z);
        return Math.abs(y - p.y) < 0.4 ? Math.max(-0.1, y - p.y) : 0;
      },
      crowd: known,
      free: (x, z, r) => !taken.some(([a, b, c]) => (a - x) ** 2 + (b - z) ** 2 < (c + r) ** 2),
      walled: (s, side) => walls.some((w) => w.side === side && s >= w.s0 && s <= w.s1),
    };

    // Retire the kit's barriers, signs and small fixtures. Lamp posts, kerbs and paint stay.
    if (sp.owner === 'kit') {
      const near = new Map<number, number>(), cell = (x: number, z: number) => Math.floor(x / 8) * 8192 + Math.floor(z / 8);
      for (let s = sp.s0 - 8; s <= s1 + 8; s += 4) {
        const q = Math.max(0, Math.min(t.data.length - 0.01, s)), p = t.pointAt(0, q), R = 4;
        for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
          const cx = (Math.floor(p.x / 8) + i + 0.5) * 8, cz = (Math.floor(p.z / 8) + j + 0.5) * 8, k = cell(cx, cz), o = near.get(k);
          if (o === undefined) { near.set(k, q); continue; }
          const w = t.pointAt(0, o);
          if (Math.hypot(p.x - cx, p.z - cz) < Math.hypot(w.x - cx, w.z - cz)) near.set(k, q);
        }
      }
      const within = (x: number, y: number, z: number) => {
        const h = near.get(cell(x, z)); if (h === undefined) return null;
        const l = loc(x, y, z, h);
        return l.s > sp.s0 && l.s < s1 && y > l.y - 1.5 && y < l.y + 12 ? l : null;
      };
      const atStand = (s: number, side: number) => stands.some((a) => a.side === side && s > a.s0 - 3 && s < a.s1 + 3);
      // Overhead gantries of the kit stay, legs included.
      const over: number[] = [];
      if (sp.lined) for (const o of ts.layers.solid ?? []) {
        const g = (o as THREE.Mesh).geometry, A = g?.attributes.position;
        if (!A || !g.boundingBox?.intersectsBox(box)) continue;
        for (let i = 0; i < A.count; i += 3) {
          const y = A.getY(i); if (y < y0 + 4.5 || y > y0 + 11) continue;
          const l = within(A.getX(i), y, A.getZ(i));
          if (l && l.e < -5 && !over.some((q) => Math.abs(q - l.s) < 6)) over.push(l.s);
        }
      }
      for (const q of over) for (const side of [1, -1]) { const p = out(q, side, 1.5); taken.push([p.x, p.z, 2.5]); }
      const shut = (ts.edgeCover?.closures ?? []).filter((c) => { const l = loc(c.x, y0, c.z); return l.s > sp.s0 && l.s < s1 && l.e < 10; });
      undo.push(ts.cut({
        layers: ['solid', 'detail', 'sign', 'fence', 'fx'], box,
        hit: (x, y, z) => {
          const l = within(x, y, z);
          if (!l || l.e < -0.7 || y > l.y + 6.5) return false;
          if (l.e > 6 && !(l.e < 14 && shut.some((c) => (c.x - x) ** 2 + (c.z - z) ** 2 < 100))) return false;
          if (l.e < -0.1 && y < l.y + 0.3) return false;
          if (l.e > 1.6 && atStand(l.s, l.side)) return false;
          if (l.e > 0.2 && over.some((q) => Math.abs(q - l.s) < 3.5)) return false;
          return !lamps.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 0.5);
        },
      }));
      // Old contact shade beside the edge.
      undo.push(ts.cut({ layers: ['decal'], box, hit: (x, y, z) => { const l = within(x, y, z); return !!l && l.e > 0.05 && l.e < 5; } }));
      for (const side of [1, -1]) {
        const path: [number, number][] = [], n = Math.ceil((s1 - sp.s0) / 6);
        for (let i = 0; i <= n; i++) { const p = out(sp.s0 + ((s1 - sp.s0) * i) / n, side, 1.0); path.push([p.x, p.z]); }
        // Open edges leave the planting beside them standing.
        const line: [number, number][] = open ? path.map((_, i) => { const p = out(sp.s0 + ((s1 - sp.s0) * i) / n, side, 0.3); return [p.x, p.z]; }) : path;
        const c = addClearance({ corridor: line, halfWidth: open ? 0.6 : 1.1, affects: 'understory', clearGrass: false, margin: 0 }); undo.push(() => c.remove());
        ctx.exclusions.addMask(owner, { corridor: { path, halfWidth: 1.3 }, minY: y0 - 1.5, maxY: y0 + 3, appliesTo: ['furniture'] });
        // The barrier line closes side streets itself, so the edge visuals add no second closure behind it.
        const posts = ts.edgeCover?.posts;
        if (posts) {
          const mine: { x: number; y: number; z: number; r: number; sign: boolean }[] = [];
          for (let s = sp.s0; s <= s1; s += 5) { const p = out(s, side, 2.5); mine.push({ x: p.x, y: p.y, z: p.z, r: 0.1, sign: true }); }
          posts.push(...mine);
          undo.push(() => { for (const m of mine) { const i = posts.indexOf(m); if (i >= 0) posts.splice(i, 1); } });
        }
      }
    }

    const held = sp.owner === 'merchant' ? handover.stands : [], old = () => lay(t, sp, v, kit.modules, G, plan.banner, held);
    const L = open ? layFixed(t, sp, kit.modules, G, plan.banner, held, old) : old();
    items += L.items.length;
    handover.placed.push(...L.items);
    const bins = new Map<number, { it: Item[]; sh: Shade[] }>();
    const bin = (s: number) => { const k = Math.floor((s - sp.s0) / CHUNK); let b = bins.get(k); if (!b) bins.set(k, (b = { it: [], sh: [] })); return b; };
    for (const it of L.items) bin(it.at).it.push(it);
    for (const sh of L.shades) { const p = sh.pts[sh.pts.length >> 1]!; bin(loc(p[0], p[1], p[2]).s).sh.push(sh); }
    for (const [k, b] of bins) {
      const g1 = merge(kit, b.it, 1);
      if (!g1) continue;
      farTris += g1.index!.count / 3;
      const shade = mesh(shadeGeometry(b.sh), sm, `${sp.id}-${k}-shade`, false);
      if (shade) shade.renderOrder = 2;
      chunks.push({ name: `${sp.id}-${k}`, it: b.it, near: null, far: mesh(g1, material, `${sp.id}-${k}-far`, hi), shade, c: g1.boundingSphere!.clone() });
    }
  }
  race.root.add(root);

  const NEAR = hi ? 90 : 40, FAR = hi ? 600 : 360;
  const drop = (m: THREE.Mesh | null) => { if (m) { m.removeFromParent(); m.geometry.dispose(); } };
  const update = (cam: THREE.Camera) => {
    tune.value.w = 1 / Math.max(0.2, env.baseExposure);
    let budget = ctx.params.manual ? Infinity : 1;
    for (const c of chunks) {
      const d = c.c.center.distanceTo(cam.position) - c.c.radius * 0.6;
      // Detailed chunks are merged shortly before they come into range and released well behind.
      if (!c.near && d < NEAR + 50 && (budget-- > 0 || d < 0)) c.near = mesh(merge(kit, c.it, 0), material, c.name, true);
      else if (c.near && d > NEAR + 160) { drop(c.near); c.near = null; }
      const n = d < NEAR && !!c.near;
      if (c.near) c.near.visible = n;
      if (c.far) c.far.visible = !n && d < FAR;
      if (c.shade) c.shade.visible = d < NEAR + 40;
    }
  };
  update(ctx.camera);
  const swap = (c: (typeof chunks)[number], it: Item[]) => {
    drop(c.near); drop(c.far); c.it = it; c.near = null; c.far = mesh(merge(kit, it, 1), material, `${c.name}-far`, hi);
  };
  const hide = (gone: (it: Item & { at: number }) => boolean) => {
    const was: [(typeof chunks)[number], Item[]][] = [];
    for (const c of chunks) { const it = c.it.filter((q) => !gone(q as Item & { at: number })); if (it.length < c.it.length) { was.push([c, c.it]); swap(c, it); } }
    return () => { if (handover.hide === hide) for (const [c, it] of was) swap(c, it); };
  };
  handover.hide = hide; undo.push(() => { if (handover.hide === hide) handover.hide = null; });
  // Other layers may hide every chunk near the start, which would leave the first upload of the atlas to the drive.
  if (itperfOn(ctx.params.raw) && !ctx.params.manual && (ctx.renderer as { isWebGLRenderer?: boolean }).isWebGLRenderer) {
    ctx.renderer.initTexture(kit.atlas);
    const stand = new THREE.Group(), far = chunks.find((c) => c.far)?.far, shade = chunks.find((c) => c.shade)?.shade;
    for (const o of [far, shade]) if (o) { const s = new THREE.Mesh(o.geometry, o.material); s.name = o.name; s.receiveShadow = o.receiveShadow; stand.add(s); }
    void warmUp(ctx, stand, undefined, undefined, 8000);
  }
  return {
    root, update,
    stats: { variant: v, items, chunks: chunks.length, farTris, kb: Math.round(kit.bytes / 1024), buildMs: Math.round(performance.now() - t0), tune: tune.value },
    dispose() { root.removeFromParent(); for (const c of chunks) { drop(c.near); drop(c.far); drop(c.shade); } for (const f of undo.splice(0).reverse()) f(); },
  };
}

function shadeGeometry(list: Shade[]): THREE.BufferGeometry | null {
  const P: number[] = [], A: number[] = [], I: number[] = [];
  for (const { pts, nrm, hw, a, round } of list) {
    const base = P.length / 3, n = pts.length;
    pts.forEach((p, i) => {
      const [nx, nz] = nrm[i]!, along = round ? i - 1 : 0, k = !round && (i === 0 || i === n - 1) ? a * 0.6 : a;
      for (const s of [-1, 1]) { P.push(p[0] + nx * hw * s, p[1] + 0.04, p[2] + nz * hw * s); A.push(s, along, k); }
      if (i) { const q = base + i * 2; I.push(q - 2, q - 1, q, q - 1, q + 1, q); }
    });
  }
  if (!I.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('kSh', new THREE.Float32BufferAttribute(A, 3));
  g.setIndex(I); g.computeBoundingSphere();
  return g;
}
