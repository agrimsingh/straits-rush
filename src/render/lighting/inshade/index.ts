import { HalfFloatType, LessEqualCompare, LinearFilter, Matrix4, RGBAFormat, Vector4 } from 'three';
import type { DirectionalLight, IUniform, Texture, WebGLRenderTarget } from 'three';
import { pass, target } from '../../post/gpu';
import type { Fullscreen } from '../../post/gpu';
import { sharedUniforms } from '../shared';
import type { RenderContext } from '../shared';
import { SUN_MASK_GLSL } from '../sun/mask';
import { shadeFillOn } from '../sun/shadeFill';

/**
 * Dims road markings and coloured ground inside the shade of trees and buildings. Ground metering
 * keys on brightness and takes bright paint for sunlit asphalt, so a screen pass finds the shaded
 * ground and the camera composite dims what metering left alone. Objects standing there are
 * handled in their materials (../sun/shadeFill).
 */

export interface InShadeTune {
  /** Share of display luma removed in full shade before the metered correction is added. */
  base: number;
  /** How much of the metering's own darkening of shaded asphalt is carried over. */
  follow: number;
  /** Largest share removed. 0 turns the pass off. */
  max: number;
  /** Strength on the ground. */
  paint: number;
  debug: number;
}
export const inShade: InShadeTune = { base: 0.24, follow: 0.4, max: 0.34, paint: 0.75, debug: 0 };
export const inShadeOn = typeof location !== 'undefined' && shadeFillOn;

/** Karts kept clear of the pass. */
const KARTS = 12;

/** r share of the pixel in the shade of a distant caster, g share of luma to remove. */
const MASK = /* glsl */ `
varying vec2 vUv;
uniform highp sampler2D tDepth;
uniform highp sampler2DShadow tSun;
uniform sampler2D tSolve;
uniform vec4 uDepth; uniform vec3 uProj;
uniform mat4 uView; uniform mat4 uSun[3];
uniform vec4 uCas;   // xyz texel size of each cascade in metres, w strength
uniform vec4 uK;     // x base, y follow, z max, w ground height
uniform vec4 uKarts[${KARTS}]; // xyz kart, w 1 when used
uniform sampler2D srCityPools;
${SUN_MASK_GLSL}
float bakedVis( vec3 w, float r ) {
  if ( srMask[0].x < 0.5 ) return 1.0;
  vec3 a = vec3( r, 0.0, 0.4 * r ), b = vec3( -0.4 * r, 0.0, r );
  return ( 2.0 * srSunMask( w ) + srSunMask( w + a ) + srSunMask( w - a ) + srSunMask( w + b ) + srSunMask( w - b ) ) / 6.0;
}
float linearDepth( float raw ) {
  if ( uProj.z > 0.5 ) return raw >= 0.999999 ? uDepth.w : min( exp2( raw * uDepth.x ) - 1.0, uDepth.w );
  float den = raw + uDepth.y;
  return clamp( uDepth.x / ( abs( den ) < 1e-12 ? 1e-12 : den ), 0.0, uDepth.w );
}
float sunVis( vec3 w, float spread ) {
  for ( int i = 0; i < 3; i++ ) {
    vec3 p = ( uSun[i] * vec4( w, 1.0 ) ).xyz;
    vec2 c = abs( p.xy - ( vec2( float( i & 1 ), float( i >> 1 ) ) * 0.5 + 0.25 ) ) / 0.25;
    if ( max( c.x, c.y ) < 0.92 ) {
      float tx = uCas[i];
      // Only casters well clear of the surface count, so an object's own shadow side is left alone.
      p.z -= ( 3.0 + 2.0 * tx ) / 3000.0;
      vec2 ts = 1.0 / vec2( textureSize( tSun, 0 ) );
      float r = max( spread / tx, 1.5 ), s = 0.0;
      for ( int k = 0; k < 12; k++ ) {
        float a = float( k ) * 2.39996, d = sqrt( ( float( k ) + 0.5 ) / 12.0 ) * r;
        s += textureLod( tSun, vec3( p.xy + vec2( cos( a ), sin( a ) ) * d * ts, p.z ), 0.0 );
      }
      return s / 12.0;
    }
  }
  return 1.0;
}
void main() {
  float d = linearDepth( textureLod( tDepth, vUv, 0.0 ).r );
  if ( d > 110.0 ) { gl_FragColor = vec4( 0.0 ); return; }
  vec2 n = ( vUv * 2.0 - 1.0 ) * uProj.xy;
  vec3 w = ( uView * vec4( n * d, -d, 1.0 ) ).xyz;
  float reach = ( 1.0 - 0.75 * smoothstep( 2.0, 14.0, w.y - uK.w ) ) * ( 1.0 - smoothstep( 60.0, 110.0, d ) );
  vec4 g = texelFetch( tSolve, ivec2( 2, 0 ), 0 ), s = texelFetch( tSolve, ivec2( 3, 0 ), 0 );
  float metered = clamp( 1.0 - g.z / max( g.x, 0.03 ), 0.0, 0.5 );
  float amount = min( uK.x + uK.y * metered, uK.z ) * s.x * s.z * uCas.w;
  float shade = 0.0;
  if ( reach * amount > 0.001 ) {
    // Mostly covered counts as shade; open sun stays untouched.
    shade = smoothstep( 0.12, 0.72, 1.0 - sunVis( w, 0.4 ) * bakedVis( w, 0.4 ) ) * reach;
    // Karts lose fill in their materials.
    if ( shade > 0.0 ) for ( int i = 0; i < ${KARTS}; i++ ) {
      vec4 k = uKarts[i];
      if ( k.w < 0.5 ) break;
      vec3 o = w - k.xyz;
      shade *= 1.0 - ( 1.0 - smoothstep( 1.2, 1.6, length( o.xz ) ) ) * smoothstep( 0.04, 0.15, o.y ) * ( 1.0 - smoothstep( 1.6, 2.0, o.y ) );
    }
  }
  gl_FragColor = vec4( shade, amount, 0.0, 1.0 );
}`;

export const INSHADE_PARS = /* glsl */ `
uniform sampler2D tInShade;
uniform vec4 uInShade; // x on, y strength, z debug
`;

/** Runs inside camApply once the ground correction is in `y`. */
export const INSHADE_APPLY = /* glsl */ `
  float isKeep = 1.0;
  if ( uInShade.x > 0.5 ) {
    vec4 is = textureLod( tInShade, vUv, 0.0 );
    // Asphalt the metering already treats as shade keeps its level.
    float done = onRoad * smoothstep( 0.15, 0.7, k.z ) * k.w;
    // Grass shades itself.
    float wgt = is.r * ( 1.0 - done ) * flat0 * uInShade.y * ( 1.0 - 0.7 * smoothstep( 0.01, 0.06, src.g - max( src.r, src.b ) ) );
    isKeep = 1.0 - min( is.g, 0.6 ) * wgt * mix( 0.6, 1.0, smoothstep( 0.05, 0.3, y ) ) * mix( 1.0, 1.15, smoothstep( 0.6, 0.95, y ) );
    y *= isKeep;
    if ( uInShade.z > 0.5 ) return vec3( is.r, is.g * 2.0, done );
  }
`;

interface Cascades { map: WebGLRenderTarget | null; intensity: number; autoUpdate: boolean; _matrices?: Matrix4[]; _cascadeData?: Vector4[] }
interface P3 { x: number; y: number; z: number }
interface RaceView { focus: number; pose?(i: number): { pos: P3 }; sim?: { karts?: unknown[] } }

export function createInShade(ctx: RenderContext, fs: Fullscreen) {
  const uniforms = { tInShade: { value: null as Texture | null }, uInShade: { value: new Vector4() } };
  if (!inShadeOn) return { uniforms, run(..._a: unknown[]) {}, dispose() {} };
  (window as unknown as { __shadeGround: unknown }).__shadeGround = inShade;
  const u = {
    tDepth: { value: null as Texture | null }, tSun: { value: null as Texture | null }, tSolve: { value: null as Texture | null },
    uDepth: { value: new Vector4() } as IUniform, uProj: { value: null } as IUniform,
    uView: { value: new Matrix4() }, uSun: { value: [new Matrix4(), new Matrix4(), new Matrix4()] },
    srMask: { value: new Float32Array(68) } as IUniform, srCityPools: { value: null as Texture | null },
    uCas: { value: new Vector4() }, uK: { value: new Vector4() },
    uKarts: { value: Array.from({ length: KARTS }, () => new Vector4()) },
  };
  const mat = pass('inShade', MASK, u);
  let rt: WebGLRenderTarget | null = null, sun: Cascades | null = null;
  return {
    uniforms,
    run(host: Record<string, IUniform>, solve: Texture, ground: number, groundY: number | null, race?: RaceView | null) {
      uniforms.uInShade.value.x = 0;
      if (ground <= 0 || groundY === null || inShade.max <= 0) return;
      sun ??= ((ctx.scene.getObjectByName('sr-sun') as DirectionalLight | undefined)?.shadow as unknown as Cascades | undefined) ?? null;
      const map = sun?.map?.depthTexture;
      if (!sun?._matrices || !sun._cascadeData || !map || map.compareFunction !== LessEqualCompare || !sun.autoUpdate || sun.intensity <= 0) return;
      const img = (host.tDepth!.value as Texture).image as { width: number; height: number };
      const w = Math.max(1, Math.ceil(img.width / 2)), h = Math.max(1, Math.ceil(img.height / 2));
      if (!rt || rt.width !== w || rt.height !== h) {
        rt?.dispose();
        rt = target('inShade', w, h, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter });
      }
      u.tDepth.value = host.tDepth!.value; u.uDepth.value = host.uDepth!.value; u.uProj.value = host.uProj!.value;
      u.tSun.value = map; u.tSolve.value = solve;
      u.uView.value.copy(ctx.camera.matrixWorld);
      for (let i = 0; i < 3; i++) u.uSun.value[i]!.copy(sun._matrices[i]!);
      const c = sun._cascadeData;
      u.uCas.value.set(c[0]!.w, c[1]!.w, c[2]!.w, sun.intensity * ground);
      u.uK.value.set(inShade.base, inShade.follow, inShade.max, groundY);
      const n = race?.pose ? race.sim?.karts?.length ?? 1 : 0, at = ctx.camera.position, list = u.uKarts.value;
      let used = 0;
      for (let j = 0; j < n && used < KARTS; j++) {
        const p = race!.pose!((race!.focus + j) % n)?.pos;
        if (p && Math.abs(p.x - at.x) < 120 && Math.abs(p.z - at.z) < 120) list[used++]!.set(p.x, p.y, p.z, 1);
      }
      if (used < KARTS) list[used]!.w = 0;
      if (sharedUniforms.srMask && sharedUniforms.srCityPools) { u.srMask.value = sharedUniforms.srMask.value; u.srCityPools.value = sharedUniforms.srCityPools.value as Texture; }
      fs.draw(mat, rt);
      uniforms.tInShade.value = rt.texture;
      uniforms.uInShade.value.set(1, inShade.paint, inShade.debug, 0);
    },
    dispose() { rt?.dispose(); mat.dispose(); },
  };
}
