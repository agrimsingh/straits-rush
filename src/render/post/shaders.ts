import { LOOK_GLSL } from './look';
import { LUT_MAX_EV, LUT_MIN_EV, LUT_SIZE } from './tonemap';

export const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }
`;

const COMMON = /* glsl */ `
varying vec2 vUv;
#define W709 vec3( 0.2126, 0.7152, 0.0722 )
// Bit test, because fast-math backends may fold isnan() away.
bool bad( float x ) { return ( floatBitsToUint( x ) & 0x7f800000u ) == 0x7f800000u; }
vec3 clean( vec3 c ) {
  uvec3 e = floatBitsToUint( c ) & 0x7f800000u;
  if ( any( equal( e, uvec3( 0x7f800000u ) ) ) ) {
    // +Inf becomes a bright value, NaN and -Inf become black.
    bvec3 inf = equal( floatBitsToUint( c ), uvec3( 0x7f800000u ) );
    c = mix( vec3( 0.0 ), vec3( 4096.0 ), inf );
  }
  return clamp( c, 0.0, 4096.0 );
}
vec3 fetchClean( sampler2D t, ivec2 p ) { return clean( texelFetch( t, p, 0 ).rgb ); }
vec4 tapClean( sampler2D t, vec2 uv ) { vec4 c = texture2D( t, uv ); return vec4( clean( c.rgb ), bad( c.a ) ? 1.0 : c.a ); }
`;

const DEPTH = /* glsl */ `
uniform vec4 uDepth; // x,y: d = x / (raw + y); w: max depth
uniform vec3 uProj;  // xy: view xy per unit depth at ndc 1; z: 1 for log depth
float linearDepth( float raw ) {
  if ( uProj.z > 0.5 ) return raw >= 0.999999 ? uDepth.w : min( exp2( raw * uDepth.x ) - 1.0, uDepth.w );
  float den = raw + uDepth.y;
  return clamp( uDepth.x / ( abs( den ) < 1e-12 ? 1e-12 : den ), 0.0, uDepth.w );
}
`;

// ---------- metering ----------

export const METER = COMMON + /* glsl */ `
uniform sampler2D tColor;
uniform vec2 uCell;
uniform vec4 uMeter; // x base exposure, y min log2, z max log2
void main() {
  float acc = 0.0;
  for ( int y = 0; y < 4; y++ ) for ( int x = 0; x < 4; x++ ) {
    vec2 o = ( vec2( x, y ) + 0.5 ) / 4.0 - 0.5;
    vec3 c = tapClean( tColor, vUv + o * uCell ).rgb * uMeter.x;
    // A little weight on the peak channel so saturated light still registers.
    float l = mix( dot( c, W709 ), max( c.r, max( c.g, c.b ) ), 0.25 );
    acc += clamp( log2( max( l, 1e-5 ) ), uMeter.y, uMeter.z );
  }
  vec2 q = ( vUv - vec2( 0.5, 0.46 ) ) * vec2( 1.6, 2.0 );
  float w = max( 1.0 - dot( q, q ), 0.04 );
  gl_FragColor = vec4( acc / 16.0 * w, w, 0.0, 1.0 );
}`;

export const REDUCE = COMMON + /* glsl */ `
uniform sampler2D tSrc;
void main() {
  ivec2 b = ivec2( gl_FragCoord.xy ) * 4;
  vec2 s = vec2( 0.0 );
  for ( int y = 0; y < 4; y++ ) for ( int x = 0; x < 4; x++ ) s += texelFetch( tSrc, b + ivec2( x, y ), 0 ).rg;
  gl_FragColor = vec4( s / 16.0, 0.0, 1.0 );
}`;

export const ADAPT = COMMON + /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tPrev;
uniform vec4 uA; // x key log2, y strength, z min ev, w max ev
uniform vec4 uB; // x dt, y speed up (brightening), z speed down, w snap
uniform vec4 uC; // x base exposure, y compensation ev, z hold
void main() {
  vec2 s = vec2( 0.0 );
  for ( int y = 0; y < 4; y++ ) for ( int x = 0; x < 8; x++ ) s += texelFetch( tSrc, ivec2( x, y ), 0 ).rg;
  float m = s.x / max( s.y, 1e-5 );
  float target = clamp( ( uA.x - m ) * uA.y, uA.z, uA.w );
  float prev = texelFetch( tPrev, ivec2( 0 ), 0 ).g;
  float ev = target;
  if ( uB.w < 0.5 && !bad( prev ) ) {
    float d = target - prev;
    d = sign( d ) * max( abs( d ) - 0.03, 0.0 ); // ignore tiny flicker
    float speed = d > 0.0 ? uB.y : uB.z;
    float stepEv = d * ( 1.0 - exp( -uB.x * speed ) );
    ev = uC.z > 0.5 ? prev : prev + clamp( stepEv, -3.0 * uB.x, 3.0 * uB.x );
  }
  gl_FragColor = vec4( uC.x * exp2( ev + uC.y ), ev, m, 1.0 );
}`;

// ---------- GTAO ----------

export const AO_PREP = COMMON + DEPTH + /* glsl */ `
uniform sampler2D tDepth;
uniform ivec2 uMax;
void main() {
  ivec2 p = min( ivec2( gl_FragCoord.xy ) * 2, uMax );
  gl_FragColor = vec4( linearDepth( texelFetch( tDepth, p, 0 ).r ), 0.0, 0.0, 1.0 );
}`;

export const GTAO = COMMON + DEPTH + /* glsl */ `
uniform sampler2D tLin;
uniform vec4 uSize;  // xy half size, zw 1/full size
uniform vec4 uAO;    // x radius m, y growth per m, z max screen radius (half px), w fade end
uniform vec2 uFade;  // x fade start, y power

float D( ivec2 p ) { return texelFetch( tLin, clamp( p, ivec2( 0 ), ivec2( uSize.xy ) - 1 ), 0 ).r; }
// View space with +z into the screen.
vec3 V( vec2 p, float d ) {
  vec2 ndc = ( p * 2.0 + 0.5 ) * uSize.zw * 2.0 - 1.0;
  return vec3( ndc * uProj.xy * d, d );
}
float fastAcos( float x ) {
  float a = abs( x );
  float r = ( -0.156583 * a + 1.570796 ) * sqrt( 1.0 - a );
  return x >= 0.0 ? r : 3.141593 - r;
}
// Picks the neighbour on the same plane (Atamai / Turitzin).
float edge( float c, float l1, float l2, float r1, float r2 ) {
  float dl = abs( 2.0 * l1 - l2 - c ), dr = abs( 2.0 * r1 - r2 - c );
  return dl < dr ? c - l1 : r1 - c;
}

void main() {
  ivec2 ip = ivec2( gl_FragCoord.xy );
  vec2 fp = vec2( ip );
  float d = D( ip );
  float fade = 1.0 - smoothstep( uFade.x, uAO.w, d );
  if ( fade <= 0.0 ) { gl_FragColor = vec4( 1.0, d, 0.0, 1.0 ); return; }

  vec3 P = V( fp, d );
  float dx = edge( d, D( ip - ivec2( 1, 0 ) ), D( ip - ivec2( 2, 0 ) ), D( ip + ivec2( 1, 0 ) ), D( ip + ivec2( 2, 0 ) ) );
  float dy = edge( d, D( ip - ivec2( 0, 1 ) ), D( ip - ivec2( 0, 2 ) ), D( ip + ivec2( 0, 1 ) ), D( ip + ivec2( 0, 2 ) ) );
  vec3 N = normalize( cross( V( fp + vec2( 0, 1 ), d + dy ) - P, V( fp + vec2( 1, 0 ), d + dx ) - P ) );
  vec3 Vd = normalize( -P );
  P *= 0.9995;

  float radius = uAO.x + uAO.y * d;
  float px = radius / ( d * uProj.y * 4.0 * uSize.w ); // half-res pixels
  px = min( px, uAO.z );
  if ( px < 1.5 ) { gl_FragColor = vec4( 1.0, d, 0.0, 1.0 ); return; }
  float falloff = radius * 0.6;
  float mulF = -1.0 / falloff, addF = ( radius - falloff ) / falloff + 1.0;

  // 4x4 interleaved pattern that the denoiser cancels exactly.
  ivec2 q = ip & 3;
  const float B[16] = float[16]( 0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5. );
  const float J[16] = float[16]( 5., 11., 1., 14., 8., 2., 13., 6., 15., 4., 9., 0., 3., 12., 7., 10. );
  float n1 = B[ q.y * 4 + q.x ] / 16.0, n2 = J[ q.y * 4 + q.x ] / 16.0;

  vec2 invS = 1.0 / uSize.xy;
  float vis = 0.0, ref = 0.0;
  for ( int s = 0; s < SLICES; s++ ) {
    float phi = ( float( s ) + n1 + 1.0 / 32.0 ) * ( 3.141593 / float( SLICES ) );
    vec2 dir = vec2( cos( phi ), sin( phi ) );
    vec3 dir3 = vec3( dir, 0.0 );
    vec3 ortho = dir3 - dot( dir3, Vd ) * Vd;
    vec3 axis = normalize( cross( ortho, Vd ) );
    vec3 pn = N - axis * dot( N, axis );
    float pl = max( length( pn ), 1e-4 );
    float sgn = dot( ortho, pn ) < 0.0 ? -1.0 : 1.0;
    float cosN = clamp( dot( pn, Vd ) / pl, 0.0, 1.0 );
    float n = sgn * fastAcos( cosN );

    float lo0 = cos( n + 1.570796 ), lo1 = cos( n - 1.570796 );
    float h0 = lo0, h1 = lo1;
    float jit = fract( n2 + float( s ) * 0.618034 );
    for ( int i = 0; i < STEPS; i++ ) {
      float t = ( float( i ) + jit ) / float( STEPS );
      t = t * t;
      vec2 off = dir * ( 1.3 + t * ( px - 1.3 ) );
      vec2 a = floor( fp + off + 0.5 ), b = floor( fp - off + 0.5 );
      float da = textureLod( tLin, ( a + 0.5 ) * invS, 0.0 ).r;
      float db = textureLod( tLin, ( b + 0.5 ) * invS, 0.0 ).r;
      vec3 va = V( a, da ) - P, vb = V( b, db ) - P;
      float la = length( va ) + 1e-5, lb = length( vb ) + 1e-5;
      float ca = mix( lo0, dot( va, Vd ) / la, clamp( la * mulF + addF, 0.0, 1.0 ) );
      float cb = mix( lo1, dot( vb, Vd ) / lb, clamp( lb * mulF + addF, 0.0, 1.0 ) );
      h0 = max( h0, ca ); h1 = max( h1, cb );
    }
    float a0 = -fastAcos( clamp( h1, -1.0, 1.0 ) ), a1 = fastAcos( clamp( h0, -1.0, 1.0 ) );
    a0 = n + max( a0 - n, -1.570796 ); a1 = n + min( a1 - n, 1.570796 );
    float sinN = sin( n );
    float i0 = ( cosN + 2.0 * a0 * sinN - cos( 2.0 * a0 - n ) ) * 0.25;
    float i1 = ( cosN + 2.0 * a1 * sinN - cos( 2.0 * a1 - n ) ) * 0.25;
    vis += pl * ( i0 + i1 );
    ref += pl * ( cosN + n * sinN );
  }
  float ao = clamp( vis / max( ref, 1e-4 ), 0.0, 1.0 );
  ao = mix( 1.0, pow( ao, uFade.y ), fade );
  gl_FragColor = vec4( ao, d, 0.0, 1.0 );
}`;

// Two separable passes whose weights sum to a whole number of 4-pixel periods.
export const AO_BLUR = COMMON + /* glsl */ `
uniform sampler2D tAO;
uniform ivec2 uDir;
uniform ivec2 uMax;
vec2 T( ivec2 p ) { return texelFetch( tAO, clamp( p, ivec2( 0 ), uMax ), 0 ).rg; }
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy );
  vec2 c = T( p );
  float l = c.y - T( p - uDir ).y, r = T( p + uDir ).y - c.y;
  float slope = abs( l ) < abs( r ) ? l : r;
  float tol = 1.0 / ( 0.012 * c.y + 0.02 );
  float acc = c.x, wsum = 1.0;
  for ( int i = -4; i <= 4; i++ ) {
    if ( i == 0 ) continue;
    vec2 s = T( p + uDir * i );
    float err = abs( s.y - ( c.y + slope * float( i ) ) );
    float w = ( abs( i ) == 4 ? 0.5 : 1.0 ) * clamp( 1.5 - err * tol, 0.0, 1.0 );
    acc += s.x * w; wsum += w;
  }
  gl_FragColor = vec4( acc / wsum, c.y, 0.0, 1.0 );
}`;

const AO_APPLY = /* glsl */ `
uniform sampler2D tAO;
uniform sampler2D tDepth;
uniform float uAOAmount;
float upsampleAO( vec2 fragPx ) {
  ivec2 ip = ivec2( fragPx );
  float d = linearDepth( texelFetch( tDepth, ip, 0 ).r );
  vec2 h = fragPx * 0.5 - 0.25;
  ivec2 b = ivec2( floor( h + 1e-3 ) );
  vec2 f = clamp( h - vec2( b ), 0.0, 1.0 );
  ivec2 mx = textureSize( tAO, 0 ) - 1;
  float acc = 0.0, ws = 0.0, best = 1e9, near = 1.0;
  for ( int i = 0; i < 4; i++ ) {
    ivec2 o = ivec2( i & 1, i >> 1 );
    vec2 s = texelFetch( tAO, clamp( b + o, ivec2( 0 ), mx ), 0 ).rg;
    vec2 bw = mix( 1.0 - f, f, vec2( o ) );
    float err = abs( s.y - d ) / ( d + 1e-3 );
    float w = bw.x * bw.y * exp2( -err * 120.0 );
    w += 1e-4 * bw.x * bw.y;
    acc += s.x * w; ws += w;
    if ( err < best ) { best = err; near = s.x; }
  }
  return ws > 0.02 ? acc / ws : near;
}
vec3 applyAO( vec3 c, float a, float ao ) {
  float share = clamp( 1.0 - a, 0.0, 1.0 );
  // Multi-bounce fit (Jimenez 2016) at a mid albedo keeps crevices from going dead grey.
  vec3 alb = vec3( 0.32, 0.3, 0.28 );
  vec3 A = 2.0404 * alb - 0.3324, B = -4.7951 * alb + 0.6417, C = 2.7552 * alb + 0.6903;
  vec3 mb = clamp( max( vec3( ao ), ( ( ao * A + B ) * ao + C ) * ao ), 0.0, 1.0 );
  return c * ( 1.0 - share * uAOAmount * ( 1.0 - mb ) );
}`;

// ---------- bloom ----------

export const BLOOM_PRE = COMMON + /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tExposure;
uniform vec2 uTexel;
uniform float uLimit;
vec3 S( vec2 o ) { return tapClean( tColor, vUv + o * uTexel ).rgb; }
// Karis-style weighting. Only energy far above the local mean is suppressed, so broad
// emitters keep their glow while lone specular sparks cannot flicker.
vec4 group( vec3 a, vec3 b, vec3 c, vec3 d, float w, float e, float ref ) {
  vec3 m = ( a + b + c + d ) * 0.25;
  float excess = max( dot( m, W709 ) * e - ref, 0.0 );
  float k = w / ( 1.0 + excess * 0.35 );
  return vec4( m * k, k );
}
float L( vec3 c, float e ) { return dot( c, W709 ) * e; }
void main() {
  float e = texelFetch( tExposure, ivec2( 0 ), 0 ).r;
  vec3 a = S( vec2( -2, 2 ) ), b = S( vec2( 0, 2 ) ), c = S( vec2( 2, 2 ) );
  vec3 d = S( vec2( -1, 1 ) ), f = S( vec2( 1, 1 ) );
  vec3 g = S( vec2( -2, 0 ) ), h = S( vec2( 0, 0 ) ), i = S( vec2( 2, 0 ) );
  vec3 j = S( vec2( -1, -1 ) ), k = S( vec2( 1, -1 ) );
  vec3 l = S( vec2( -2, -2 ) ), m = S( vec2( 0, -2 ) ), n = S( vec2( 2, -2 ) );
  float l0 = L( ( d + f + j + k ) * 0.25, e ), l1 = L( ( a + b + g + h ) * 0.25, e ), l2 = L( ( b + c + h + i ) * 0.25, e );
  float l3 = L( ( g + h + l + m ) * 0.25, e ), l4 = L( ( h + i + m + n ) * 0.25, e );
  // Mean without the brightest group.
  float ref = ( l0 + l1 + l2 + l3 + l4 - max( l0, max( max( l1, l2 ), max( l3, l4 ) ) ) ) * 0.25 * 1.5 + 1.0;
  vec4 s = group( d, f, j, k, 0.5, e, ref ) + group( a, b, g, h, 0.125, e, ref ) + group( b, c, h, i, 0.125, e, ref )
         + group( g, h, l, m, 0.125, e, ref ) + group( h, i, m, n, 0.125, e, ref );
  vec3 o = s.rgb / s.a;
  // Soft ceiling in exposed units bounds the energy of the sun disc and stray spikes.
  float pk = max( o.r, max( o.g, o.b ) ) * e;
  o *= 1.0 / ( 1.0 + pk / uLimit );
  gl_FragColor = vec4( o, 1.0 );
}`;

export const BLOOM_DOWN = COMMON + /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
void main() {
  vec3 c = texture2D( tSrc, vUv ).rgb * 4.0;
  c += texture2D( tSrc, vUv + uTexel * vec2( -1, -1 ) ).rgb;
  c += texture2D( tSrc, vUv + uTexel * vec2( 1, -1 ) ).rgb;
  c += texture2D( tSrc, vUv + uTexel * vec2( -1, 1 ) ).rgb;
  c += texture2D( tSrc, vUv + uTexel * vec2( 1, 1 ) ).rgb;
  gl_FragColor = vec4( c / 8.0, 1.0 );
}`;

const TENT = /* glsl */ `
vec3 dualUp( sampler2D t, vec2 uv, vec2 h ) {
  vec3 c = texture2D( t, uv + vec2( -2.0 * h.x, 0 ) ).rgb + texture2D( t, uv + vec2( 2.0 * h.x, 0 ) ).rgb
         + texture2D( t, uv + vec2( 0, -2.0 * h.y ) ).rgb + texture2D( t, uv + vec2( 0, 2.0 * h.y ) ).rgb;
  c += 2.0 * ( texture2D( t, uv + h ).rgb + texture2D( t, uv - h ).rgb
         + texture2D( t, uv + vec2( h.x, -h.y ) ).rgb + texture2D( t, uv + vec2( -h.x, h.y ) ).rgb );
  return c / 12.0;
}`;

export const BLOOM_UP = COMMON + TENT + /* glsl */ `
uniform sampler2D tLow;
uniform sampler2D tHigh;
uniform vec2 uHalf;
uniform float uScatter;
void main() {
  // Convex blend at every level keeps total energy constant.
  gl_FragColor = vec4( mix( texture2D( tHigh, vUv ).rgb, dualUp( tLow, vUv, uHalf ), uScatter ), 1.0 );
}`;

// ---------- composite ----------

export const COMPOSITE = COMMON + DEPTH + AO_APPLY + LOOK_GLSL + /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tBloom;
uniform sampler2D tExposure;
uniform highp sampler3D tLut;
uniform vec4 uC;    // x bloom mix, y vignette, z scotopic, w ceiling used by prefilter
uniform int uDebug;
void main() {
  vec4 src = texelFetch( tColor, ivec2( gl_FragCoord.xy ), 0 );
  vec3 c = clean( src.rgb );
  float a = bad( src.a ) ? 1.0 : src.a;
  #ifdef USE_AO
    float ao = upsampleAO( gl_FragCoord.xy );
    c = applyAO( c, a, ao );
  #else
    float ao = 1.0;
  #endif
  float e = texelFetch( tExposure, ivec2( 0 ), 0 ).r;
  #ifdef USE_BLOOM
    vec3 bl = texture2D( tBloom, vUv ).rgb;
    if ( uDebug == 3 ) c = bl;
    else {
      // Same ceiling as the prefilter on the energy removed, so capped sources lose no more than they give.
      float k = 1.0 / ( 1.0 + max( c.r, max( c.g, c.b ) ) * e / uC.w );
      c = max( c - c * ( k * uC.x ) + bl * uC.x, 0.0 );
    }
  #endif
  c *= e;
  vec2 q = vUv - 0.5;
  c *= 1.0 - uC.y * smoothstep( 0.1, 0.9, dot( q, q ) * 2.0 );
  float l = dot( c, W709 );
  c = mix( c, vec3( l ), uC.z * ( 1.0 - smoothstep( 0.004, 0.06, l ) ) );
  c = applyLook( c, texelFetch( tExposure, ivec2( 0 ), 0 ) );
  vec3 t = ( log2( max( c, vec3( 1e-6 ) ) ) - ( ${LUT_MIN_EV.toFixed(1)} ) ) / ${(LUT_MAX_EV - LUT_MIN_EV).toFixed(1)};
  t = ( clamp( t, 0.0, 1.0 ) * ${(LUT_SIZE - 1).toFixed(1)} + 0.5 ) / ${LUT_SIZE.toFixed(1)};
  vec3 o = texture( tLut, t ).rgb;
  if ( uDebug == 1 ) o = vec3( ao );
  if ( uDebug == 2 ) o = vec3( 1.0 - a );
  if ( uDebug == 4 ) o = vec3( fract( log2( linearDepth( texelFetch( tDepth, ivec2( gl_FragCoord.xy ), 0 ).r ) + 1.0 ) ) );
  if ( uDebug == 5 ) o = vec3( 1.0 - clamp( 1.0 - a, 0.0, 1.0 ) * uAOAmount * ( 1.0 - ao ) );
  gl_FragColor = vec4( o, 1.0 );
}`;

// ---------- output ----------

export const FINAL = COMMON + /* glsl */ `
uniform sampler2D tLdr;
uniform sampler2D tWeights;
uniform vec2 uTexel;
uniform float uDither;

vec3 toLin( vec3 c ) { return c * c * ( c * 0.305306011 + 0.682171111 ) + c * 0.012522878; }
vec3 toSrgb( vec3 c ) {
  vec3 s1 = sqrt( c ), s2 = sqrt( s1 ), s3 = sqrt( s2 );
  return 0.585122381 * s1 + 0.783140355 * s2 - 0.368262736 * s3;
}
float luma( vec3 c ) { return dot( c, vec3( 0.299, 0.587, 0.114 ) ); }
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }

#ifdef SMAA
vec3 resolve() {
  vec3 c = textureLod( tLdr, vUv, 0.0 ).rgb;
  vec4 a;
  a.xz = textureLod( tWeights, vUv, 0.0 ).xz;
  a.y = textureLod( tWeights, vUv - vec2( 0, uTexel.y ), 0.0 ).g;
  a.w = textureLod( tWeights, vUv + vec2( uTexel.x, 0 ), 0.0 ).a;
  if ( dot( a, vec4( 1.0 ) ) < 1e-5 ) return c;
  vec2 o = vec2( a.a > a.b ? a.a : -a.b, a.g > a.r ? -a.g : a.r );
  o = abs( o.x ) > abs( o.y ) ? vec2( o.x, 0 ) : vec2( 0, o.y );
  vec3 n = textureLod( tLdr, vUv + sign( o ) * uTexel, 0.0 ).rgb;
  vec3 m = toSrgb( mix( toLin( c ), toLin( n ), max( abs( o.x ), abs( o.y ) ) ) );
  return clamp( m, 0.0, 1.0 );
}
#elif defined( FXAA )
vec3 resolve() {
  vec3 c = textureLod( tLdr, vUv, 0.0 ).rgb;
  float m = luma( c );
  float n = luma( textureLod( tLdr, vUv + vec2( 0, uTexel.y ), 0.0 ).rgb );
  float s = luma( textureLod( tLdr, vUv - vec2( 0, uTexel.y ), 0.0 ).rgb );
  float e = luma( textureLod( tLdr, vUv + vec2( uTexel.x, 0 ), 0.0 ).rgb );
  float w = luma( textureLod( tLdr, vUv - vec2( uTexel.x, 0 ), 0.0 ).rgb );
  float hi = max( m, max( max( n, s ), max( e, w ) ) ), lo = min( m, min( min( n, s ), min( e, w ) ) );
  float range = hi - lo;
  if ( range < max( 0.05, hi * 0.12 ) ) return c;
  float ne = luma( textureLod( tLdr, vUv + uTexel, 0.0 ).rgb );
  float sw = luma( textureLod( tLdr, vUv - uTexel, 0.0 ).rgb );
  float nw = luma( textureLod( tLdr, vUv + vec2( -uTexel.x, uTexel.y ), 0.0 ).rgb );
  float se = luma( textureLod( tLdr, vUv + vec2( uTexel.x, -uTexel.y ), 0.0 ).rgb );
  float hor = abs( n + s - 2.0 * m ) * 2.0 + abs( ne + se - 2.0 * e ) + abs( nw + sw - 2.0 * w );
  float ver = abs( e + w - 2.0 * m ) * 2.0 + abs( ne + nw - 2.0 * n ) + abs( se + sw - 2.0 * s );
  bool isH = hor >= ver;
  float g1 = ( isH ? n : e ) - m, g2 = ( isH ? s : w ) - m;
  bool first = abs( g1 ) >= abs( g2 );
  float stp = ( isH ? uTexel.y : uTexel.x ) * ( first ? 1.0 : -1.0 );
  float grad = 0.25 * max( abs( g1 ), abs( g2 ) );
  float edgeL = m + 0.5 * ( first ? g1 : g2 );
  vec2 uv = vUv + ( isH ? vec2( 0, stp ) : vec2( stp, 0 ) ) * 0.5;
  vec2 along = isH ? vec2( uTexel.x, 0 ) : vec2( 0, uTexel.y );
  vec2 ua = uv - along, ub = uv + along;
  float da = luma( textureLod( tLdr, ua, 0.0 ).rgb ) - edgeL, db = luma( textureLod( tLdr, ub, 0.0 ).rgb ) - edgeL;
  bool ea = abs( da ) >= grad, eb = abs( db ) >= grad;
  for ( int i = 0; i < 8; i++ ) {
    if ( ea && eb ) break;
    float k = i < 3 ? 1.0 : 2.0;
    if ( !ea ) { ua -= along * k; da = luma( textureLod( tLdr, ua, 0.0 ).rgb ) - edgeL; ea = abs( da ) >= grad; }
    if ( !eb ) { ub += along * k; db = luma( textureLod( tLdr, ub, 0.0 ).rgb ) - edgeL; eb = abs( db ) >= grad; }
  }
  float la = isH ? vUv.x - ua.x : vUv.y - ua.y, lb = isH ? ub.x - vUv.x : ub.y - vUv.y;
  bool good = ( ( la < lb ? da : db ) < 0.0 ) != ( m < edgeL );
  float px = good ? 0.5 - min( la, lb ) / ( la + lb ) : 0.0;
  float avg = ( 2.0 * ( n + s + e + w ) + ne + nw + se + sw ) / 12.0;
  float sub = smoothstep( 0.0, 1.0, clamp( abs( avg - m ) / range, 0.0, 1.0 ) );
  px = max( px, sub * sub * 0.4 );
  return textureLod( tLdr, vUv + ( isH ? vec2( 0, stp ) : vec2( stp, 0 ) ) * px, 0.0 ).rgb;
}
#else
vec3 resolve() { return textureLod( tLdr, vUv, 0.0 ).rgb; }
#endif

void main() {
  vec3 c = resolve();
  // Triangular-PDF dither of one 8-bit step, fixed in screen space.
  float r = ign( gl_FragCoord.xy );
  float tri = r * 2.0 - 1.0;
  tri = sign( tri ) * ( 1.0 - sqrt( max( 1.0 - abs( tri ), 0.0 ) ) );
  c += tri * uDither / 255.0;
  gl_FragColor = vec4( clamp( c, 0.0, 1.0 ), 1.0 );
}`;
