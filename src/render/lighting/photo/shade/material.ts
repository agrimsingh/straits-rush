// Shared material for photographic surfaces after dusk. `albedo` content takes the engine's light;
// `lit` content is shown as authored. Kart shadows and live light come from photo-night.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { FADE_GLSL, photo, type LayerId, type MaterialOpts, type PhotoContext, type Stretch } from '../../../../world/lookdev/photo/core/api';
import type * as Fixtures from '../../../../world/lookdev/trials/fixtures/install';
import type { Pipeline } from '../../pipeline';
import { extendMaterial, inject, type RenderSystem } from '../../shared';
import { photoNightHook } from '../night/hook';
import { TONE_GLSL, Tone, type PostLike } from './tone';

/** Options beyond the core's, for custom drawing. */
export interface ShadeOpts extends MaterialOpts {
  /** Roughness when there is no map. */
  roughness?: number;
  /** 0..1 strength of live shadows on this material. */
  shadows?: number;
}

type Kind = 'ground' | 'wall' | 'figure' | 'leaf';
interface Look { kind: Kind; rough: number; spec: number }
const LOOK: Record<LayerId, Look> = {
  road: { kind: 'ground', rough: 0.85, spec: 0.6 },
  verge: { kind: 'ground', rough: 0.9, spec: 0.6 },
  light: { kind: 'ground', rough: 0.9, spec: 0.6 },
  edge: { kind: 'wall', rough: 0.8, spec: 0.7 },
  fronts: { kind: 'wall', rough: 0.75, spec: 0.8 },
  crowd: { kind: 'figure', rough: 0.85, spec: 0.3 },
  trees: { kind: 'leaf', rough: 0.9, spec: 0.25 },
};
const KIND = { ground: 'road', wall: 'wall', figure: 'figure', leaf: 'figure' } as const;

const DEFAULTS = {
  /** Gain on `lit` content and on `albedo` content. */
  lit: 1, albedo: 1,
  /** 1 undoes the tone curve for `lit` content; 0 passes values straight through. */
  untone: 1,
  /** Share of post AO that `lit` surfaces take. */
  ao: 0.35,
  /** 0 drops post AO from `lit` photographs. */
  on: 1,
};
/** Live tuning, shared by every material. */
export const shadeTune = { ...DEFAULTS };

class Stage {
  readonly tone: Tone;
  users = 0;
  /** x lit gain, y untone, z albedo gain, w ao share */
  readonly U = { psA: { value: new THREE.Vector4() } };
  private fixtures: Promise<typeof Fixtures | null> = Promise.resolve(null);
  private core: Fixtures.Core | null = null;
  private leave: (() => void) | null = null;
  private sys: RenderSystem;
  private pipe: Pipeline | undefined;
  private gone = false;

  constructor(ctx: WorldContext, readonly stretch: Stretch) {
    this.pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
    this.tone = new Tone(this.pipe?.post as PostLike | undefined);
    Object.assign(shadeTune, DEFAULTS);
    (globalThis as { __photoShade?: unknown }).__photoShade = { tune: shadeTune, stage: this };
    // The circuit's floodlight rig exists only on this track. Loaded late so other tracks skip it.
    if (stretch.track === 'marina-night') this.fixtures = import('../../../../world/lookdev/trials/fixtures/install').then((m) => { this.attach(m); return m; }, () => null);
    this.sys = { name: 'photo-shade', init() {}, update: () => { if (!this.core) void this.fixtures.then((f) => f && this.attach(f)); }, preRender: () => { if (!this.core) this.frame(); } };
    this.pipe?.systems.push(this.sys);
    this.frame();
  }

  private attach(m: typeof Fixtures) {
    const core = m.fixturesCore();
    if (!core || this.core || this.gone) return;
    this.core = core;
    // The rig grades last in the frame; read exposure after it.
    this.leave = core.join({ s0: this.stretch.s0, s1: this.stretch.s1, frame: () => this.frame() });
  }

  private frame() {
    const T = shadeTune;
    this.tone.update();
    this.U.psA.value.set(T.lit, T.untone, T.albedo, T.ao * T.on);
  }

  dispose() {
    this.gone = true;
    this.leave?.();
    const i = this.pipe?.systems.indexOf(this.sys) ?? -1;
    if (i >= 0) this.pipe!.systems.splice(i, 1);
  }
}

const stages = new WeakMap<RaceSession, Map<string, Stage>>();
function stageFor(c: PhotoContext): Stage {
  let m = stages.get(c.race);
  if (!m) stages.set(c.race, (m = new Map()));
  const all = m, id = c.stretch.id;
  let st = all.get(id);
  if (!st) all.set(id, (st = new Stage(c.ctx, c.stretch)));
  const s = st;
  s.users++;
  c.onDispose(() => { if (--s.users <= 0) { s.dispose(); if (all.get(id) === s) all.delete(id); } });
  return s;
}

function patch(sh: { vertexShader: string; fragmentShader: string }, o: ShadeOpts, kind: Kind) {
  let v = sh.vertexShader, f = sh.fragmentShader;
  const defs: string[] = [];
  if (o.fade) {
    v = 'attribute float aFade; varying float vPsFade;\n' + inject(v, 'begin_vertex', 'vPsFade = aFade;');
    f = `varying float vPsFade;\n${FADE_GLSL}\n` + inject(f, 'clipping_planes_fragment', 'photoFade(vPsFade);');
  }
  f = inject(f, 'common', `${TONE_GLSL}\nuniform vec4 psA, psM;\n`);
  if (o.encoding === 'lit') {
    defs.push('#define SR_NO_DIRECT', '#define SR_NO_INDIRECT', '#define SR_NO_OUTPUT', '#define SR_NO_SURFACE', '#define SR_NO_SHADE_FILL');
    f = f.replace(/#include <lights_fragment_begin>[\s\S]*?#include <aomap_fragment>/, () => `
vec3 srWorld = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
vec3 srWorldN = normalize(transpose(mat3(viewMatrix)) * normal);
vec3 c = diffuseColor.rgb * psA.x;
vec3 e = mix(c, psUntone(c), psA.y) * psToneD.y + totalEmissiveRadiance;
reflectedLight.indirectDiffuse = e * psA.w; reflectedLight.directDiffuse = e * (1.0 - psA.w);
#include <aomap_fragment>`);
  } else {
    if (kind === 'figure' || kind === 'leaf') defs.push('#define SR_NO_SURFACE', kind === 'figure' ? '#define SRD_PERSON' : '#define SRD_LEAF');
    f = inject(f, 'lights_physical_fragment', `
material.specularColor *= psM.x; material.specularColorBlended *= psM.x; material.specularF90 *= psM.x;
material.diffuseContribution *= psA.z; material.diffuseColor *= psA.z;`);
    // Expanded here, where builders that extend this material expect it.
    f = f.replace('#include <lights_fragment_begin>', () => THREE.ShaderChunk.lights_fragment_begin);
  }
  sh.vertexShader = v; sh.fragmentShader = defs.join('\n') + '\n' + f;
}

/** The shared material. */
export async function shadeMaterial(o: ShadeOpts, c: PhotoContext): Promise<THREE.Material> {
  const st = stageFor(c);
  const L = LOOK[o.layer] ?? LOOK.edge, X = c.manifest.extra ?? {}, kind = KIND[L.kind];
  const lit = o.encoding === 'lit';
  const strength: number = o.shadows ?? X.shadows ?? 1;
  const m = new THREE.MeshStandardMaterial({
    map: o.map, normalMap: lit ? null : o.normalMap ?? null, roughnessMap: lit ? null : o.roughnessMap ?? null, alphaMap: o.alphaMap ?? null,
    roughness: o.roughnessMap && !lit ? 1 : o.roughness ?? X.roughness ?? L.rough, metalness: 0,
    alphaTest: o.cutoff ?? 0, side: o.double ? THREE.DoubleSide : THREE.FrontSide,
  });
  m.name = `photo-${o.layer}-${o.encoding}`;
  m.color.setScalar(o.scale ?? 1);
  // Core textures run v downward, so an OpenGL normal map's green points against v.
  if (m.normalMap && !m.normalMap.flipY) m.normalScale.y = -1;
  if (o.layer === 'road' || o.layer === 'verge') Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  Object.assign(m.userData, { srAdopted: true, pbr: 'own', photo: { encoding: o.encoding, layer: o.layer } });
  const U: Record<string, THREE.IUniform> = { ...st.U, ...st.tone.uniforms, psM: { value: new THREE.Vector4(L.spec, strength, 0, 0) } };
  extendMaterial(m, { id: ['photo-shade', o.encoding, o.layer, o.fade ? 'f' : ''].join(':'), order: 50, uniforms: U, apply: (s) => patch(s, o, L.kind) });
  photoNightHook(m, o, c, { kind, shadows: kind === 'figure' ? 0 : strength, replaced: false });
  return m;
}
photo.material = shadeMaterial;
