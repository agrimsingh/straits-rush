/**
 * Takes the costliest lookups of the shared lighting out of every pixel of a crowd.
 * City light is gathered once for each metre of floor and kept in a small table, and how open a body
 * stands to the sun, which is averaged over a metre anyway, is read once per vertex.
 */
import * as THREE from 'three';
import { BEAM_NL } from '../../../render/fx/lib/beam';
import { CITY_DIRECT } from '../../../render/lighting/city/glsl';
import { extendMaterial, inject, sharedSlotData, sharedUniforms, slotIndex } from '../../../render/lighting/shared';
import { OPEN_SUN_GLSL } from '../../../render/lighting/sun/shadeFill';
import { FLOATS, gather, KEPT } from './gather';

const PER = FLOATS / 4, ROW = 64, ROWS = 32, CAP = ROW * ROWS;
/** Metres across and high of the cells that share their lights. */
const CELL = 1, TALL = 0.5;
/** Stale cells gathered again per frame while lights move or fade. */
const REFRESH = 128;

const FROM = '    int base = srCityCell(srWorld);', TO = 'accD += E;\n      #endif\n      }\n    }\n';
const OPEN = 'srOpenSun(vSunShadowWorldPosition.xyz, 2.8)';
const chunks = THREE.ShaderChunk as unknown as Record<string, string>;

/** The light loop of CITY_DIRECT, or null when that code has changed shape. */
export function cityLoop(src = CITY_DIRECT): string | null {
  const a = src.indexOf(FROM), b = src.indexOf(TO);
  return a < 0 || b < a ? null : src.slice(a, b + TO.length);
}

// Guarded blocks throughout: `continue` inside light loops is costly on some GPUs.
const LOOP = /* glsl */ `
    ivec2 blAt = ivec2(blXY + 0.5);
    bool blMore = true;
    for (int i = 0; i < ${KEPT}; i++) {
      if (blMore) {
        vec4 blL = texelFetch(blLit, blAt + ivec2(i * 2, 0), 0);
        blMore = blL.w >= 0.0;
        if (blMore) {
          vec4 blR = texelFetch(blLit, blAt + ivec2(1 + i * 2, 0), 0);
          vec3 L = normalize(blL.xyz - srWorld), rad = blR.rgb;
          float NoL = dot(N, L);
          if (NoL >= -0.2) {
            float blK = blR.w < 0.0 ? -blR.w : 1.0;
            bool beamL = blL.w > 1.5;
            accF += rad * blK;
            if (beamL) NoL = ${BEAM_NL};
            else if (blL.w > 0.5) NoL = (NoL + 0.2) * (1.0 / 1.2);
            if (NoL > 0.0) {
              vec3 E = rad * NoL;
            float VoH = sqrt(saturate(0.5 + 0.5 * dot(L, V)) + 1e-6);
              float NoH = saturate((dot(N, L) + NoV) * 0.5 / VoH);
              float m = 1.0 - min(VoH, 1.0), m2 = m * m, fw = m2 * m2 * m;
              float sa = min(1.0, a + max(blR.w, 0.0));
              float vis = 0.5 / (mix(2.0 * NoL * NoV, NoL + NoV, sa) + 1e-4);
              vec3 spec = E * blK * (f0 + (f90 - f0) * fw) * min(srCityD(sa * sa, NoH) * vis, 30.0);
              accS += beamL ? spec * 0.4 : spec;
              accD += E * (0.96 - fw * f90);
              }
          }
        }
      }
    }
`;

const SUN = '#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_SUN_LIGHT_SHADOWS > 0';
const DERIV = 'vec3 dx = dFdx(p), dy = dFdy(p);';

/** srOpenSun for a vertex shader, or null when the sun's shadow code is not the one known here. */
function vertexSun(): string | null {
  const c = chunks.shadowmap_pars_fragment!;
  if (!c.includes(OPEN_SUN_GLSL) || !sharedUniforms.srCityPools) return null;
  const mask = /#ifndef SR_SUN_MASK[\s\S]*?return vis;\n\}\n#endif/.exec(c)?.[0];
  if (!mask?.includes(DERIV)) return null;
  return `${SUN}
struct SunLightShadow { float shadowIntensity; float shadowBias; float shadowNormalBias; float shadowRadius; vec2 shadowMapSize; };
uniform SunLightShadow sunLightShadows[NUM_SUN_LIGHT_SHADOWS];
uniform sampler2DShadow sunShadowMap[NUM_SUN_LIGHT_SHADOWS];
uniform mat4 sunShadowMatrix[4];
uniform sampler2D srCityPools;
${mask.replace(DERIV, 'vec3 dx = vec3(0.0), dy = vec3(0.0);')}
${OPEN_SUN_GLSL}
#endif
varying float blOpen;
`;
}

export interface Lit {
  /** GLSL float expression of the entry, valid after `begin_vertex`. */
  slot: string;
  /** GLSL float expression of how enclosed the body is. */
  indoor: string;
}

/** Points the shaders of a standard material at the table. */
export function patchLight(s: { vertexShader: string; fragmentShader: string }, o: Lit, sun: string | null) {
  const loop = cityLoop()!;
  const decl = 'uniform highp sampler2D blLit;\nflat varying vec2 blXY;\n';
  let v = inject(s.vertexShader, 'common', decl + (sun ?? ''));
  v = inject(v, 'begin_vertex', `{ int blI = int(${o.slot} + 0.5); blXY = vec2(float((blI & ${ROW - 1}) * ${PER}), float(blI >> 6)); }`);
  let f = inject(s.fragmentShader, 'common', decl + (sun ? 'varying float blOpen;\n' : ''));
  f = f.replace('#include <lights_fragment_begin>', () => chunks.lights_fragment_begin!).replace(loop, () => LOOP);
  if (sun) {
    const end = v.lastIndexOf('}');
    v = `${v.slice(0, end)}blOpen = 1.0;\n${SUN}\nif (${o.indoor} < 1.0) blOpen = ${OPEN};\n#endif\n${v.slice(end)}`;
    f = f.replace('#include <lights_fragment_end>', () => chunks.lights_fragment_end!).replaceAll(OPEN, 'blOpen');
  }
  s.vertexShader = v; s.fragmentShader = f;
}

export class Lamps {
  readonly uniforms: { blLit: THREE.IUniform<THREE.Texture> };
  broken = false;
  private data = new Float32Array(CAP * FLOATS);
  private tex = new THREE.DataTexture(this.data, ROW * PER, ROWS, THREE.RGBAFormat, THREE.FloatType);
  private cells = new Map<number, number>();
  private keys = new Float64Array(CAP).fill(-1);
  private at = new Float32Array(CAP * 4);
  private stamp = new Int32Array(CAP);
  private used = new Int32Array(CAP);
  private next = 1;
  private frame = 0;
  private gen = 0;
  private version = -1;
  private grid = [NaN, NaN, NaN];
  /** Entries gathered before this are from another grid. */
  private hard = 0;
  private owed = 0;
  private turn = 1;
  private dirty = false;
  private g = slotIndex('city', 0) * 4;
  private sun = vertexSun();

  /** Null where city lighting is not installed in the form known here. */
  static make(): Lamps | null {
    const loop = cityLoop(), tex = sharedUniforms.srCityData?.value as THREE.DataTexture | undefined;
    return loop && chunks.lights_fragment_begin!.includes(loop) && tex?.image?.data instanceof Float32Array ? new Lamps(tex) : null;
  }

  private constructor(private src: THREE.DataTexture) {
    // Entry 0 holds no light.
    this.data[3] = -1;
    this.tex.needsUpdate = true;
    this.uniforms = { blLit: { value: this.tex } };
  }

  /** Call once a frame before asking for entries, and `flush` after. */
  begin() {
    const E = sharedSlotData(), g = this.g, G = this.grid;
    this.frame++;
    if (E[g] !== G[0] || E[g + 1] !== G[1] || E[g + 3] !== G[2]) { G[0] = E[g]!; G[1] = E[g + 1]!; G[2] = E[g + 3]!; this.hard = ++this.gen; }
    if (this.src.version !== this.version) { this.version = this.src.version; this.gen++; this.owed = CAP; }
    // Stale entries in use are gathered again in turn.
    for (let t = 0, n = 0; t < CAP && this.owed > 0 && n < REFRESH; t++, this.owed--) {
      const e = this.turn; this.turn = e + 1 < CAP ? e + 1 : 1;
      if (this.keys[e]! >= 0 && this.stamp[e] !== this.gen && this.frame - this.used[e]! <= 2) { this.fill(e); n++; }
    }
  }

  /** The entry holding the light at (x, y, z). Ask again every frame it is drawn. */
  entry(x: number, y: number, z: number, indoor: number): number {
    const E = sharedSlotData(), g = this.g;
    if (E[g + 3]! < 0.5) return 0;
    const dx = x - E[g + 4]!, dz = z - E[g + 5]!, far = E[g + 7]! + 2 * CELL;
    if (dx * dx + dz * dz > far * far) return 0;
    const i = Math.floor(x / CELL), j = Math.floor(y / TALL), k = Math.floor(z / CELL), q = Math.round(indoor * 15);
    const key = (((i + 8192) * 16384 + (k + 8192)) * 1024 + ((j + 256) & 1023)) * 16 + q;
    let e = this.cells.get(key);
    if (e === undefined) {
      // Take over the oldest entry nobody drew lately.
      for (let t = 0; t < 64 && e === undefined; t++) {
        const c = this.next; this.next = c + 1 < CAP ? c + 1 : 1;
        if (this.keys[c]! < 0 || this.frame - this.used[c]! > 2) e = c;
      }
      if (e === undefined) return 0;
      if (this.keys[e]! >= 0) this.cells.delete(this.keys[e]!);
      this.keys[e] = key; this.cells.set(key, e);
      const A = this.at, o = e * 4;
      A[o] = (i + 0.5) * CELL; A[o + 1] = (j + 0.5) * TALL; A[o + 2] = (k + 0.5) * CELL; A[o + 3] = indoor;
      this.fill(e);
    } else if (this.stamp[e] !== this.gen && (this.stamp[e]! < this.hard || this.frame - this.used[e]! > 2)) this.fill(e);
    this.used[e] = this.frame;
    return e;
  }

  private fill(e: number) {
    const A = this.at, o = e * 4;
    gather(this.src.image.data as Float32Array, sharedSlotData(), this.g, A[o]!, A[o + 1]!, A[o + 2]!, A[o + 3]!, this.data, e * FLOATS);
    this.stamp[e] = this.gen; this.dirty = true;
  }

  /** Sends new entries to the GPU. */
  flush() {
    if (this.dirty) { this.dirty = false; this.tex.needsUpdate = true; }
  }

  adopt<M extends THREE.Material>(m: M, o: Lit): M {
    const sun = this.sun;
    return extendMaterial(m, { id: `dinegroup2-light|${o.slot}|${sun ? o.indoor : ''}`, order: 2000, uniforms: this.uniforms, apply: (s) => patchLight(s, o, sun) });
  }

  dispose() { this.tex.dispose(); }
}
