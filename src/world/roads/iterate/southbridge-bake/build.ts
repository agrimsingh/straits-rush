// Places the baked furniture inside the South Bridge and Robinson stretches, which hand over the pieces it replaces.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import type { CrowdSpot } from '../../../crowds/api';
import type { V } from '../../../lookdev/stretch/dress/geo';
import { Cutter } from '../../../lookdev/stretch/dress/road';
import type { Site } from '../../../lookdev/stretch/dress/site';
import { FX, FZ, across, along, kerbL, kerbR, xz } from '../../../lookdev/stretches/southbridge/frame';
import { bakedMaterial, leafMaterial, leafSheet } from '../cecil-bake/material';
import { LEAVES, merge, readPack, type Frame, type Pack, type Placement } from '../cecil-bake/pack';
import { DUSK, SURF } from '../cecil-fit/shade';
import { PACK, bakeVariant, type Variant } from './flag';
import { ARCH, BEDS, DRIVE, FAR_SIGNALS, ROBINSON, ROOM, SOUTHBRIDGE, STOP_A, STOP_B, STOP_B_LEN, TAXI, edgeAt, type Edge } from './layout';
import { signSheet } from './signs';

export interface Kit { variant: Variant; edge(s: number, side: number): Edge; pack: Pack; mat: THREE.Material; leaf: THREE.Material | null; users: number; free(): void }
let shared: Promise<Kit | null> | null = null;

async function load(variant: Variant): Promise<Kit | null> {
  const [buf, leafBuf] = await Promise.all([assetIO.tryRead(PACK), assetIO.tryRead(LEAVES)]);
  if (!buf) return null;
  const [pack, leaves] = await Promise.all([readPack(buf), leafBuf ? leafSheet(leafBuf) : null]);
  const sheet = signSheet();
  // The same surface code cecil-fit uses, so no shader program is added.
  const mat = bakedMaterial(sheet, { light: 1.0, glow: 0.8, lift: 0.16 }, { id: 'full', surf: SURF, dusk: DUSK.replace('cfK', '0.5') });
  const leaf = leaves ? leafMaterial(leaves, 1.3, 0.6) : null;
  return { variant, edge: (s, side) => edgeAt(variant === 'open', s, side), pack, mat, leaf, users: 0, free() { mat.dispose(); sheet.dispose(); leaf?.dispose(); leaves?.dispose(); } };
}

/** Loads the models when the layer is on. Null leaves the stretch untouched. */
export async function prepare(ctx: WorldContext): Promise<Kit | null> {
  const v = bakeVariant(ctx.params.raw);
  if (!v) return null;
  try {
    shared ??= load(v);
    const k = await shared;
    if (k) k.users++; else shared = null;
    return k;
  } catch (e) { shared = null; console.warn('[southbridge-bake] disabled:', e); return null; }
}

const frameAt = (x: number, y: number, z: number, ax: number, az: number, turn = 0): Frame => {
  const c = Math.cos(turn), s = Math.sin(turn), bx = ax * c - az * s, bz = ax * s + az * c;
  return { x, y, z, ax: bx, az: bz, ox: -bz, oz: bx };
};
const world = (f: Frame, x: number, y: number, z: number): V => [f.x + f.ax * x + f.ox * z, f.y + y, f.z + f.az * x + f.oz * z];
const local = (f: Frame, x: number, z: number): [number, number] => { const dx = x - f.x, dz = z - f.z; return [dx * f.ax + dz * f.az, dx * f.ox + dz * f.oz]; };
/** Heading of someone looking along model (dx, dz). */
const heading = (f: Frame, dx: number, dz: number) => Math.atan2(-(f.ax * dx + f.ox * dz), -(f.az * dx + f.oz * dz));

interface Zone { f: Frame; x0: number; x1: number; z0: number; z1: number }

class Layer {
  placed: Placement[] = [];
  zones: Zone[] = [];
  constructor(readonly kit: Kit, readonly site: Site, readonly name: string) {}
  get open() { return this.kit.variant === 'open'; }

  zone(f: Frame, x0: number, x1: number, z0: number, z1: number) { this.zones.push({ f, x0, x1, z0: Math.min(z0, z1), z1: Math.max(z0, z1) }); }
  put(model: string, f: Frame, o: Partial<Placement> = {}) {
    this.placed.push({ model, frame: f, ...o });
    const [hx, hz, cx = 0] = ROOM[model] ?? [0.5, 0.5];
    this.zone(f, cx - hx, cx + hx, -hz, hz);
  }
  hit(x: number, z: number) { return this.zones.find((q) => { const [u, v] = local(q.f, x, z); return u > q.x0 && u < q.x1 && v > q.z0 && v < q.z1; }); }
  lamp(f: Frame, x: number, y: number, z: number, k = 10, r = 8, hex = 0xfff0e0) { this.site.lamp(world(f, x, y, z), hex, k, r); }
  person(f: Frame, x: number, z: number, dx: number, dz: number, pose: string, seat?: number) {
    const [px, py, pz] = world(f, x, 0, z);
    this.site.people.push({ pos: { x: px, y: py, z: pz }, heading: heading(f, dx, dz), pose, seatHeight: seat, style: 'commuter', pinned: true });
  }

  /** Moves people standing inside a footprint to the nearest free spot along the street, so none are lost. */
  settle(list: CrowdSpot[], ok: (x: number, z: number) => boolean) {
    let moved = 0;
    for (const p of list) {
      const q = this.hit(p.pos.x, p.pos.z); if (!q) continue;
      const [u, v] = local(q.f, p.pos.x, p.pos.z);
      const tries: [number, number][] = [];
      for (let k = 0; k < 12; k++) {
        const d = 0.25 + k * 0.6;
        const near = u - q.x0 < q.x1 - u ? [q.x0 - d, q.x1 + d] : [q.x1 + d, q.x0 - d];
        for (const x of near) tries.push([x, v]);
        if (k < 3) tries.push([u, q.z1 + d], [u, q.z0 - d]);
      }
      for (const [x, z] of tries) {
        const w = world(q.f, x, 0, z);
        if (this.hit(w[0], w[2]) || !ok(w[0], w[2])) continue;
        p.pos = { x: w[0], y: p.pos.y, z: w[2] }; moved++; break;
      }
    }
    return moved;
  }

  /** Adds the merged meshes to the stretch. Returns the per-frame update and the teardown. */
  mount(ctx: WorldContext, root: THREE.Object3D, moved: number, extra?: Baked) {
    const { kit } = this, group = new THREE.Group(); group.name = 'roads-it-southbridge-bake'; group.userData.perfLayer = 'roads';
    const rich = ctx.quality.tier !== 'medium' && ctx.quality.tier !== 'low';
    const live: { near: THREE.Mesh; far: THREE.Mesh; c: THREE.Sphere; reach: number }[] = [];
    let tris = 0;
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, cast: boolean) => {
      const o = new THREE.Mesh(g, m); o.name = 'roads-it-southbridge-bake'; o.matrixAutoUpdate = false; o.receiveShadow = true;
      o.castShadow = cast && !!ctx.quality.shadows; o.userData.shadowCascades = 1; o.userData.noReflection = true;
      group.add(o); return o;
    };
    for (const leaves of [false, true]) {
      const m = leaves ? kit.leaf : kit.mat; if (!m) continue;
      const g = merge(kit.pack, this.placed, '', leaves), f = merge(kit.pack, this.placed, '_far', leaves);
      if (!g || !f) continue;
      tris += g.index!.count / 3;
      live.push({ near: mesh(g, m, rich && !leaves), far: mesh(f, m, false), c: g.boundingSphere!, reach: leaves ? 90 : 140 });
    }
    root.add(group);
    const w = window as unknown as { __sbBake?: Record<string, unknown> };
    (w.__sbBake ??= {})[this.name] = { variant: kit.variant, models: this.placed.length, tris, moved, swap: (on: boolean) => { group.visible = on; } };
    return {
      update() {
        extra?.update();
        for (const l of live) { const d = l.c.center.distanceTo(ctx.camera.position) - l.c.radius; l.near.visible = d < l.reach; l.far.visible = d >= l.reach && d < 600; }
      },
      dispose() { extra?.dispose(); group.removeFromParent(); if (--kit.users <= 0) { kit.free(); shared = null; } },
    };
  }
}

export interface Ground { y(x: number, z: number): number; clear(x: number, z: number): number; solid(x: number, z: number): boolean }
export interface Baked { update(): void; dispose(): void }

/** South Bridge Road. Call once the stretch has laid out its street and spectators. */
export function dressSouthbridge(kit: Kit, ctx: WorldContext, site: Site, root: THREE.Object3D, G: Ground, fans: CrowdSpot[], posts: { a: number; d: number }[]): Baked {
  const L = new Layer(kit, site, 'southbridge'), KH = 0.15, R = site.route;
  const at = (a: number, d: number, turn = 0) => { const [x, z] = xz(a, d); return frameAt(x, G.y(x, z) + KH, z, FX, FZ, turn); };
  const outside = (x: number, z: number) => { const l = R.loc(x, z); return Math.abs(l.offset) - R.edge(l.s, l.offset > 0 ? 1 : -1); };

  // Bus stop 05189.
  const A = frameAt(STOP_A.x, G.y(STOP_A.x, STOP_A.z) + KH, STOP_A.z, STOP_A.ax, STOP_A.az);
  L.placed.push({ model: L.open ? 'stop05189o' : 'stop05189', frame: A, u0: 0 });
  L.zone(A, -1.8, 8.8, -0.6, 1.6);
  for (const x of [0.2, 2.8, 5.4]) L.lamp(A, x, 2.3, 1.0, 16, 7);
  L.person(A, 2.0, 0.3, 0, 1, 'sit', 0.45); L.person(A, 3.2, 0.3, 0, 1, 'sitphone', 0.45);
  L.person(A, 4.5, 0.55, 0.2, 1, 'wait');

  // Taxi stand D16.
  const T = frameAt(TAXI.x, G.y(TAXI.x, TAXI.z) + KH, TAXI.z, TAXI.ax, TAXI.az);
  L.placed.push({ model: 'taxi', frame: T, u0: 0 });
  L.zone(T, 8.6, 18.9, -1.6, 0.5); L.zone(T, 18.6, 27, -1.7, -0.8); L.zone(T, 1.2, 2, -2, -1.1);
  for (const x of [11, 15.5]) L.lamp(T, x, 2.1, -1.0, 12, 7, 0xffe0b8);
  L.person(T, 10.6, -0.4, 0, -1, 'sitphone', 0.45); L.person(T, 13.2, -0.75, 0.6, -1, 'wait'); L.person(T, 16.4, -0.8, 0.3, -1, 'phone');

  // The festival arch takes the place of one lantern row.
  const f = at(ARCH.a, ARCH.d);
  L.placed.push({ model: 'arch', frame: f, u0: 0 });
  L.zone(f, -1, 1, -1, 1); L.zone(f, -1, 1, ARCH.span - 1, ARCH.span + 1);
  L.lamp(f, -1.5, 5.0, ARCH.span / 2, 30, 14, 0xff9070);
  const cutter = new Cutter(), box = new THREE.Box3();
  for (const [a, d] of [[ARCH.row - 3, -2], [ARCH.row + 3, 22], [ARCH.row - 3, 22], [ARCH.row + 3, -2]] as const) { const [x, z] = xz(a, d); box.expandByPoint(new THREE.Vector3(x, 0, z)); }
  box.max.y = 20;
  let done = false, tries = 0;
  const clearRow = {
    update() {
      if (done || tries++ % 20 || tries > 600) return;
      const m = (root.parent ?? ctx.race?.root)?.getObjectByName('light-up') as THREE.Mesh | undefined;
      if (!m) return;
      done = true;
      cutter.cut(m, box, (x, _y, z) => Math.abs(along(x, z) - ARCH.row) < 2);
    },
    dispose() { cutter.restore(); },
  };

  for (const [model, a, side, o, turn = 0] of SOUTHBRIDGE) {
    const k = side > 0 ? kerbL(a) : kerbR(a), big = model.startsWith('arm') || model.startsWith('sig');
    const need = big ? 0.7 : (ROOM[model]?.[1] ?? 0.3) + 0.45;
    let f: Frame | null = null;
    for (let i = 0; i < 8; i++) {
      const d = k - side * (o + i * 0.15), g = at(a, d, turn);
      if (outside(g.x, g.z) < need) continue;
      f = g; break;
    }
    if (!f) continue;
    const d = across(f.x, f.z);
    if (!big && posts.some((p) => Math.abs(p.a - a) < 0.6 && Math.abs(p.d - d) < 0.6)) continue;
    L.put(model, f);
  }

  const ok = (x: number, z: number) => outside(x, z) > 0.8 && !G.solid(x, z);
  const mine = site.people.filter((p) => p.pinned), rest = site.people.filter((p) => !p.pinned);
  const moved = L.settle(fans, ok) + L.settle(rest, ok);
  site.people = [...rest, ...mine];
  return L.mount(ctx, root, moved, clearRow);
}

export interface Dressed { fans: CrowdSpot[]; lines: { species: string; pts: V[] }[]; trunks: V[] }

/** Robinson Road. Call once the stretch has laid out its street and spectators. */
export function dressRobinson(kit: Kit, ctx: WorldContext, site: Site, root: THREE.Object3D, D: Dressed, room: (s: number, side: number) => number): Baked {
  const L = new Layer(kit, site, 'robinson'), R = site.route, KH = 0.2;
  const base = (s: number, side: number) => (side > 0 ? (s < 2014 ? KH : 0) : s < 2018 ? KH : 0);
  const at = (s: number, side: number, e: number, turn = 0) => {
    const p = R.out(s, side, e, base(s, side)), q = R.out(s + 1, side, e);
    const l = Math.hypot(q[0] - p[0], q[2] - p[2]);
    return frameAt(p[0], p[1], p[2], (q[0] - p[0]) / l, (q[2] - p[2]) / l, turn);
  };

  // Bus stop 03071.
  const a = R.out(STOP_B, 1, 0, KH), b = R.out(STOP_B + STOP_B_LEN, 1, 0), len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const B = frameAt(a[0], a[1], a[2], (b[0] - a[0]) / len, (b[2] - a[2]) / len);
  L.placed.push({ model: L.open ? 'stop03071o' : 'stop03071', frame: B, u0: 0 });
  // Spectators keep their place along the front of the canopy.
  const front = L.open ? -1.55 : -0.95;
  const held: CrowdSpot[] = [];
  D.fans = D.fans.filter((p) => {
    const [u, v] = local(B, p.pos.x, p.pos.z);
    if (u < -0.5 || u > STOP_B_LEN + 0.5 || v > 0 || v < -6) return true;
    held.push(p); return false;
  });
  held.forEach((p, i) => {
    const [u] = local(B, p.pos.x, p.pos.z), row = i % 3 === 2 ? 1 : 0;
    const x = Math.min(STOP_B_LEN - (row ? 1.2 : 0.2), Math.max(row ? 1.3 : 0, u + (row ? 0.3 : 0)));
    const w = world(B, x, 0, front - row * 0.75 - ((i * 7) % 5) * 0.04);
    p.pos = { x: w[0], y: p.pos.y, z: w[2] };
  });
  for (const x of [3, 9, 15]) L.lamp(B, x, 2.4, -2.4, 16, 9, 0xf4f4ff);
  // The stretch's own commuters move onto the new benches.
  const old = site.people.filter((p) => { const [u, v] = local(B, p.pos.x, p.pos.z); return u > -3 && u < 16 && v < -1.5 && v > -5; });
  site.people = site.people.filter((p) => !old.includes(p));
  [[3.3, 'sitphone'], [4.4, 'sit'], [9.8, 'sitphone'], [14.0, 'sit']].forEach(([x, pose]) => L.person(B, x as number, -4.0, 0, 1, pose as string, 0.45));
  [[6.0, 'wait'], [11.0, 'phone'], [15.6, 'wait'], [16.4, 'wait']].forEach(([x, pose], i) => L.person(B, x as number, -3.2 - (i % 2) * 0.3, 0.3 - i * 0.2, 1, pose as string));

  // Walled beds in place of the stock hedges.
  D.lines = D.lines.filter((l) => R.loc(l.pts[0]![0], l.pts[0]![2]).s < 1840);
  const edge = (s: number, e: number, h = KH): Frame => { const p = R.out(s, 1, e, h), q = R.out(s + 0.5, 1, e), l = Math.hypot(q[0] - p[0], q[2] - p[2]), ax = (q[0] - p[0]) / l, az = (q[2] - p[2]) / l; return { x: p[0], y: p[1], z: p[2], ax, az, ox: az, oz: -ax }; };
  const lay = (model: string, s0: number, s1: number, e: number, w: number, h = KH) => {
    const n = Math.max(1, Math.round((s1 - s0) / 6)), seg = (s1 - s0) / n;
    for (let i = 0; i < n; i++) { const s = s0 + i * seg; L.placed.push({ model: i % 2 && model === 'run0' ? 'run1' : model, frame: edge(s, e, h), bend: (u) => edge(s + u, e, h), sx: seg / 6, sz: w, u0: s - 1800 }); }
  };
  lay('apron', DRIVE[0], DRIVE[1], 0.2, 1.2, KH - 0.005);
  for (const [model, s0, s1, e, w] of BEDS) {
    lay(model, s0, s1, e, w);
    L.placed.push({ model: 'runcap', frame: edge(s0, e), sz: w }, { model: 'runcap', frame: edge(s1, e), sz: w });
    L.zone(at(s0, 1, e), 0, s1 - s0, 0, -(w + 0.3));
  }
  // Keep the tree that stood in the driveway beside it.
  for (const p of site.plants) {
    const l = R.loc(p.position[0], p.position[2]);
    if (l.offset > 0 && l.s > DRIVE[0] && l.s < DRIVE[1]) p.position = R.out(1998.4, 1, 1.0, KH + 0.3);
    else if (l.offset > 0 && BEDS.some(([, s0, s1]) => l.s > s0 && l.s < s1)) p.position = [p.position[0], p.position[1] + 0.3, p.position[2]];
  }

  for (const [model, s, side, e, turn = 0] of ROBINSON) L.put(model, at(s, side, e, turn));
  const f0 = at(2000, 1, 0);
  for (const [model, x, z] of FAR_SIGNALS) L.put(model, frameAt(x, 4, z, f0.ax, f0.az));

  const ok = (x: number, z: number) => { const l = R.loc(x, z), side = l.offset > 0 ? 1 : -1, e = Math.abs(l.offset) - R.edge(l.s, side); return e > 0.85 && e < room(l.s, side) - 0.3; };
  const moved = L.settle(D.fans, ok) + held.length;
  D.fans.push(...held);
  return L.mount(ctx, root, moved);
}
