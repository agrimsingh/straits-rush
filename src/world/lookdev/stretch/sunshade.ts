// Shade shared between lookdev stretches and the engine's sun shadow.
import * as THREE from 'three';
import * as shared from '../../../render/lighting/shared';

/** One level rectangle of translucent cover, such as a glass roof. */
export interface Cover {
  /** World x, z of the centre and world height of the plane. */
  x: number; y: number; z: number;
  /** Unit direction in world x, z of the rectangle's length. */
  ax: number; az: number;
  /** Half width and half length in metres. */
  hw: number; hl: number;
  /** Share of direct sun the cover holds back, 0..1. */
  block: number;
}

interface Mask {
  id: string; sun: [number, number, number]; groundY: number;
  origin: [number, number]; axisU: [number, number]; axisV: [number, number];
  width: number; height: number; channels: 2; data: Uint8Array; heightRange: number; feather: number;
}
/** Render's receiver for baked sun masks (`srSunMask`), once the engine carries it. */
const addSunMask = (shared as unknown as { addSunMask?: (m: Mask) => () => void }).addSunMask;

const TEXEL = 0.25, PAD = 2;

/** Project covers along `sun` onto the plane `groundY` as a mask of visibility and cover height. */
export function bakeCover(id: string, list: Cover[], sun: { x: number; y: number; z: number }, groundY: number): Mask {
  const { ax, az } = list[0]!, cx = -az, cz = ax;
  const sx = sun.x / sun.y, sz = sun.z / sun.y;
  const parts = list.map((c) => {
    const h = c.y - groundY, gx = c.x - sx * h, gz = c.z - sz * h;
    return { c, h, u: gx * ax + gz * az, v: gx * cx + gz * cz };
  });
  const u0 = Math.min(...parts.map((q) => q.u - q.c.hl)) - PAD, u1 = Math.max(...parts.map((q) => q.u + q.c.hl)) + PAD;
  const v0 = Math.min(...parts.map((q) => q.v - q.c.hw)) - PAD, v1 = Math.max(...parts.map((q) => q.v + q.c.hw)) + PAD;
  const width = Math.ceil((u1 - u0) / TEXEL), height = Math.ceil((v1 - v0) / TEXEL), range = 32;
  const data = new Uint8Array(width * height * 2);
  const top = Math.round((255 * Math.max(...parts.map((q) => q.h))) / range);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const u = u0 + (i + 0.5) * TEXEL, v = v0 + (j + 0.5) * TEXEL;
    let vis = 1;
    for (const { c, u: cu, v: cv } of parts) {
      const e = Math.max(Math.abs(u - cu) - c.hl, Math.abs(v - cv) - c.hw);
      if (e >= 0.5) continue;
      const k = 1 - THREE.MathUtils.smoothstep(e, -0.5, 0.5);
      // The glazing bars soften into a faint ripple.
      vis = Math.min(vis, 1 - k * c.block * (0.84 + 0.16 * (1 + Math.sin(u * 2.8) * Math.sin(v * 2.2))));
    }
    const o = (j * width + i) * 2;
    data[o] = Math.round(vis * 255); data[o + 1] = top;
  }
  return {
    id, sun: [sun.x, sun.y, sun.z], groundY, origin: [ax * u0 + cx * v0, az * u0 + cz * v0],
    axisU: [ax * width * TEXEL, az * width * TEXEL], axisV: [cx * height * TEXEL, cz * height * TEXEL],
    width, height, channels: 2, data, heightRange: range, feather: 1,
  };
}

/**
 * Hand the shade of these covers to every receiver of the sun shadow through the shared mask, rebaking
 * when the sun moves. Without that receiver nothing is shaded, so road and objects always agree.
 */
export function addCover(id: string, list: Cover[], groundY: number) {
  if (!addSunMask) return null;
  const at = new THREE.Vector3();
  let off: (() => void) | null = null;
  const release = () => { off?.(); off = null; };
  return {
    update(light: THREE.Vector3, on: boolean) {
      if (!on || light.y < 0.2) { release(); return; }
      if (off && at.dot(light) > 0.9998) return;
      release(); at.copy(light);
      off = addSunMask(bakeCover(id, list, light, groundY));
    },
    release,
  };
}

const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
const HEAD = 'float getSunShadow(sampler2DShadow sm, SunLightShadow L, int shadowIndex) {';

const SUN_ON = '#if defined(USE_SHADOWMAP) && NUM_SUN_LIGHT_SHADOWS > 0';

/** The sun section of the engine's shadow chunk, without the parts for other lights. */
function sunChunk(): string {
  const c = chunks.shadowmap_pars_fragment ?? '';
  const decl = c.indexOf('#if NUM_SUN_LIGHT_SHADOWS > 0'), end = c.indexOf('#if NUM_DIR_LIGHT_SHADOWS > 0', decl);
  const head = c.indexOf(HEAD), fn = head < 0 ? -1 : c.lastIndexOf('#if defined( SHADOWMAP_TYPE_PCF )\n', head), stop = c.indexOf('\n#else\n', head);
  return decl < 0 || end < 0 || fn < 0 || stop < fn ? '' : `${c.slice(decl, end)}\n${c.slice(fn, stop)}\n#endif\n`;
}

/**
 * Lets a hand-written ShaderMaterial read the same sun shadow as lit materials. Put `vpars` and `fpars`
 * before `main`, `vbody(pos, normal)` inside the vertex `main`, and call `ldSunVis()` in the fragment shader.
 * The material needs `lights: true` and `lightUniforms()`, and the mesh `receiveShadow = true`.
 */
export const sunReceiver = {
  vpars: `\n${SUN_ON}\nvarying vec4 vSunShadowWorldPosition; varying vec3 vSunShadowWorldNormal;\n#endif\n`,
  vbody: (p: string, n: string) => `\n${SUN_ON}\nvSunShadowWorldPosition = vec4(${p}, gl_Position.w); vSunShadowWorldNormal = ${n};\n#endif\n`,
  get fpars() {
    const c = sunChunk();
    if (!c) return '\nfloat ldSunVis() { return 1.0; }\n';
    return `\n#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_SUN_LIGHT_SHADOWS > 0\n${c}float ldSunVis() { return getSunShadow(sunShadowMap[0], sunLightShadows[0], 0); }\n#else\nfloat ldSunVis() { return 1.0; }\n#endif\n`;
  },
  lightUniforms: () => THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
};

/**
 * For a lit material: `float ldSunAround(vec3 offset)` reads the sun shadow at an offset from the fragment,
 * through the same `getSunShadow`. Returns the source unchanged when the chunk isn't in the expected shape.
 */
export function withSunAround(src: string): string {
  const tag = '#include <shadowmap_pars_fragment>', chunk = chunks.shadowmap_pars_fragment ?? '';
  const main = /void main\s*\(\s*\)\s*\{/;
  if (!src.includes(tag) || !main.test(src) || !chunk.includes(HEAD)) return src;
  const moved = chunk.replace(/varying vec4 vSunShadowWorldPosition;/, 'varying vec4 vSunShadowWorldPosition;\nvec4 ldAt;\n#define vSunShadowWorldPosition ldAt');
  if (moved === chunk) return src;
  return src.replace(tag, () => `${moved}
${SUN_ON}
#undef vSunShadowWorldPosition
float ldSunAround(vec3 o) { ldAt = vSunShadowWorldPosition; ldAt.xyz += o; float v = getSunShadow(sunShadowMap[0], sunLightShadows[0], 0); ldAt = vSunShadowWorldPosition; return v; }
#define LD_AROUND
#endif
`).replace(main, (m) => `${m}\n#ifdef LD_AROUND\nldAt = vSunShadowWorldPosition;\n#endif\n`);
}
