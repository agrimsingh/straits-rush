// Lets near-identical opaque hero variants share one program, picking their behaviour with a uniform.
// Anything this file doesn't recognise keeps the material on its own program.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../render/lighting/shared/shader';
import type { CompileParams } from '../../../render/lighting/shared/shader';
import { ATLAS_DECL, ATLAS_MAIN, ATLAS_MAIN_EDITS, ATLAS_PARS, ATLAS_VERT, ATLAS_VERT_EDITS } from './atlas';
import { RIG_SIZE } from './dayrig-glsl';
import { FRAG_AO, FRAG_MAIN, FRAG_PARS, FRAG_PHYS, VERT_MAIN, VERT_PARS } from './glsl';
import { GRID_CUT, finishGlsl } from './reflections-glsl';
import { MAX_SAMPLERS, countSamplers, limitSamplers } from './sampler-limit';

let on: boolean | null = null;
/** Whether hero variants share programs. `?heromerge=0` keeps them apart. */
export function heroMerge(): boolean {
  on ??= !(typeof location !== 'undefined' && /[?&]heromerge=(0|false|off)\b/.test(location.search));
  return on;
}
/** Override the switch, for tests. Materials already built keep their program until `needsUpdate`. */
export function setHeroMerge(v: boolean | null) { on = v; }

export interface HeroSrc { vertPars: string; vertMain: string; pars: string; main: string; phys: string; ao: string }
type Edit = [string, string];

export function buildHero(S: HeroSrc) {
  return (s: CompileParams) => {
    s.vertexShader = inject(inject(s.vertexShader, 'common', S.vertPars), 'begin_vertex', S.vertMain);
    const f = inject(s.fragmentShader, 'clipping_planes_pars_fragment', S.pars, 'before');
    s.fragmentShader = inject(inject(inject(f, 'emissivemap_fragment', S.main), 'lights_physical_fragment', S.phys), 'aomap_fragment', S.ao);
  };
}
const PARTS = ['vertPars', 'vertMain', 'pars', 'main', 'phys', 'ao'] as const;

/** Fingerprint of the atlas and grid differences the gates below were written for. */
const KNOWN_EDITS = '4bf131ef';
/** Other extensions a sharing material may carry. */
const KNOWN_EXTS = new Set(['srm-hooks', 'hero-sculpt-3', 'hero-traced-1', 'bn-pertower']);

export function fingerprint(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

/** Daylight rig of heroes without one. */
export const NO_RIG = { value: new Float32Array(RIG_SIZE * 4) };

const DECL = 'uniform vec2 hShare; // atlas on, mullion discard on\n';
const VERT_GATES: Edit[] = [['vS5 = vS3.w > 0.5 ?', 'vS5 = hShare.x > 0.5 && vS3.w > 0.5 ?']];
const MAIN_GATES: Edit[] = [
  ['&& (vS0.w > 199.5 || vS3.w < 0.5))', '&& (hShare.x < 0.5 || vS0.w > 199.5 || vS3.w < 0.5))'],
  ['int am = int(vS3.w + 0.5);', 'int am = hShare.x > 0.5 ? int(vS3.w + 0.5) : 0;'],
];
const GRID_GATE: Edit = ['if (vS0.w < 199.5 && fMode > 0.5', 'if (hShare.y > 0.5 && vS0.w < 199.5 && fMode > 0.5'];

function edit(src: string, edits: readonly Edit[]) {
  for (const [a, b] of edits) {
    if (!src.includes(a)) throw new Error(`hero shared shader: '${a}' missing`);
    src = src.replace(a, () => b);
  }
  return src;
}

export interface HeroFamily { id: string; build(s: CompileParams): void; gates: string[]; members: Map<string, { atlas: boolean; grid: boolean }> }
interface Member { id: string; src: HeroSrc; atlas: boolean; grid: boolean }

export const editsPrint = () => fingerprint(JSON.stringify([ATLAS_DECL, ATLAS_VERT_EDITS, ATLAS_MAIN_EDITS, GRID_CUT]));

/**
 * One program for `members`, or null when they differ in any way beyond the known atlas and grid edits.
 * `top` is the member with every feature.
 */
export function heroFamily(id: string, top: HeroSrc, grid: boolean, members: Member[], known = KNOWN_EDITS): HeroFamily | null {
  try {
    if (editsPrint() !== known) return null;
    for (const m of members) {
      const want: HeroSrc = {
        ...m.src,
        vertMain: m.atlas ? m.src.vertMain : edit(m.src.vertMain, ATLAS_VERT_EDITS),
        pars: m.atlas ? m.src.pars : ATLAS_DECL + m.src.pars,
        main: m.atlas ? m.src.main : edit(m.src.main, ATLAS_MAIN_EDITS),
      };
      if (grid && !m.grid) want.main = edit(want.main, [['fBegin(N);', 'fBegin(N);' + GRID_CUT]]);
      if (PARTS.some((k) => want[k] !== top[k])) return null;
    }
    const main = grid ? [...MAIN_GATES, GRID_GATE] : MAIN_GATES;
    const S = { ...top, vertPars: DECL + top.vertPars, vertMain: edit(top.vertMain, VERT_GATES), pars: DECL + top.pars, main: edit(top.main, main) };
    return { id, build: buildHero(S), gates: [...VERT_GATES, ...main].map((g) => g[1]), members: new Map(members.map((m) => [m.id, { atlas: m.atlas, grid: m.grid }])) };
  } catch { return null; }
}

export const PLAIN_SRC: HeroSrc = { vertPars: VERT_PARS, vertMain: VERT_MAIN, pars: FRAG_PARS, main: FRAG_MAIN, phys: FRAG_PHYS, ao: FRAG_AO };
export const ATLAS_SRC: HeroSrc = { ...PLAIN_SRC, vertMain: ATLAS_VERT, pars: ATLAS_PARS, main: ATLAS_MAIN };
export const plainId = (atlas: boolean) => (atlas ? 'hero-atlas-1' : 'hero-uber-1');
export const finishId = (atlas: boolean, grid: boolean) => `hero-finish${atlas ? '-atlas' : ''}${grid ? '-grid' : ''}-1`;

let plain: HeroFamily | null | undefined, finish: HeroFamily | null | undefined;
export function plainFamily() {
  if (plain === undefined) plain = heroFamily('hero-shared-1', ATLAS_SRC, false, [false, true].map((atlas) => ({ id: plainId(atlas), src: atlas ? ATLAS_SRC : PLAIN_SRC, atlas, grid: false })));
  return plain;
}
export function finishFamily() {
  if (finish === undefined) finish = heroFamily('hero-finish-shared-1', finishGlsl(true, true), true,
    [[false, false], [true, false], [false, true], [true, true]].map(([atlas, grid]) => ({ id: finishId(atlas, grid), src: finishGlsl(atlas, grid), atlas, grid })));
  return finish;
}

const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
const fits = new Map<string, boolean>();
const ENGINE = ['clipping_planes_pars_fragment', 'fog_pars_fragment', 'lights_pars_begin'];
let fitsFor: string[] = [];

/**
 * Adds the hero extension to `m`. Call the returned function after the engine's hooks to limit its samplers.
 * `m` joins `family` only when its variant and every other extension on it are known and the result fits the sampler budget.
 */
export function extendHero(m: THREE.Material, o: { id: string; family: HeroFamily | null; uniforms: Record<string, THREE.IUniform>; idle?: readonly string[]; own(s: CompileParams): void }) {
  const F = o.family, me = F?.members.get(o.id);
  const extra = me ? { hShare: { value: new THREE.Vector2(me.atlas ? 1 : 0, me.grid ? 1 : 0) },
    // lookups stay off without an atlas, but the samplers still need a texture
    ...(me.atlas ? {} : { hAtA: o.uniforms.hRelief, hAtN: o.uniforms.hRelief, hAtO: o.uniforms.hRelief }) } : {};
  let mode: 'auto' | 'own' | 'dry' = 'own';
  let key: (() => string) | null = null, hook: THREE.Material['onBeforeCompile'] | null = null;
  const sharing = () => {
    if (mode !== 'auto') return mode === 'dry';
    if (!F || !me || !key || !heroMerge()) return false;
    if (m.customProgramCacheKey !== key || m.onBeforeCompile !== hook) return false;
    mode = 'own';
    const chain = key.call(m);
    mode = 'auto';
    if (ENGINE.some((c, i) => chunks[c] !== fitsFor[i])) { fits.clear(); fitsFor = ENGINE.map((c) => chunks[c]); }
    let ok = fits.get(chain);
    if (ok === undefined) {
      const [head, ...ids] = chain.split('|');
      ok = head === 'sr:' && ids.every((i) => i === o.id || /^hero-samplers(-|$)/.test(i) || KNOWN_EXTS.has(i));
      if (ok) {
        const lib = THREE.ShaderLib.standard, s = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {}, defines: {} } as unknown as CompileParams;
        mode = 'dry';
        try {
          m.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
          const all = s.vertexShader + s.fragmentShader;
          ok = F.gates.every((g) => all.includes(g)) && countSamplers(s.fragmentShader, { shadowMapEnabled: true, numSunLightShadows: 1 }) <= MAX_SAMPLERS;
        } catch { ok = false; } finally { mode = 'auto'; }
      }
      fits.set(chain, ok);
    }
    return ok;
  };
  extendMaterial(m, {
    get id() { return sharing() ? F!.id : o.id; }, order: -10, uniforms: o.uniforms,
    apply: (s) => {
      s.uniforms.hRig ??= NO_RIG;
      if (!sharing()) return o.own(s);
      Object.assign(s.uniforms, extra);
      F!.build(s);
    },
  });
  key = m.customProgramCacheKey; hook = m.onBeforeCompile;
  return () => {
    limitSamplers(m, o.idle ?? [], () => (mode === 'dry' ? 'dry' : sharing() ? 'shared' : 'own'));
    mode = 'auto';
  };
}
