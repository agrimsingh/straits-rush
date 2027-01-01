import { HalfFloatType, LinearFilter, RGBAFormat, Vector4 } from 'three';
import type { Camera, IUniform, Texture, WebGLRenderTarget } from 'three';
import { pass, target, uniforms, type Fullscreen } from '../../post/gpu';
import type { PostOverlay } from '../../post';

const COMMON = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc;
uniform highp sampler2D tDepth;
uniform vec4 uDepth;
uniform vec3 uProj;
uniform vec4 uFocus;  // xy focus of expansion, z aspect, w time
uniform vec4 uBlur;   // x length, y inner, z outer, w share left at infinity
uniform vec4 uKart;   // xy centre, z radius in half-heights, w view depth
uniform vec4 uLook;   // x streakiness, y vignette, z contrast
uniform vec4 uHit;    // x desaturation, y edge darkening
uniform vec4 uDir;    // xy side the impact came from, z bias toward it, w smear length
// 1 on the side of the impact, lower opposite it.
float facing( vec2 uv ) {
  vec2 q = ( uv - 0.5 ) * 2.0;
  return mix( 1.0, clamp( 0.55 + 0.75 * dot( q, uDir.xy ), 0.15, 1.3 ), uDir.z );
}

float depthAt( vec2 uv ) {
  float raw = textureLod( tDepth, uv, 0.0 ).r;
  if ( uProj.z > 0.5 ) return raw >= 0.999999 ? uDepth.w : min( exp2( raw * uDepth.x ) - 1.0, uDepth.w );
  float den = raw + uDepth.y;
  return clamp( uDepth.x / ( abs( den ) < 1e-12 ? 1e-12 : den ), 0.0, uDepth.w );
}
float kartDist( vec2 uv ) { return length( ( uv - uKart.xy ) * vec2( uFocus.z, 1.15 ) * 2.0 ) / max( uKart.z, 1e-3 ); }
// 1 at the left and right edges of the frame.
float rim( vec2 d ) { return length( vec2( d.x * 2.0, d.y / 0.62 ) ); }
`;

// Half resolution: radial gather. Alpha carries the blur weight.
const GATHER = COMMON + /* glsl */ `
float hash( float n ) { return fract( sin( n * 127.1 ) * 43758.5453 ); }
float noise1( float x ) { float i = floor( x ), f = fract( x ); return mix( hash( i ), hash( i + 1.0 ), f * f * ( 3.0 - 2.0 * f ) ); }

void main() {
  vec2 d = vUv - uFocus.xy;
  float m = smoothstep( uBlur.y, uBlur.z, rim( d ) );
  float len = 0.0;
  if ( m > 0.002 ) {
    float z = depthAt( vUv );
    float ang = atan( d.y, d.x * uFocus.z );
    float streak = noise1( ang * 30.0 + uFocus.w * 2.5 ) * 0.7 + noise1( ang * 80.0 - uFocus.w * 4.0 ) * 0.3;
    float keep = ( 1.0 - smoothstep( 0.9, 1.7, kartDist( vUv ) ) ) * mix( 0.7, 1.0, 1.0 - smoothstep( uKart.w + 1.5, uKart.w + 4.0, z ) );
    len = uBlur.x * m * mix( 1.0, uBlur.w, smoothstep( 20.0, 150.0, z ) ) * mix( 1.0, 0.5 + streak, uLook.x ) * ( 1.0 - keep );
  }
  vec2 smear = vec2( 0.0 );
  if ( uDir.w > 0.0 ) {
    smear = vec2( uDir.x / uFocus.z, uDir.y ) * uDir.w * smoothstep( 0.3, 1.0, rim( d ) ) * smoothstep( 0.9, 1.6, kartDist( vUv ) );
  }
  float total = len + length( smear );
  if ( total < 0.001 ) { vec3 c = textureLod( tSrc, vUv, 0.0 ).rgb; gl_FragColor = vec4( c * c, 0.0 ); return; }
  float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  vec3 acc = vec3( 0.0 ); float wsum = 0.0;
  for ( int i = 0; i < TAPS; i++ ) {
    float t = ( float( i ) + j ) / float( TAPS ) - 0.5;
    vec2 uv = vUv + d * ( len * ( t - 0.1 ) ) + smear * t;
    vec3 c = textureLod( tSrc, uv, 0.0 ).rgb;
    // Keep the kart from smearing outward.
    float w = ( 0.02 + smoothstep( 0.7, 1.1, kartDist( uv ) ) ) * ( 1.0 - abs( t ) );
    acc += c * c * w; wsum += w;
  }
  gl_FragColor = vec4( acc / wsum, smoothstep( 0.001, 0.012, total ) );
}`;

const FRAG = COMMON + /* glsl */ `
uniform sampler2D tBlur;
void main() {
  vec3 c = textureLod( tSrc, vUv, 0.0 ).rgb;
  if ( uBlur.x > 0.0 || uDir.w > 0.0 ) {
    vec4 b = textureLod( tBlur, vUv, 0.0 );
    if ( b.a > 0.0 ) c = mix( c, sqrt( b.rgb ), b.a );
  }
  vec2 e = vUv - 0.5;
  float edge = smoothstep( 0.08, 0.5, dot( e, e ) );
  float side = facing( vUv );
  float reach = max( edge, uDir.z * smoothstep( 0.2, 1.0, dot( e * 2.0, uDir.xy ) ) );
  c *= 1.0 - min( 0.8, uLook.y * edge + uHit.y * side * reach );
  float l = dot( c, vec3( 0.299, 0.587, 0.114 ) );
  c = mix( c, vec3( l ), min( 1.0, uHit.x * ( 0.75 + 0.25 * edge ) * mix( 1.0, side, 0.5 ) ) );
  c = mix( c, c * c * ( 3.0 - 2.0 * c ), uLook.z );
  gl_FragColor = vec4( clamp( c, 0.0, 1.0 ), 1.0 );
}`;

/** Per-frame inputs of the screen pass. */
export interface ScreenState {
  blur: number; inner: number; outer: number; far: number; streak: number;
  focusX: number; focusY: number;
  kartX: number; kartY: number; kartR: number; kartDepth: number;
  vignette: number; contrast: number;
  desat: number; shade: number;
  dirX: number; dirY: number; bias: number; smear: number;
  time: number;
}

export const screenState = (): ScreenState => ({
  blur: 0, inner: 0.4, outer: 1, far: 0.5, streak: 0, focusX: 0.5, focusY: 0.55, kartX: 0.5, kartY: 0.3, kartR: 0.3, kartDepth: 6,
  vignette: 0, contrast: 0, desat: 0, shade: 0, dirX: 0, dirY: 0, bias: 0, smear: 0, time: 0,
});

export const screenActive = (s: ScreenState) => s.blur > 0.002 || s.vignette > 0.005 || s.desat > 0.005 || s.shade > 0.005 || s.smear > 0.0005;

const FMT = { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter };

/** Peripheral radial blur and impact pulse, drawn after anti-aliasing. */
export class FeelScreen implements PostOverlay {
  readonly s = screenState();
  private rt: WebGLRenderTarget | null = null;
  private half: WebGLRenderTarget | null = null;
  private u = uniforms({
    tSrc: null as Texture | null, tBlur: null as Texture | null, tDepth: null as Texture | null, uDepth: new Vector4(), uProj: new Vector4(),
    uFocus: new Vector4(), uBlur: new Vector4(), uKart: new Vector4(), uLook: new Vector4(), uHit: new Vector4(), uDir: new Vector4(),
  });
  private gather; private mat;

  constructor(private camera: Camera, taps: number) {
    this.gather = pass('feelGather', GATHER, this.u, { TAPS: taps });
    this.mat = pass('feel', FRAG, this.u);
  }

  begin(w: number, h: number, camera: Camera) {
    if (camera !== this.camera || !screenActive(this.s)) return null;
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    if (!this.rt || !this.half) {
      this.rt = target('feel', w, h, FMT); this.half = target('feelBlur', hw, hh, FMT);
      this.u.tSrc.value = this.rt.texture; this.u.tBlur.value = this.half.texture;
    } else if (this.rt.width !== w || this.rt.height !== h) { this.rt.setSize(w, h); this.half.setSize(hw, hh); }
    return this.rt;
  }

  end(fs: Fullscreen, depth: Texture, uDepth: IUniform, uProj: IUniform, to: WebGLRenderTarget | null, face: number, mip: number) {
    const s = this.s, u = this.u, rt = this.rt!;
    u.tDepth.value = depth; u.uDepth.value = uDepth.value; u.uProj.value = uProj.value;
    u.uFocus.value.set(s.focusX, s.focusY, rt.width / rt.height, s.time % 600);
    u.uBlur.value.set(s.blur > 0.002 ? s.blur : 0, s.inner, Math.max(s.inner + 0.05, s.outer), s.far);
    u.uKart.value.set(s.kartX, s.kartY, s.kartR, s.kartDepth);
    u.uLook.value.set(s.streak, s.vignette, s.contrast, 0);
    u.uHit.value.set(s.desat, s.shade, 0, 0);
    u.uDir.value.set(s.dirX, s.dirY, s.bias, s.smear > 0.0005 ? s.smear : 0);
    if (u.uBlur.value.x > 0 || u.uDir.value.w > 0) fs.draw(this.gather, this.half);
    fs.draw(this.mat, to, face, mip);
  }

  dispose() { this.rt?.dispose(); this.half?.dispose(); this.rt = this.half = null; this.gather.dispose(); this.mat.dispose(); }
}
