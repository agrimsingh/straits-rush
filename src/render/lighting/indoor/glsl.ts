export const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }
`;

const COMMON = /* glsl */ `
#define W709 vec3( 0.2126, 0.7152, 0.0722 )
vec3 clean( vec3 c ) {
  uvec3 e = floatBitsToUint( c ) & 0x7f800000u;
  if ( any( equal( e, uvec3( 0x7f800000u ) ) ) ) c = vec3( 0.0 );
  return clamp( c, 0.0, 4096.0 );
}
bool bad( float x ) { return ( floatBitsToUint( x ) & 0x7f800000u ) == 0x7f800000u; }
`;

const DEPTH = /* glsl */ `
uniform vec4 uDepth; // x, y: d = x / (raw + y); z: 1 for log depth; w: far
uniform vec2 uProj;
uniform sampler2D tDepth;
float D( vec2 uv ) {
  float raw = textureLod( tDepth, uv, 0.0 ).r;
  if ( uDepth.z > 0.5 ) return raw >= 0.999999 ? 2000.0 : min( exp2( raw * uDepth.x ) - 1.0, 2000.0 );
  float den = raw + uDepth.y;
  return clamp( uDepth.x / ( abs( den ) < 1e-12 ? 1e-12 : den ), 0.0, 2000.0 );
}
// View space with +z into the screen.
vec3 viewPos( vec2 uv, float d ) { return vec3( ( uv * 2.0 - 1.0 ) * uProj * d, d ); }
vec3 normalAt( vec2 uv, vec3 P, vec2 t ) {
  vec2 ex = vec2( t.x, 0.0 ), ey = vec2( 0.0, t.y );
  float dl = D( uv - ex ), dr = D( uv + ex ), dd = D( uv - ey ), du = D( uv + ey );
  vec3 tx = abs( dr - P.z ) < abs( dl - P.z ) ? viewPos( uv + ex, dr ) - P : P - viewPos( uv - ex, dl );
  vec3 ty = abs( du - P.z ) < abs( dd - P.z ) ? viewPos( uv + ey, du ) - P : P - viewPos( uv - ey, dd );
  vec3 n = cross( ty, tx );
  return dot( n, n ) > 1e-14 ? normalize( n ) : vec3( 0.0, 0.0, -1.0 );
}
`;

/**
 * One ping-ponged atlas holds everything the per-pixel stage needs, so a live frame costs a
 * single extra pass. State and the wide light field read the previous frame's cells.
 *   cells  (0, 0)   48x27  rgb mean radiance in base-exposed units, a mean log2 luminance
 *   state  (50, 0)  4x1
 *   light  (0, 30)  96x54  rgb multiplier on received light
 */
export const CW = 48, CH = 27, LW = 96, LH = 54, LY = 30, SX = 50, AW = 96, AH = LY + LH;
const f1 = (x: number) => x.toFixed(1);

const ATLAS = /* glsl */ `
const vec2 CELLS = vec2( ${f1(CW)}, ${f1(CH)} );
const vec2 LIGHTS = vec2( ${f1(LW)}, ${f1(LH)} );
vec4 cellAt( sampler2D t, vec2 uv ) { return textureLod( t, clamp( uv * CELLS, vec2( 0.5 ), CELLS - 0.5 ) / vec2( ${f1(AW)}, ${f1(AH)} ), 0.0 ); }
vec4 stateAt( sampler2D t, int i ) { return texelFetch( t, ivec2( ${SX} + i, 0 ), 0 ); }
`;

const SHADE = /* glsl */ `
uniform vec3 uUp;      // world up in view space
uniform vec4 uLight;   // x falloff, y bounce, z ceiling stops, w reach
uniform vec4 uLight2;  // y fixture weight, z mean fixture pool in view
vec3 soft( vec3 c, float ref ) { return c / ( 1.0 + dot( c, W709 ) / ( ref * 8.0 ) ); }
// Redistributes light around the frame mean: pools near sources, dimmer away from them.
vec3 shade( vec3 seen, float ref, vec2 illum, float facing ) {
  vec3 grey = vec3( exp2( illum.x ), 1.0, exp2( illum.y ) ); grey /= dot( grey, W709 );
  float sl = max( dot( seen, W709 ), 1e-5 );
  float rel = clamp( log2( sl / ( ref * 1.25 ) ), -2.0, 2.0 );
  float g = rel * uLight.x - uLight.z * facing;
  vec3 chroma = clamp( seen / sl / grey, 0.6, 1.6 );
  return exp2( g ) * mix( vec3( 1.0 ), chroma, uLight.y );
}
`;

/**
 * State:
 * 0: x total ev, y metered mean (base log2), z spread below, w spread above
 * 1: xy white balance correction (log2 R/G, B/G), zw measured cast
 * 2: rgb gain * white balance, a pivot (log2, output units)
 * 3: x slope below, y slope above, z mean luminance (base units), w metered mean (base log2)
 */
export const AUX = COMMON + DEPTH + ATLAS + SHADE + /* glsl */ `
uniform sampler2D tPrev;
uniform sampler2D tColor;
uniform sampler2D tAO;
uniform sampler2D tExposure;
uniform vec4 uExp;   // x key log2, y strength, z min ev, w max ev
uniform vec4 uExp2;  // x fixed bias, y host exposure without adaptation, z base, w auto
uniform vec4 uTone;  // xy target spread, z max slope below, w max slope above
uniform vec2 uToneMin;
uniform vec4 uWB;    // xy target cast, z strength, w limit
uniform vec4 uTime;  // x dt, y snap, z weight, w hold
uniform float uAOK;
uniform float uHold; // stops that absorb a step in base exposure at a threshold
uniform float uKnee; // share at which the GI mask is a full receiver; 0 for the stock AO mask

vec4 cells( vec2 uv ) {
  vec3 acc = vec3( 0.0 ); float lg = 0.0;
  for ( int y = 0; y < 3; y++ ) for ( int x = 0; x < 3; x++ ) {
    vec2 p = uv + ( vec2( x, y ) - 1.0 ) / ( 3.0 * CELLS );
    vec4 s = textureLod( tColor, p, 0.0 );
    vec3 c = clean( s.rgb ) * uExp2.z;
    // Meter what the composite will show, after the host's occlusion or GI.
    if ( uAOK > 0.0 ) {
      vec4 g = textureLod( tAO, p, 0.0 );
      float sh = clamp( 1.0 - s.a, 0.0, 1.0 );
      if ( uKnee > 0.0 ) {
        float rv = clamp( sh / uKnee, 0.0, 1.0 ), ind = clamp( ( sh - uKnee ) / ( 1.0 - uKnee ), 0.0, 1.0 );
        float l0 = dot( c, W709 );
        vec3 add = clean( g.rgb ) * uExp2.z * 0.24 * rv;
        add *= min( 1.0, 0.35 * l0 / max( dot( add, W709 ), 1e-5 ) );
        c = c * max( 1.0 - min( rv * mix( 0.35, 1.0, ind ) * uAOK, 1.0 ) * ( 1.0 - clamp( g.a, 0.0, 1.0 ) ), 0.0 ) + add;
      } else c *= max( 1.0 - sh * uAOK * ( 1.0 - g.r ), 0.0 );
    }
    float l = dot( c, W709 );
    lg += clamp( log2( max( l, 1e-5 ) ), -9.0, 2.0 );
    acc += c / ( 1.0 + l / 6.0 );
  }
  return vec4( acc / 9.0, lg / 9.0 );
}

const int NX = 12, NY = 8;
vec2 tapUv( int x, int y ) { return ( vec2( x, y ) + 0.5 ) / vec2( NX, NY ); }
vec4 tap( vec2 uv ) { vec2 o = 1.0 / CELLS; return 0.5 * ( cellAt( tPrev, uv + o ) + cellAt( tPrev, uv - o ) ); }
float centre( vec2 uv ) { vec2 q = ( uv - vec2( 0.5, 0.48 ) ) * vec2( 1.5, 1.8 ); return max( 1.0 - dot( q, q ), 0.15 ); }

vec4 adapt( int i ) {
  float sum = 0.0, ws = 0.0;
  for ( int y = 0; y < NY; y++ ) for ( int x = 0; x < NX; x++ ) {
    vec2 uv = tapUv( x, y ); float w = centre( uv );
    float v = tap( uv ).a;
    sum += v * w; ws += w;
  }
  // One reweighting step pulls the centre toward the dominant mid-tones, like a median.
  float m0 = sum / ws; sum = ws = 0.0;
  for ( int y = 0; y < NY; y++ ) for ( int x = 0; x < NX; x++ ) {
    vec2 uv = tapUv( x, y ); float v = tap( uv ).a, d = v - m0;
    float w = centre( uv ) / ( 1.0 + d * d * ( d < 0.0 ? 1.5 : 0.5 ) );
    sum += v * w; ws += w;
  }
  m0 = sum / ws;
  float s1 = 0.0, w1 = 0.0, lo = 0.0, wl = 0.0, hi = 0.0, wh = 0.0, wc = 0.0;
  vec2 illum = vec2( 0.0 );
  for ( int y = 0; y < NY; y++ ) for ( int x = 0; x < NX; x++ ) {
    vec2 uv = tapUv( x, y ); vec4 s = tap( uv );
    float d = s.a - m0;
    float t = centre( uv ) / ( 1.0 + d * d * ( d < 0.0 ? 1.5 : 0.5 ) );
    s1 += s.a * t; w1 += t;
    if ( d < 0.0 ) { lo += min( d * d, 16.0 ); wl += 1.0; } else { hi += min( d * d, 16.0 ); wh += 1.0; }
    vec3 c = max( s.rgb, vec3( 1e-5 ) );
    vec2 ch = log2( c.rb / c.g );
    float cw = exp( -dot( ch, ch ) * 6.0 ) * smoothstep( -2.0, -0.5, d ) * ( 1.0 - smoothstep( 2.0, 3.5, d ) );
    illum += ch * cw; wc += cw;
  }
  float m = s1 / max( w1, 1e-4 );
  vec2 spread = vec2( sqrt( lo / max( wl, 1.0 ) ), sqrt( hi / max( wh, 1.0 ) ) );
  // Shrink toward neutral when few cells are trustworthy.
  illum /= wc + 4.0;
  vec2 corr = clamp( ( uWB.xy - illum ) * uWB.z, -uWB.w, uWB.w );
  bool adaptOn = uExp2.w > 0.5;
  float ev = adaptOn ? clamp( ( uExp.x - m ) * uExp.y, uExp.z, uExp.w ) + uExp2.x : 0.0;

  vec4 p0 = stateAt( tPrev, 0 ), p1 = stateAt( tPrev, 1 );
  vec4 now0 = vec4( ev, m, spread ), now1 = vec4( corr, illum );
  if ( uTime.y < 0.5 && !bad( p0.x ) && !bad( p1.x ) ) {
    float live = uTime.w > 0.5 ? 0.0 : 1.0;
    float d = ev - p0.x;
    d = sign( d ) * max( abs( d ) - 0.03, 0.0 );
    float stepEv = clamp( d * ( 1.0 - exp( -uTime.x * ( d > 0.0 ? 1.4 : 2.4 ) ) ), -2.5 * uTime.x, 2.5 * uTime.x );
    float k = live * ( 1.0 - exp( -uTime.x * 1.8 ) );
    now0 = vec4( p0.x + stepEv * live, mix( p0.yzw, now0.yzw, k ) );
    now1 = mix( p1, now1, k * 0.6 );
  }
  if ( i == 0 ) return now0;
  if ( i == 1 ) return now1;
  float hostEv = adaptOn ? log2( max( texelFetch( tExposure, ivec2( 0 ), 0 ).r, 1e-6 ) / uExp2.y ) : 0.0;
  float gain = ( now0.x - hostEv ) * uTime.z + uHold;
  if ( i == 2 ) {
    vec3 wb = vec3( exp2( now1.x ), 1.0, exp2( now1.y ) );
    wb = mix( vec3( 1.0 ), wb / dot( wb, W709 ), uTime.z );
    return vec4( wb * exp2( gain ), now0.y - log2( uExp2.z ) + gain );
  }
  vec2 k = clamp( uTone.xy / max( now0.zw, vec2( 0.2 ) ), uToneMin, uTone.zw );
  return vec4( 1.0 + ( k - 1.0 ) * uTime.z, exp2( now0.y ), now0.y );
}

vec4 light( vec2 uv ) {
  float d = D( uv );
  if ( d > 400.0 ) return vec4( 1.0 );
  // Too coarse for normals: overhead surfaces are found by height above the eye.
  vec3 P = viewPos( uv, d );
  float up = dot( P, uUp );
  float over = smoothstep( 0.8, 2.2, up ) * smoothstep( 0.05, 0.35, up / length( P ) ) * 0.8;
  float ref = max( stateAt( tPrev, 3 ).z, 1e-4 );
  // Reach in metres, bounded on screen.
  float rad = clamp( uLight.w * 0.75 / ( uProj.y * d ), 0.08, 0.25 );
  vec2 sc = vec2( rad * uProj.y / uProj.x, rad );
  vec3 acc = soft( cellAt( tPrev, uv ).rgb, ref ); float ws = 1.0;
  for ( int i = 0; i < 12; i++ ) {
    float r = sqrt( ( float( i ) + 0.5 ) / 12.0 ), a = float( i ) * 2.39996;
    float w = 1.0 - 0.7 * r;
    acc += soft( cellAt( tPrev, uv + vec2( cos( a ), sin( a ) ) * r * sc ).rgb, ref ) * w; ws += w;
  }
  vec3 mult = shade( acc / ws, ref, stateAt( tPrev, 1 ).zw, over );
  return vec4( mix( mult, vec3( 1.0 ), smoothstep( 120.0, 300.0, d ) ), 1.0 );
}

void main() {
  ivec2 p = ivec2( gl_FragCoord.xy );
  gl_FragColor = vec4( 1.0 );
  if ( p.y >= ${LY} ) {
    #ifdef COARSE
      gl_FragColor = light( ( vec2( p - ivec2( 0, ${LY} ) ) + 0.5 ) / LIGHTS );
    #endif
  } else if ( p.x < ${CW} && p.y < ${CH} ) gl_FragColor = cells( ( vec2( p ) + 0.5 ) / CELLS );
  else if ( p.y == 0 && p.x >= ${SX} && p.x < ${SX + 4} ) gl_FragColor = adapt( p.x - ${SX} );
}`;

export const MAX_FIXTURES = 12;

/**
 * Geometry-aware shaping for high and ultra, layered over the host's global illumination, which
 * owns contact shading and traced bounce. Output: rgb multiplier, a depth.
 */
export const SHAPE = COMMON + DEPTH + ATLAS + SHADE + /* glsl */ `
varying vec2 vUv;
uniform sampler2D tAux;
uniform vec2 uTexel;
#if FIXTURES > 0
uniform vec4 uFixA[FIXTURES]; // xyz, w range
uniform vec4 uFixB[FIXTURES]; // xyz, w strength
uniform vec4 uFixC[FIXTURES]; // rgb, w focus
#endif

void main() {
  float d = D( vUv );
  if ( d > 400.0 ) { gl_FragColor = vec4( 1.0, 1.0, 1.0, d ); return; }
  vec3 P = viewPos( vUv, d );
  vec3 N = normalAt( vUv, P, uTexel );
  // Only trust the orientation where a wider baseline agrees, which skips thin rails and edges.
  vec3 N2 = normalAt( vUv, P, uTexel * 4.0 );
  float over = smoothstep( 0.2, 0.9, -dot( N, uUp ) ) * smoothstep( 0.2, 0.8, -dot( N2, uUp ) );
  float ref = max( stateAt( tAux, 3 ).z, 1e-4 );
  float rad = clamp( uLight.w * 0.5 / ( uProj.y * d ), 0.05, 0.2 );
  vec2 sc = vec2( rad * uProj.y / uProj.x, rad );
  vec3 acc = soft( cellAt( tAux, vUv ).rgb, ref ); float ws = 1.0;
  for ( int i = 0; i < 8; i++ ) {
    float r = sqrt( ( float( i ) + 0.5 ) / 8.0 ), a = float( i ) * 2.39996;
    float w = 1.0 - 0.6 * r;
    acc += soft( cellAt( tAux, vUv + vec2( cos( a ), sin( a ) ) * r * sc ).rgb, ref ) * w; ws += w;
  }
  vec3 mult = shade( acc / ws, ref, stateAt( tAux, 1 ).zw, over );

#if FIXTURES > 0
  vec3 fx = vec3( 0.0 );
  for ( int i = 0; i < FIXTURES; i++ ) {
    if ( uFixB[i].w <= 0.0 ) break;
    vec3 A = uFixA[i].xyz, ab = uFixB[i].xyz - A;
    vec3 F = A + ab * clamp( dot( P - A, ab ) / max( dot( ab, ab ), 1e-4 ), 0.0, 1.0 );
    vec3 v = F - P;
    float l2 = dot( v, v ) + 1e-3, r2 = uFixA[i].w * uFixA[i].w;
    vec3 dir = v * inversesqrt( l2 );
    float win = clamp( 1.0 - l2 / r2, 0.0, 1.0 );
    float down = mix( 1.0, clamp( dot( dir, uUp ) * 1.2 + 0.1, 0.0, 1.0 ), uFixC[i].w );
    float lam = clamp( dot( N, dir ) * 0.7 + 0.3, 0.0, 1.0 );
    fx += uFixC[i].rgb * ( uFixB[i].w * win * win * down * lam / ( 1.0 + l2 / ( 0.15 * r2 ) ) );
  }
  float fl = dot( fx, W709 );
  float pool = fl / ( fl + 0.35 );
  vec3 fc = fl > 1e-4 ? fx / fl : vec3( 1.0 );
  mult *= mix( vec3( 1.0 ), exp2( ( pool - uLight2.z ) * 0.6 ) * mix( vec3( 1.0 ), clamp( fc, 0.7, 1.4 ), 0.5 * pool ), uLight2.y );
#endif
  gl_FragColor = vec4( mix( mult, vec3( 1.0 ), smoothstep( 120.0, 300.0, d ) ), d );
}`;

export interface ApplyFlags { light: 'none' | 'coarse' | 'fine'; contact: boolean }

/** Per-pixel stage. Every name is prefixed so it can live inside a host shader. */
export function applyGlsl(f: ApplyFlags): string {
  const light = f.light === 'coarse'
    ? `vec3 mult = textureLod( tSrInAux, ( clamp( uv * vec2( ${f1(LW)}, ${f1(LH)} ), vec2( 0.5 ), vec2( ${f1(LW - 0.5)}, ${f1(LH - 0.5)} ) ) + vec2( 0.0, ${f1(LY)} ) ) / vec2( ${f1(AW)}, ${f1(AH)} ), 0.0 ).rgb;`
    : f.light === 'fine' ? `
  ivec2 sz = textureSize( tSrInLight, 0 );
  vec2 h = uv * vec2( sz ) - 0.5;
  ivec2 b = ivec2( floor( h ) ); vec2 fr = h - vec2( b );
  float d = srInDepth( texelFetch( tSrInDepth, ivec2( uv * uSrInSize ), 0 ).r );
  vec3 acc = vec3( 0.0 ); float ws = 0.0;
  for ( int i = 0; i < 4; i++ ) {
    ivec2 o = ivec2( i & 1, i >> 1 );
    vec4 s = texelFetch( tSrInLight, clamp( b + o, ivec2( 0 ), sz - 1 ), 0 );
    vec2 bw = mix( 1.0 - fr, fr, vec2( o ) );
    float w = bw.x * bw.y * ( exp2( -abs( s.a - d ) / ( d * 0.03 + 0.03 ) ) + 1e-3 );
    acc += s.rgb * w; ws += w;
  }
  vec3 mult = acc / ws;` : '';
  return /* glsl */ `
uniform sampler2D tSrInAux;
uniform sampler2D tSrInLight;
uniform sampler2D tSrInAO;
uniform sampler2D tSrInDepth;
uniform vec2 uSrInSize;
uniform vec4 uSrInDepth;
uniform vec4 uSrInA; // x contact, y unmasked, z glow stops, w weight
uniform vec4 uSrInB; // x saturation, y tame, z highlight lift, w 1 when the AO mask is valid
uniform vec4 uSrInC; // x stops added to open sky, y local contrast, z gain on host GI bounce, w GI mask knee or 0
#define SRIN_W vec3( 0.2126, 0.7152, 0.0722 )
float srInDepth( float raw ) {
  if ( uSrInDepth.z > 0.5 ) return raw >= 0.999999 ? uSrInDepth.w : min( exp2( raw * uSrInDepth.x ) - 1.0, uSrInDepth.w );
  float den = raw + uSrInDepth.y;
  return clamp( uSrInDepth.x / ( abs( den ) < 1e-12 ? 1e-12 : den ), 0.0, uSrInDepth.w );
}
// Log tone curve around the metered mean, eased at both ends so blacks keep detail.
float srInCurve( float x, vec2 k ) {
  float dl = ( ( x < 0.0 ? k.x : k.y ) - 1.0 ) * x;
  float lim = x < 0.0 ? 1.3 : 2.4;
  dl = lim * dl / sqrt( lim * lim + dl * dl );
  return dl + uSrInB.z * smoothstep( 0.7, 2.6, x ) * uSrInA.w;
}
float srInPurity( vec3 c ) {
  float pk = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) );
  return ( pk - mn ) / max( pk, 1e-6 );
}
// Above the mean, judge brightness partly by the strongest channel so coloured signs hold.
float srInStops( vec3 c, float l, float pivot ) {
  float x = log2( l ) - pivot;
  float xp = log2( max( max( c.r, max( c.g, c.b ) ), 1e-6 ) ) - pivot - 0.3;
  return mix( x, max( x, xp ), 0.5 * smoothstep( -0.5, 1.0, x ) );
}
float srInSky( vec2 uv ) {
  if ( uSrInC.x == 0.0 ) return 0.0;
  return srInDepth( textureLod( tSrInDepth, uv, 0.0 ).r ) > uSrInDepth.w * 0.9 ? uSrInC.x * uSrInA.w : 0.0;
}
vec3 srInFinish( vec3 c, float l, float g ) {
  c *= g; l *= g;
  float sat = uSrInB.x * ( 1.0 - uSrInB.y * smoothstep( 0.45, 0.95, srInPurity( c ) ) );
  return min( max( mix( vec3( l ), c, mix( 1.0, sat, uSrInA.w ) ), 0.0 ), vec3( 4096.0 ) );
}
vec3 srIndoor( vec3 c, float a, vec2 uv ) {
  vec4 s2 = texelFetch( tSrInAux, ivec2( ${SX + 2}, 0 ), 0 );
  vec4 s3 = texelFetch( tSrInAux, ivec2( ${SX + 3}, 0 ), 0 );
  vec2 k = s3.xy;
  c *= s2.rgb;
  float l = max( dot( c, SRIN_W ), 1e-6 );
  float x = log2( l ) - s2.a;
  // Eased so that hard edges against windows gain no halo.
  float around = textureLod( tSrInAux, clamp( uv * vec2( ${f1(CW)}, ${f1(CH)} ), vec2( 0.5 ), vec2( ${f1(CW - 0.5)}, ${f1(CH - 0.5)} ) ) / vec2( ${f1(AW)}, ${f1(AH)} ), 0.0 ).a - s3.w;
  float det = clamp( x, -9.0, 2.0 ) - around;
  float clarity = uSrInC.y * det / ( 1.0 + det * det * 0.6 ) * uSrInA.w;
  float share = clamp( 1.0 - a, 0.0, 1.0 );
  if ( uSrInC.w > 0.0 ) share = min( share / uSrInC.w, 1.0 );
  // Surfaces without a mask still receive light unless they are bright enough to be emitters.
  float recv = max( share, uSrInA.y * ( 1.0 - smoothstep( 0.8, 2.2, x ) ) );
  ${light}
  ${light ? `// Where the host's GI traces bounce, leave coloured spill to it.
  if ( uSrInC.w > 0.0 ) mult = mix( mult, vec3( dot( mult, SRIN_W ) ), share );
  c *= mix( vec3( 1.0 ), mult, recv * ( 1.0 - smoothstep( 1.5, 3.0, x ) ) * uSrInA.w );` : ''}
  ${f.contact ? `float occ = clamp( ( 1.0 - textureLod( tSrInAO, uv, 0.0 ).r ) * uSrInA.x * recv, 0.0, 0.8 ) * uSrInA.w;
  // Occluded light keeps a little of the surface's own colour.
  c *= ( 1.0 - occ ) * mix( vec3( 1.0 ), clamp( c / max( dot( c, SRIN_W ), 1e-6 ), 0.5, 1.5 ), occ * 0.5 );` : ''}
  l = max( dot( c, SRIN_W ), 1e-6 );
  x = srInStops( c, l, s2.a );
  float emit = uSrInB.w * ( 1.0 - smoothstep( 0.05, 0.4, share ) ) * smoothstep( 0.6, 1.8, x ) * ( 1.0 - 0.7 * smoothstep( 0.4, 0.85, srInPurity( c ) ) );
  return srInFinish( c, l, exp2( srInCurve( x, k ) + clarity + uSrInA.z * emit * uSrInA.w + srInSky( uv ) ) );
}
// Cheaper form for the bloom source.
vec3 srIndoorGlow( vec3 c, vec2 uv ) {
  vec4 s2 = texelFetch( tSrInAux, ivec2( ${SX + 2}, 0 ), 0 );
  vec2 k = texelFetch( tSrInAux, ivec2( ${SX + 3}, 0 ), 0 ).xy;
  c *= s2.rgb;
  float l = max( dot( c, SRIN_W ), 1e-6 );
  float x = srInStops( c, l, s2.a );
  return srInFinish( c, l, exp2( srInCurve( x, k ) + uSrInA.z * 0.6 * uSrInB.w * smoothstep( 1.2, 2.6, x ) * uSrInA.w + srInSky( uv ) ) );
}
`;
}

export const resolveGlsl = (f: ApplyFlags) => COMMON + applyGlsl(f) + /* glsl */ `
varying vec2 vUv;
uniform sampler2D tColor;
void main() {
  vec4 src = texelFetch( tColor, ivec2( gl_FragCoord.xy ), 0 );
  float a = bad( src.a ) ? 1.0 : src.a;
  gl_FragColor = vec4( srIndoor( clean( src.rgb ), a, vUv ), a );
}`;

const COMP_ANCHOR = 'float a = bad( src.a ) ? 1.0 : src.a;';
const PRE_ANCHOR = 'vec3 o = s.rgb / s.a;';

function insert(src: string, anchor: string, code: string, glsl: string): string | null {
  const m = src.lastIndexOf('void main()'), i = src.indexOf(anchor, m);
  if (m < 0 || i < 0 || !src.includes('varying vec2 vUv')) return null;
  return src.slice(0, m) + glsl + src.slice(m, i + anchor.length) + '\n  ' + code + src.slice(i + anchor.length);
}

export const canFold = (composite: string, bloom: string) =>
  insert(composite, COMP_ANCHOR, '', '') !== null && insert(bloom, PRE_ANCHOR, '', '') !== null;

/** Folds the stage into a host composite of the known layout; null when the layout differs. */
const GI_ANCHOR = 'c = sgApply( c, a, sgG, uAOAmount );';
export function foldComposite(src: string, f: ApplyFlags): string | null {
  const code = 'c = srIndoor( c, a, vUv );';
  // With GI in the composite, expose and grade the lit result.
  if (src.includes(GI_ANCHOR)) return insert(src.replace(GI_ANCHOR, `sgG.rgb *= uSrInC.z; ${GI_ANCHOR}`), GI_ANCHOR, code, applyGlsl(f));
  return insert(src, COMP_ANCHOR, code, applyGlsl(f));
}
export const foldBloom = (src: string) => insert(src, PRE_ANCHOR, 'o = srIndoorGlow( o, vUv );', applyGlsl({ light: 'none', contact: false }));
