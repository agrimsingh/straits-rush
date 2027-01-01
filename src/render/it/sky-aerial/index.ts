import { Matrix3, Vector3, Vector4 } from 'three';
import type { Camera, ShaderMaterial } from 'three';
import type { EnvState } from '../../lighting/shared';
import { pass } from '../../post/gpu';

/**
 * Restrained aerial perspective on distant towers in fair daylight, fitted to six posed photographs
 * of the Singapore skyline. Up to about 1.2 km those photos show slightly lifted, bluer shadows while
 * contrast holds; only beyond that do towers dissolve into the air.
 *
 * It runs on the output of the post composite, after exposure and the camera response have metered
 * the frame, so the foreground keeps exactly the light it had.
 * `?it=0` or `?it.sky-aerial=0` turns it off; `?it.sky-aerial=<variant>` picks another variant.
 */
type V3 = [number, number, number];
export interface SkyAerial {
  /** Where the air begins (m), how gently it eases in (m) and the length over which it builds (m). */
  start: number; ease: number; len: number;
  /** Display-space lift of dark tones and how fast it falls off toward white. */
  lift: number; fall: number;
  /** Contrast and colour restored around the midtones. */
  con: number; sat: number;
  /** Blue shift, its direction and the share kept in highlights. */
  blue: number; tint: V3; hi: number;
  /** Extra lift toward the sun. */
  sun: number;
  /** Share applied to surfaces near sea level, where water lies. */
  low: number;
  /** The far veil: where it begins, how it builds, its limit and colour. */
  from: number; flen: number; fmax: number; veil: V3;
}

export const SKY_AERIAL_VARIANTS: Record<string, SkyAerial> = {
  clear: { start: 280, ease: 3, len: 1000, lift: 0.15, fall: 2.2, con: 0.28, sat: 0.3, blue: 0.19, tint: [-0.5, 0.05, 0.5], hi: 0.45, sun: 0.2, low: 0.3, from: 1250, flen: 900, fmax: 0.7, veil: [0.56, 0.64, 0.73] },
  fit: { start: 280, ease: 3, len: 1000, lift: 0.2, fall: 1.6, con: 0.2, sat: 0.15, blue: 0.22, tint: [-0.5, 0.05, 0.5], hi: 0.4, sun: 0.25, low: 0.4, from: 1300, flen: 900, fmax: 0.7, veil: [0.53, 0.62, 0.72] },
  crisp: { start: 280, ease: 3, len: 900, lift: 0.1, fall: 3.0, con: 0.35, sat: 0.5, blue: 0.2, tint: [-0.55, 0.08, 0.5], hi: 0.6, sun: 0.1, low: 0.2, from: 1500, flen: 1000, fmax: 0.6, veil: [0.6, 0.67, 0.75] },
};
const DEFAULT = 'clear';

const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
const asked = q?.get('it.sky-aerial') ?? '';
export const skyAerial = {
  on: !!q && q.get('it') !== '0' && asked !== '0',
  look: { ...(Object.hasOwn(SKY_AERIAL_VARIANTS, asked) ? SKY_AERIAL_VARIANTS[asked]! : SKY_AERIAL_VARIANTS[DEFAULT]!) },
};

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lum = (c: V3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** 1 in dry fair daylight; 0 at dusk and night, in rain, under overcast and in the haze preset. */
export function skyAerialWeight(e: Pick<EnvState, 'overcast' | 'rain' | 'haze'>, sunY: number): number {
  if (!Number.isFinite(sunY)) return 0;
  return sm(0.12, 0.35, sunY) * (1 - sm(0.05, 0.4, e.rain || 0)) * (1 - sm(1.8, 3, e.haze || 1)) * (1 - sm(0.2, 0.7, e.overcast || 0));
}

const GLSL = /* glsl */ `
uniform vec4 uAerA; // x weight, y start, z ease, w 1/len
uniform vec4 uAerB; // x lift, y fall, z contrast, w saturation
uniform vec4 uAerC; // rgb blue shift, w share in highlights
uniform vec4 uAerD; // x veil start, y 1/len, z veil limit
uniform vec4 uAerE; // rgb veil, w share near sea level
uniform vec4 uAerS; // xyz toward the sun, w extra lift
uniform mat3 uAerR;
uniform float uAerY;
float aerBuild( float x, float ease, float k ) { x = max( x, 0.0 ); return 1.0 - exp( -x * x / ( x + ease ) * k ); }
vec3 aerApply( vec3 src ) {
  float d = linearDepth( texelFetch( tDepth, ivec2( gl_FragCoord.xy ), 0 ).r );
  if ( d >= uDepth.w * 0.995 ) return src;
  vec3 v = vec3( ( vUv * 2.0 - 1.0 ) * uProj.xy, -1.0 ) * d;
  float dist = length( v );
  if ( dist <= uAerA.y ) return src;
  vec3 w = uAerR * v;
  // Hand back to the scene fog where it closes on the horizon.
  float k = uAerA.x * ( 1.0 - smoothstep( 0.55, 0.92, d / uDepth.w ) ) * mix( uAerE.w, 1.0, smoothstep( 1.5, 4.0, uAerY + w.y ) );
  float s = aerBuild( dist - uAerA.y, uAerA.z, uAerA.w ) * k;
  vec3 c = clamp( src, 0.0, 1.0 );
  float l = dot( c, W709 );
  float fwd = max( dot( w / dist, uAerS.xyz ), 0.0 );
  float y = l + s * ( uAerB.x * ( 1.0 + uAerS.w * fwd * fwd ) * pow( 1.0 - l, uAerB.y ) + uAerB.z * ( l - 0.35 ) );
  y = clamp( y, 0.0, 1.0 );
  float tw = mix( 1.0, uAerC.w, clamp( l / 0.8, 0.0, 1.0 ) );
  vec3 dv = ( c - l ) * ( 1.0 + uAerB.w * s ) + uAerC.rgb * ( s * tw );
  float mx = max( dv.r, max( dv.g, dv.b ) ), mn = min( dv.r, min( dv.g, dv.b ) );
  dv *= min( 1.0, min( ( 1.0 - y ) / max( mx, 1e-4 ), y / max( -mn, 1e-4 ) ) );
  float f = aerBuild( dist - uAerD.x, 600.0, uAerD.y ) * uAerD.z * k;
  return mix( y + dv, uAerE.rgb, f );
}
`;

/** The composite with aerial perspective on its output, or null if its shape changed. */
export function foldAerial(src: string): string | null {
  const OUT = 'gl_FragColor = vec4( o, 1.0 );';
  const main = src.lastIndexOf('void main()'), out = src.lastIndexOf(OUT);
  if (main < 0 || out < main || !src.includes('tDepth')) return null;
  return src.slice(0, main) + GLSL + src.slice(main, out) + 'o = aerApply( o );\n  ' + src.slice(out);
}

export function createSkyAerial(env: EnvState) {
  const v4 = () => ({ value: new Vector4() });
  const u = { uAerA: v4(), uAerB: v4(), uAerC: v4(), uAerD: v4(), uAerE: v4(), uAerS: v4(), uAerR: { value: new Matrix3() }, uAerY: { value: 0 } };
  const made = new Map<ShaderMaterial, ShaderMaterial>();
  const sun = new Vector3();
  return {
    /** The composite to draw this frame: `host` itself whenever the effect is off. */
    wrap(host: ShaderMaterial, cam: Camera, indoor: number): ShaderMaterial {
      const w = skyAerial.on ? skyAerialWeight(env, env.sunDir?.y ?? NaN) * (1 - sm(0.5, 1, indoor)) : 0;
      if (w <= 0.001) return host;
      let m = made.get(host);
      if (!m) {
        const src = foldAerial(host.fragmentShader);
        m = src ? pass(`${host.name}.aerial`, src, { ...host.uniforms, ...u }, host.defines as Record<string, number>, host.vertexShader) : host;
        made.set(host, m);
      }
      const L = skyAerial.look, tl = lum(L.tint);
      u.uAerA.value.set(w, L.start, Math.max(L.ease, 1), 1 / Math.max(L.len, 1));
      u.uAerB.value.set(L.lift, L.fall, L.con, L.sat);
      u.uAerC.value.set((L.tint[0] - tl) * L.blue, (L.tint[1] - tl) * L.blue, (L.tint[2] - tl) * L.blue, L.hi);
      u.uAerD.value.set(L.from, 1 / Math.max(L.flen, 1), L.fmax, 0);
      u.uAerE.value.set(L.veil[0], L.veil[1], L.veil[2], L.low);
      sun.copy(env.sunDir).normalize();
      u.uAerS.value.set(sun.x, sun.y, sun.z, L.sun);
      u.uAerR.value.setFromMatrix4(cam.matrixWorld);
      u.uAerY.value = cam.matrixWorld.elements[13]!;
      return m;
    },
    dispose() { for (const [h, m] of made) if (m !== h) m.dispose(); made.clear(); },
  };
}
