import * as THREE from 'three';
import { SR_GLSL, bindSharedUniforms, fogGlsl } from '../../../render/lighting/shared/shader';
import { Style, beacons, buildBlocks, buildLand, buildShips, hash, scatterLights, shipBlocks, shipLights } from './layout';
import type { Block, Budget, FarRow, Light, Roof, Ship, Site } from './layout';
import { routes } from './map';
import { keepRow, refineBlocks } from './refine';
import { blockFrag, blockVert, glowFrag, glowVert, landFrag, landVert, treeFrag, treeVert } from './shaders';

/** Tileable value noise in rgb and sparse points in alpha. */
function noiseTexture(n = 128) {
  const d = new Uint8Array(n * n * 4);
  const layer = (x: number, y: number, per: number, s: number) => {
    const fx = (x / n) * per, fy = (y / n) * per, i = Math.floor(fx), j = Math.floor(fy);
    let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const h = (a: number, b: number) => hash(((a % per) + per) % per + s * 977, ((b % per) + per) % per);
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = (y * n + x) * 4;
    for (let c = 0; c < 3; c++) {
      const v = layer(x, y, 8, c) * 0.5 + layer(x, y, 16, c + 3) * 0.3 + layer(x, y, 32, c + 6) * 0.2;
      d[k + c] = Math.max(0, Math.min(255, ((v - 0.5) * 2.2 + 0.5) * 255));
    }
    d[k + 3] = hash(x >> 1, (y >> 1) + 5000) > 0.93 ? 255 : 90;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

function instanced(pos: number[], idx: number[], count: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.instanceCount = count;
  return g;
}
const QUAD = [-1, -1, 1, -1, 1, 1, -1, 1];
function boxGeometry(count: number) {
  const p: number[] = [], i: number[] = [];
  for (let f = 0; f < 3; f++) { for (let k = 0; k < 8; k += 2) p.push(QUAD[k], QUAD[k + 1], f); i.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3); }
  return instanced(p, i, count);
}
const cardGeometry = (count: number) => instanced([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3], count);

function blockAttrs(g: THREE.InstancedBufferGeometry, list: readonly Block[]) {
  const C = new Float32Array(list.length * 4), E = new Float32Array(list.length * 4), S = new Float32Array(list.length * 4);
  list.forEach((b, i) => {
    C.set([b.x, b.z, Math.cos(b.rot), Math.sin(b.rot)], i * 4);
    E.set([b.w / 2, b.d / 2, b.y0, b.y1], i * 4);
    S.set([b.style, b.seed, b.near, b.tint], i * 4);
  });
  g.setAttribute('aC', new THREE.InstancedBufferAttribute(C, 4));
  g.setAttribute('aE', new THREE.InstancedBufferAttribute(E, 4));
  g.setAttribute('aS', new THREE.InstancedBufferAttribute(S, 4));
  return g;
}

export interface SkylineInput { site: Site; budget: Budget; rows: readonly FarRow[]; roofs: readonly Roof[]; /** Stepped masses and paler housing estates. */ refine?: boolean }

export class SkylineScene {
  readonly root = new THREE.Group();
  readonly stats = { draws: 0, tris: 0, blocks: 0, ships: 0, lights: 0 };
  private u = {
    uSkFar: { value: 8000 }, uSkAmb: { value: 1 }, uSkMinPx: { value: 2.6 }, uSkHide: { value: new THREE.Vector3(0, 0, 0) },
  };
  private owned: { dispose(): void }[] = [];
  private boxes: THREE.InstancedBufferGeometry | null = null;
  private fleet: { ship: Ship; box: number; boxes: number; light: number; lights: number }[] = [];

  constructor({ site, budget, rows, roofs, refine }: SkylineInput) {
    this.root.name = 'lookdev-skyline';
    this.root.userData.perfLayer = 'lookdev'; this.root.userData.surface = true;
    this.root.userData.stats = this.stats; this.root.userData.uniforms = this.u;
    const shared = fogGlsl();
    const noise = this.own(noiseTexture());
    const m = site.map;
    const mapTex = this.own(new THREE.DataTexture(m.texels(), m.w, m.h, THREE.RGBAFormat));
    mapTex.minFilter = mapTex.magFilter = THREE.LinearFilter; mapTex.needsUpdate = true;
    const uniforms = bindSharedUniforms({
      ...this.u, uSkNoise: { value: noise }, uSkMap: { value: mapTex },
      uSkRect: { value: new THREE.Vector4(m.x0, m.z0, 1 / (m.x1 - m.x0), 1 / (m.z1 - m.z0)) },
      uSkCore: { value: new THREE.Vector4(...site.core) },
    });
    const mat = (name: string, v: string, f: string, o: THREE.ShaderMaterialParameters = {}) =>
      this.own(new THREE.ShaderMaterial({ name: `lookdev-skyline-${name}`, vertexShader: v, fragmentShader: f, uniforms, ...o }));

    const stock = buildBlocks(site, refine ? rows.filter(keepRow) : rows, budget);
    const blocks = refine ? refineBlocks(stock, budget.crowns ? undefined : 250) : stock;
    const defs: Record<string, number> = refine ? { SK_REFINE: 1 } : {};
    const trees = blocks.filter((b) => b.style === Style.tree), solid = blocks.filter((b) => b.style !== Style.tree);
    const near = solid.filter((b) => !b.card), cards = solid.filter((b) => b.card);
    const ships = buildShips(budget);
    const hulls: Block[] = [];
    const lights: Light[] = [...beacons(roofs, 14, 110), ...beacons(solid.filter((b) => b.y1 > 110).map((b) => ({ x: b.x, y: b.y1, z: b.z, r: Math.max(b.w, b.d) / 2 })), 12, 500)];
    for (const ship of ships) {
      const hb = shipBlocks(ship, site.waterY), hl = shipLights(ship, site.waterY);
      this.fleet.push({ ship, box: near.length + hulls.length, boxes: hb.length, light: lights.length, lights: hl.length });
      hulls.push(...hb); lights.push(...hl);
    }
    // Drawn after the near city so its depth rejects hidden fragments, before the water.
    if (near.length + hulls.length) {
      this.boxes = blockAttrs(boxGeometry(near.length + hulls.length), [...near, ...hulls]);
      this.add('blocks', this.boxes, mat('blocks', blockVert(shared), blockFrag(SR_GLSL), { side: THREE.DoubleSide, defines: defs }), 2);
    }
    if (cards.length) this.add('far-blocks', blockAttrs(cardGeometry(cards.length), cards), mat('far-blocks', blockVert(shared), blockFrag(SR_GLSL), { side: THREE.DoubleSide, defines: { SK_CARD: 1, ...defs } }), 2);
    if (trees.length) this.add('trees', blockAttrs(cardGeometry(trees.length), trees), mat('trees', treeVert(shared), treeFrag, { side: THREE.DoubleSide }), 3);
    const land = buildLand(site, budget);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(land.pos, 3));
    lg.setAttribute('normal', new THREE.BufferAttribute(land.nrm, 3));
    lg.setIndex(new THREE.BufferAttribute(land.idx, 1));
    this.add('land', lg, mat('land', landVert(shared), landFrag(SR_GLSL)), 4);

    lights.push(...scatterLights(site, routes(), solid, budget));
    const gg = cardGeometry(lights.length);
    gg.setAttribute('aL', new THREE.InstancedBufferAttribute(Float32Array.from(lights.flatMap((l) => [l.x, l.y, l.z, l.kind])), 4));
    gg.setAttribute('aP', new THREE.InstancedBufferAttribute(Float32Array.from(lights.flatMap((l) => [l.power, l.seed, l.pull])), 3));
    this.glow = this.add('lights', gg, mat('lights', glowVert(shared), glowFrag, {
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }), 10);
    this.stats.blocks = blocks.length; this.stats.ships = ships.length; this.stats.lights = lights.length;
  }
  private glow: THREE.Mesh;
  private own<T extends { dispose(): void }>(o: T) { this.owned.push(o); return o; }
  private add(name: string, g: THREE.BufferGeometry, m: THREE.Material, order: number) {
    const mesh = new THREE.Mesh(this.own(g), m);
    mesh.name = `lookdev-skyline:${name}`; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = order;
    mesh.castShadow = mesh.receiveShadow = false; mesh.userData.reflection = false;
    this.root.add(mesh);
    this.stats.draws++; this.stats.tris += (g.index!.count / 3) * ((g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry ? (g as THREE.InstancedBufferGeometry).instanceCount : 1);
    return mesh;
  }
  /** Another fleet holds the inner anchorage: keep only an outer band clear of its ships. */
  shareAnchorage(others: readonly { x: number; z: number }[]) {
    if (!this.boxes) return;
    const E = this.boxes.getAttribute('aE') as THREE.BufferAttribute, P = this.glow.geometry.getAttribute('aP') as THREE.BufferAttribute;
    let kept = 0;
    for (const f of this.fleet) {
      const { x, z } = f.ship;
      if (Math.hypot(x - 600, z) > 4800 && others.every((o) => Math.hypot(o.x - x, o.z - z) > 450)) { kept++; continue; }
      for (let i = f.box; i < f.box + f.boxes; i++) E.setXYZW(i, 0, 0, -50, -50);
      for (let i = f.light; i < f.light + f.lights; i++) P.setX(i, 0);
    }
    E.needsUpdate = P.needsUpdate = true; this.stats.ships = kept;
  }
  update(far: number, x: number, z: number, hide: number, night: number) {
    this.u.uSkFar.value = far; this.u.uSkHide.value.set(x, z, hide);
    this.glow.visible = night > 0.08;
  }
  dispose() { this.root.removeFromParent(); for (const o of this.owned) o.dispose(); this.owned = []; }
}
