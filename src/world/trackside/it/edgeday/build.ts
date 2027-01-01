// Replaces the race edges of the opening kilometre of skyline-glide.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import { trackOf } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import { trunksNear } from '../../../vegetation/core/api';
import type { Trackside } from '../../types';
import { kitMaterial, shadeMaterial } from '../street-b/material';
import { SYSTEM as SET, variantOf as setsOf } from '../corners/plan';
import { SYSTEM as KIT, handover } from '../street-b/plan';
import { WEAR, cell, type Pic } from './mesh';
import { ASSET, BOARDS, PLANS, S0, S1, SETS, SYSTEM, WALLS, crowdAt, type Kind, type Side, type Stretch, type Variant } from './plan';
import { Course, Strip, impacts } from './survey';
import { Works, arrow, fenceOff, marker, one, type Cue, type Unit } from './works';

export interface Live { root: THREE.Group; stats: Record<string, unknown>; tune: THREE.Vector4; set(v: string | null): void; update(): void; dispose(): void }
interface RoadsLike { surfaceAt(x: number, z: number, y?: number): { y: number; kind: string } | null }
interface Part { near: THREE.Mesh; far: THREE.Mesh; shade: THREE.Mesh | null; fence: THREE.Mesh | null; box: THREE.Box3 }
interface Built { root: THREE.Group; parts: Part[]; stats: Record<string, unknown> }

/** Where the temporary kit's own span ends and the meadow's begins. */
const KIT0 = 70, KIT1 = 970;

async function loadAtlas(aniso: number) {
  const buf = await assetIO.tryRead(ASSET);
  if (!buf) return null;
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(bmp);
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  return { t, dispose() { t.dispose(); bmp.close(); } };
}

export async function build(ctx: WorldContext, race: RaceSession, variant: string): Promise<Live | null> {
  const t = trackOf(race.track), ts = ctx.services.get('trackside') as Trackside | undefined, kit = handover.kit;
  const host = race.root.getObjectByName(KIT);
  // The kit has cleared the stretch; without it the earlier edges stay.
  if (!t || !ts?.cut || !kit || !host) return null;
  const hi = budgetTier(ctx.quality) !== 'medium';
  const atlas = await loadAtlas(hi ? 8 : 4);
  if (!atlas) return null;
  const { material, tune } = kitMaterial(atlas.t, WEAR);
  tune.value.set(1, 0.95, 1.06, 1);
  const sm = shadeMaterial();
  let wire: THREE.Mesh | null = null;
  for (const o of ts.layers.fence ?? []) if ((o as THREE.Mesh).isMesh) { wire = o as THREE.Mesh; break; }

  const t0 = performance.now();
  const C = new Course(t, S0, S1), LEN = S1 + 20;
  const roads = ctx.world.services.get('roads') as RoadsLike | undefined;
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const cols = [...(ctx.world.colliders ?? [])].filter((c) => c.wallAt && c.id.startsWith('landmark:'));
  const mid = C.box.getCenter(new THREE.Vector3()), rad = C.box.getSize(new THREE.Vector3()).length() / 2;

  // ---- survey of what stands beside the edge
  /** Clear depth behind the edge. */
  const room = new Strip(LEN, 6), lift = new Strip(LEN), fans = new Strip(LEN, 9);
  const block = (x: number, y: number, z: number, r: number) => {
    const h = C.loc(x, y, z, 6); if (!h || h.e < -1 || h.e > 8) return;
    for (let k = -Math.ceil(r); k <= Math.ceil(r); k++) room.min(h.s + k, h.side, Math.max(0, h.e - r));
  };
  const lamps: [number, number][] = [];
  for (const f of ts.footprints ?? []) if (f.kind === 'lamp') { lamps.push([f.x, f.z]); block(f.x, 4, f.z, 0.4); }
  for (const q of trunksNear(mid.x, mid.z, rad)) if (Math.abs(q.y - 4) < 5) block(q.x, q.y, q.z, q.radius + 0.2);
  for (const [x, z, r] of handover.taken) block(x, 4, z, r);
  for (const f of handover.fans) { const h = C.loc(f.pos.x, f.pos.y, f.pos.z, 6); if (h && h.e > 0) for (let k = -1; k <= 1; k++) fans.min(h.s + k, h.side, h.e); }
  // Overhead gantries of the kit keep their legs.
  const over: number[] = [];
  for (const o of (ts.layers.solid ?? []) as THREE.Mesh[]) {
    const g = o.geometry, A = g?.attributes.position;
    if (!A) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    if (!g.boundingBox!.intersectsBox(C.box)) continue;
    for (let i = 0; i < A.count; i += 3) {
      const y = A.getY(i); if (y < 9 || y > 15) continue;
      const h = C.loc(A.getX(i), y, A.getZ(i));
      if (h && h.e < -5 && h.h > 5 && !over.some((q) => Math.abs(q - h.s) < 6)) over.push(h.s);
    }
  }
  const atGantry = (s: number, r = 4) => over.some((q) => Math.abs(q - s) < r);
  for (const side of [1, -1]) for (let s = S0; s <= S1; s += 2) {
    let d = 6;
    for (let e = 1; e <= 5; e += 1) {
      const [x, y, z] = C.out(s, side, e), b = blds?.buildingAt(x, z, y + 1);
      if ((b && !b.excluded) || ts.site?.inBuilding?.(x, z, 0) || cols.some((c) => !!c.wallAt!({ x, y: y + 1, z }, 0.3))) { d = e - 1; break; }
    }
    const [x, y, z] = C.out(s, side, 0.3), h = roads?.surfaceAt(x, z, y), gy = h ? h.y : ctx.world.groundHeight(x, z);
    const dy = Math.abs(gy - y) < 0.4 ? Math.max(-0.05, Math.min(0.15, gy - y)) : 0;
    for (const q of [s, s + 1]) { room.min(q, side, d); lift.set(q, side, dy); }
  }
  const dyAt = (s: number, side: number) => (lift.get(s - 2, side) + lift.get(s, side) * 2 + lift.get(s + 2, side)) / 4;
  const E = impacts(t, C);
  const corners = t.data.corners.filter((c) => c.path === 0 && c.turnDeg > 40 && c.s0 < S1 + 60);
  // The set pieces keep clear of the kit's own chevrons, so ours stand in the same places.
  const staged = setsOf(ctx.params.raw) && !ctx.params.without.has(SET) ? corners.filter((c) => SETS.some((s) => s > c.s0 && s < c.s1)) : [];
  const setAt = (s: number, side: number) => staged.some((c) => -c.dir === side && s > c.s0 - 30 && s < c.s1 + 10);
  const marks = handover.placed.filter((it) => it.m === 'chevron' && it.at < S1 - 3);
  const surveyMs = Math.round(performance.now() - t0);

  // ---- retire what stood here
  let undo: (() => void)[] = [];
  const retire = (on: boolean) => {
    for (const f of undo.splice(0).reverse()) f();
    if (!on) return;
    const box = new THREE.Box3();
    for (let s = 0; s <= KIT0 + 4; s += 4) box.expandByPoint(new THREE.Vector3(...C.p(s, 0)));
    box.expandByScalar(16);
    undo.push(ts.cut!({
      layers: ['solid', 'detail', 'sign', 'fence', 'fx'], box,
      hit: (x, y, z) => {
        const h = C.loc(x, y, z, 0.5);
        if (!h || h.s > KIT0 + 1 || h.e < -0.6 || h.e > 1.2 || h.h < -0.3 || h.h > 1.6) return false;
        if (h.e < -0.1 && h.h < 0.3) return false;
        if (h.e > 0.6 && atGantry(h.s, 3)) return false;
        return !lamps.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 0.5);
      },
    }));
    undo.push(ts.cut!({ layers: ['decal'], box, hit: (x, y, z) => { const h = C.loc(x, y, z); return !!h && h.s < KIT0 + 1 && h.e > 0.05 && h.e < 2; } }));
  };
  // The kit's chunks stay in the scene, so planting laid out around them keeps its place.
  const hidden = new Set<THREE.Object3D>();
  const hide = (on: boolean) => {
    if (!on) { for (const o of hidden) o.layers.enable(0); hidden.clear(); return; }
    for (const o of host.children) {
      if (hidden.has(o)) continue;
      const m = /^it-street-b-meadows-(\d+)/.exec(o.name);
      if (!o.name.startsWith(`${KIT}-shenton-`) && !(m && KIT1 + Number(m[1]) * 50 < S1)) continue;
      o.layers.disable(0); hidden.add(o);
    }
  };

  // ---- layout
  const make = (v: Variant): Built => {
    const t1 = performance.now(), look = PLANS[v], plan = look.plan;
    const W = new Works(C, dyAt, kit.modules);
    const at = (s: number): Stretch => plan.find((p) => s < p.s1) ?? plan[plan.length - 1]!;
    const sideOf = (s: number, sd: number): Side => (sd > 0 ? at(s).L : at(s).R);
    const count: Record<string, number> = {};
    const back = new Strip(LEN), fenced = new Strip(LEN), fenceAt = new Strip(LEN);
    let peak = 0;
    for (let s = 0; s < S1; s++) for (const sd of [1, -1]) peak = Math.max(peak, E.get(s, sd));
    const crowdNear = (s: number, sd: number) => Math.max(crowdAt(s, sd), crowdAt(s - 6, sd), crowdAt(s + 6, sd));

    for (const side of [1, -1]) {
      const cuts = [S0 + 0.5];
      for (let s = cuts[0]!; s < S1 - 0.01;) {
        const k = Math.max(Math.abs(t.sampleAt(0, s).curvature), Math.abs(t.sampleAt(0, s + 4).curvature));
        let step = k > 0.012 ? 1.8 : 3.6;
        if (S1 - s - step < 1.5) step = S1 - s;
        s += step; cuts.push(s);
      }
      // Solid barriers only round the outside of corners.
      const kindAt = (s: number): Kind => {
        const c = corners.find((q) => -q.dir === side && s > q.s0 - look.lead && s < q.s1 + look.tail);
        if (c) {
          if (look.tyres && s < c.s1 && (E.peak(s, side, 8) > peak * 0.15 || (s > c.s0 - 4 && s < c.apex + (c.s1 - c.apex) * 0.3))) return 'tyres';
          return 'wall';
        }
        const k = sideOf(s, side).kind;
        return k !== 'bars' && crowdNear(s, side) >= look.crowd ? 'crowd' : k;
      };
      const U: Unit[] = [];
      for (let i = 0; i < cuts.length - 1; i++) {
        const a = cuts[i]!, b = cuts[i + 1]!;
        U.push({ a, b, side, kind: kindAt((a + b) / 2), i, e: 0.05, deep: 0.6, skin: 8, col: 0xbcbab4, fence: 0 });
      }
      for (let i = 0; i < U.length;) {
        let j = i; while (j < U.length && U[j]!.kind === U[i]!.kind) j++;
        if (U[j - 1]!.b - U[i]!.a < 9 && (i > 0 || j < U.length)) { const k = i > 0 ? U[i - 1]!.kind : U[j]!.kind; for (let q = i; q < j; q++) U[q]!.kind = k; }
        i = j;
      }
      let left = 0, pic: Pic | undefined, grp = side > 0 ? 0 : 1, bi = side > 0 ? 0 : 3, owed = 0.6, runStart = 0;
      for (let i = 0; i < U.length;) {
        const u = U[i]!, m = (u.a + u.b) / 2, sd = sideOf(m, side), len = u.b - u.a;
        const solid = u.kind === 'wall' || u.kind === 'tyres';
        const pair = len < 3 && U[i + 1] && U[i + 1]!.b - U[i + 1]!.a < 3 && U[i + 1]!.kind === u.kind ? 2 : 1;
        const fresh = i === 0 || U[i - 1]!.kind !== u.kind;
        if (fresh) runStart = u.a;
        if (solid && (left <= 0 || fresh)) {
          grp++;
          owed += u.kind === 'tyres' ? look.cover * 0.6 : look.cover;
          pic = undefined; left = 2;
          if (owed >= 0.75) { owed -= 1; pic = cell(BOARDS[bi++ % BOARDS.length]!); left = 3; }
          if (u.kind === 'tyres') left = 2;
        }
        left--;
        for (let q = 0; q < pair; q++) {
          const w = U[i + q]!, wm = (w.a + w.b) / 2, pick = Math.floor(w.a * 0.37) * 7 + (w.i % 3);
          if (!solid) {
            w.skin = sd.skins[pick % sd.skins.length]!; w.col = w.kind === 'crowd' ? 0xffffff : sd.col; w.top = sd.top;
            w.deep = w.kind === 'crowd' ? 0.6 : w.kind === 'bars' ? 0.32 : 0.4; w.e = 0.1;
            continue;
          }
          w.pic = len < 3 && pair === 1 ? undefined : pic;
          if (pair === 2) { const h = side > 0 ? q : 1 - q; w.u0 = h * 0.5; w.u1 = h * 0.5 + 0.5; }
          const blk = Math.floor((w.a - runStart) / 8);
          [w.skin, w.col] = WALLS[pick % WALLS.length]!;
          const free = Math.min(room.low(wm, side, 2), fans.low(wm, side, 2) - 0.3);
          if (w.kind === 'tyres') {
            w.deep = free > 1.6 && !atGantry(wm) ? 1.36 : 0.72;
            w.belt = !!w.pic || grp % 3 !== 0;
            if (w.belt) { w.skin = blk % 3 ? 17 : 18; w.col = 0xb4b2ac; }
            else w.col = Math.floor((w.a - runStart) / 3.6) % 2 ? 0xc0beb7 : 0x96463c;
          }
          if (!atGantry(wm, 5) && !setAt(wm, side) && (w.kind === 'wall' || free > w.deep + 0.3)) w.fence = look.fence;
        }
        i += pair;
      }
      // Close short gaps in the fence and drop stubs.
      for (const val of [0, 1]) for (let i = 0; i < U.length;) {
        let j = i; const f = U[i]!.fence > 0 ? 1 : 0; while (j < U.length && (U[j]!.fence > 0 ? 1 : 0) === f) j++;
        const l = U[j - 1]!.b - U[i]!.a;
        const solid = U.slice(i, j).every((q) => q.kind === 'wall' || q.kind === 'tyres');
        if (f === val && l < (val ? 16 : 14) && (val || (solid && i > 0 && j < U.length && !atGantry((U[i]!.a + U[j - 1]!.b) / 2, 12))))
          for (let q = i; q < j; q++) U[q]!.fence = val ? 0 : U[i - 1]!.fence;
        i = j;
      }
      // Along the cue boards the fence stands back from the wall, so the boards hang clear in front of it.
      if (!look.single) {
        const mine = marks.filter((q) => C.loc(q.x, q.y, q.z)?.side === side).map((q) => q.at);
        const sb = (s: number) => {
          let d = 99; for (const m of mine) d = Math.min(d, Math.abs(m - s));
          const want = 0.15 + 1.75 * Math.max(0, Math.min(1, (14 - d) / 8));
          return Math.max(0.15, Math.min(want, room.low(s, side, 4) - 0.9));
        };
        for (const u of U) if (u.fence > 0) u.setback = [sb(u.a), sb(u.b)];
      }
      U.forEach((u, i) => {
        const P = U[i - 1], N = U[i + 1];
        u.first = !P || P.kind !== u.kind || P.deep !== u.deep; u.last = !N || N.kind !== u.kind || N.deep !== u.deep;
        u.f0 = !P || !P.fence || u.first; u.f1 = !N || !N.fence || u.last;
        if (u.kind === 'wall' && u.first && u.b - u.a > 3) { u.mark = 'gate'; u.pic = undefined; }
        else if (i % 11 === 4) u.mark = 'plate';
        count[u.kind] = (count[u.kind] ?? 0) + Math.round(u.b - u.a);
        if (u.fence) count.fence = (count.fence ?? 0) + Math.round(u.b - u.a);
        for (let s = Math.floor(u.a); s <= u.b; s++) { back.set(s, side, u.e + u.deep); fenced.set(s, side, u.fence); fenceAt.set(s, side, fenceOff(u) + (fenceOff(u, 1) - fenceOff(u)) * Math.min(1, Math.max(0, (s - u.a) / (u.b - u.a)))); }
        W.unit(u);
      });
    }

    // ---- cues
    const cues: Cue[] = [];
    for (const c of corners) {
      const side = -c.dir;
      if (look.single && !staged.includes(c)) for (let s = c.s0 + 4; s < c.s1 - 3; s += 8) {
        if (s > S1 - 3 || atGantry(s, 6)) continue;
        const w = 1.0, h = 1.2, pic = one(c.dir);
        if (fenced.low(s, side, 2) > 0) cues.push({ s, side, pic, w, h, y: 1.55, turn: 0.6, e: fenceAt.get(s, side) - 0.12, hung: true });
        else cues.push({ s, side, pic, w, h, y: 1.3, turn: 1, e: Math.min(Math.max(1.5, back.get(s, side) + 0.5), Math.max(1.2, room.get(s, side) - 0.5)) });
      }
      else for (const q of marks) {
        const s = q.at;
        if (s < c.s0 - 32 || s > c.s1) continue;
        const h = C.loc(q.x, q.y, q.z);
        if (!h || h.side !== side) continue;
        const cue: Cue = { s, side, pic: arrow(c.dir), w: 3.2, h: 1.25, y: 1.35, turn: 1, e: h.e };
        if (staged.includes(c)) cue.fixed = true;
        else if (fenced.peak(s, side, 2) > 0) {
          // Bracketed to the track face of the fence, turned only as far as keeps it behind the wall face.
          cue.e = fenceAt.low(s, side, 2) - 0.15; cue.hung = true; cue.y = 1.4;
          while (cue.turn > 0.2 && cue.e - 2 * W.reach(s, side, cue.e, cue.turn, cue.w) < 0) cue.turn -= 0.1;
        } else cue.e = Math.min(Math.max(1.9, back.get(s, side) + 0.6), Math.max(1.3, room.get(s, side) - 0.6));
        cues.push(cue);
      }
      for (const [d, i] of [[100, 1], [50, 2]] as const) {
        const s = c.s0 - d;
        if (s < 20 || s > S1 - 3 || atGantry(s, 6) || corners.some((q) => s > q.s0 - 15 && s < q.s1 + 10)) continue;
        if (fenced.low(s, side, 1) > 0) cues.push({ s, side, pic: marker(i), w: 0.85, h: 0.85, y: 1.5, turn: 0.75, e: fenceAt.get(s, side) - 0.12, hung: true });
        else cues.push({ s, side, pic: marker(i), w: 0.9, h: 0.9, y: 1.25, turn: 1, e: 1.3 });
      }
    }
    for (const c of cues) W.cue(c);

    const root = new THREE.Group(); root.name = `${SYSTEM}-${v}`;
    const parts: Part[] = [];
    let tris = 0, far = 0;
    const put = (g: THREE.BufferGeometry, m: THREE.Material, name: string, cast: boolean, recv: boolean) => {
      const o = new THREE.Mesh(g, m); o.name = `${SYSTEM}-${name}`; o.matrixAutoUpdate = false; o.receiveShadow = recv; o.visible = false;
      o.castShadow = cast && !!ctx.quality.shadows; o.userData.noReflection = true; o.userData.shadowCascades = hi ? 3 : 2;
      root.add(o); return o;
    };
    for (const [k, c] of W.chunks) {
      if (!c.near.n) continue;
      tris += c.near.idx.length / 3; far += c.far.idx.length / 3;
      const near = put(c.near.geometry(), material, `${k}`, true, true), fm = put(c.far.geometry(), material, `${k}-far`, hi, true);
      const shade = c.shade.I.length ? put(c.shade.geometry(), sm, `${k}-shade`, false, false) : null;
      if (shade) shade.renderOrder = 2;
      const fence = wire && c.fence.idx.length ? put(c.fence.build(), wire.material as THREE.Material, `${k}-fence`, false, wire.receiveShadow) : null;
      if (fence) { fence.renderOrder = wire!.renderOrder; fence.userData.bake = { exclude: true }; }
      parts.push({ near, far: fm, shade, fence, box: near.geometry.boundingBox! });
    }
    return { root, parts, stats: { variant: v, tris, far, chunks: parts.length, cues: cues.length, sets: staged.length, over: over.map(Math.round), wire: !!wire, peak: +peak.toFixed(1), ...count, surveyMs, ms: Math.round(performance.now() - t1) } };
  };

  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks'; root.userData.noReflection = true;
  race.root.add(root);
  const sets = new Map<string, Built>();
  let cur: Built | null = null;
  const NEAR = hi ? 110 : 60, FAR = hi ? 600 : 380;
  const update = () => {
    if (!cur) return;
    hide(true);
    tune.value.w = 1 / Math.max(0.2, env.baseExposure);
    const c = ctx.camera.position;
    for (const p of cur.parts) {
      const d = p.box.distanceToPoint(c);
      p.near.visible = d < NEAR; p.far.visible = d >= NEAR && d < FAR;
      if (p.shade) p.shade.visible = d < NEAR + 20;
      if (p.fence) { p.fence.visible = d < NEAR + 60; p.fence.material = wire!.material; }
    }
  };
  const live: Live = {
    root, stats: {}, tune: tune.value, update,
    set(v) {
      if (cur) cur.root.visible = false;
      cur = null;
      if (!v || !(v in PLANS)) { retire(false); hide(false); live.stats = { variant: 'off' }; return; }
      let b = sets.get(v);
      if (!b) { b = make(v as Variant); sets.set(v, b); root.add(b.root); }
      cur = b; b.root.visible = true; live.stats = b.stats;
      if (!undo.length) retire(true);
      update();
    },
    dispose() {
      retire(false); hide(false); cur = null;
      for (const b of sets.values()) for (const p of b.parts) for (const o of [p.near, p.far, p.shade, p.fence]) o?.geometry.dispose();
      sets.clear(); root.removeFromParent(); material.dispose(); sm.dispose(); atlas.dispose();
    },
  };
  try { live.set(variant); } catch (e) { live.dispose(); throw e; }
  return live;
}
