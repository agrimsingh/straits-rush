import { MASK_KNEE } from './mask';

const HEAD = /* glsl */ `
varying vec2 vUv;
#define W709 vec3( 0.2126, 0.7152, 0.0722 )
#define KNEE ${MASK_KNEE.toFixed(2)}
bool sgBad( float x ) { return ( floatBitsToUint( x ) & 0x7f800000u ) == 0x7f800000u; }
vec3 sgClean( vec3 c ) {
  uvec3 e = floatBitsToUint( c ) & 0x7f800000u;
  return any( equal( e, uvec3( 0x7f800000u ) ) ) ? vec3( 0.0 ) : clamp( c, 0.0, 2048.0 );
}
float sgLum( vec3 c ) { return dot( c, W709 ); }
`;

const VIEW = /* glsl */ `
uniform vec4 uDepth; // x,y: d = x / (raw + y); w: max depth
uniform vec3 uProj;  // xy: view xy per unit depth at ndc 1; z: 1 for log depth
uniform vec4 uView;  // xy projection offset, zw 1/full size
uniform vec4 uGrid;  // xy working size, z full pixels per working pixel
float sgDepth( float raw ) {
  if ( uProj.z > 0.5 ) return raw >= 0.999999 ? uDepth.w : min( exp2( raw * uDepth.x ) - 1.0, uDepth.w );
  float den = raw + uDepth.y;
  return clamp( uDepth.x / ( abs( den ) < 1e-12 ? 1e-12 : den ), 0.0, uDepth.w );
}
// View space with +z into the screen.
vec3 sgPos( vec2 p, float d ) {
  vec2 ndc = ( p * uGrid.z + 0.5 ) * uView.zw * 2.0 - 1.0;
  return vec3( ( ndc + uView.xy ) * uProj.xy * d, d );
}
`;

/** Linear depth at working resolution. */
export const PREP_DEPTH = HEAD + VIEW + /* glsl */ `
uniform sampler2D tDepth;
void main() {
  ivec2 p = min( ivec2( gl_FragCoord.xy ) * int( uGrid.z ), textureSize( tDepth, 0 ) - 1 );
  gl_FragColor = vec4( sgDepth( texelFetch( tDepth, p, 0 ).r ), 0.0, 0.0, 1.0 );
}`;

const KART = /* glsl */ `
uniform vec4 uKart[KARTS];   // xyz ground point in view space, w strength
uniform vec4 uKartF[KARTS];  // xyz forward in view space
uniform vec4 uKartU[KARTS];  // xyz up in view space
uniform int uKartN;
vec3 kartLocal( int k, vec3 r ) {
  vec3 up = uKartU[k].xyz, fw = uKartF[k].xyz;
  return vec3( dot( r, cross( fw, up ) ), dot( r, up ), dot( r, fw ) );
}
`;

/**
 * Source radiance for the bounce gather. Sky is removed (the ambient term already holds it),
 * dim ambient light is subtracted so only lit surfaces and lamps emit, and peaks are rolled off.
 * Alpha holds depth for the wide gather.
 */
export const PREP_LIGHT = HEAD + VIEW + KART + /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tLin;
uniform vec4 uSrc; // x floor, y ceiling, z saturation, w far
uniform vec2 uSrcInd; // weight of indirectly lit and of unlit or emissive emitters
void main() {
  ivec2 ip = ivec2( gl_FragCoord.xy );
  float d = texelFetch( tLin, ip, 0 ).r;
  if ( d > uSrc.w ) { gl_FragColor = vec4( 0.0, 0.0, 0.0, min( d, 16000.0 ) ); return; }
  int k = int( uGrid.z );
  ivec2 b = ip * k;
  ivec2 mx = textureSize( tColor, 0 ) - 1;
  vec3 c = vec3( 0.0 );
  for ( int i = 0; i < 4; i++ ) {
    ivec2 o = ivec2( i & 1, i >> 1 ) * ( k / 2 );
    vec4 raw = texelFetch( tColor, min( b + o, mx ), 0 );
    vec3 s = sgClean( raw.rgb );
    float sh = sgBad( raw.a ) ? 0.0 : 1.0 - raw.a;
    float ind = clamp( ( sh - KNEE ) / ( 1.0 - KNEE ), 0.0, 1.0 );
    s *= mix( uSrcInd.y, mix( 1.0, uSrcInd.x, ind ), clamp( sh / KNEE, 0.0, 1.0 ) );
    float l = max( sgLum( s ), max( s.r, max( s.g, s.b ) ) * 0.5 );
    float keep = max( l - uSrc.x, 0.0 );
    keep = keep / ( 1.0 + keep / uSrc.y );
    c += s * ( keep / max( l, 1e-6 ) );
  }
  c *= 0.25;
  c = max( mix( vec3( sgLum( c ) ), c, uSrc.z ), 0.0 );
  vec3 P = sgPos( vec2( ip ), d );
  for ( int i = 0; i < KARTS; i++ ) {
    if ( i >= uKartN ) break;
    vec3 r = P - uKart[i].xyz;
    if ( dot( r, r ) > 4.0 ) continue;
    vec3 l = kartLocal( i, r );
    // Karts are small, moving and carry lamps; keep them from washing the road.
    if ( abs( l.x ) < 0.95 && abs( l.z ) < 1.25 && l.y > 0.06 && l.y < 1.6 ) c *= 0.1;
  }
  gl_FragColor = vec4( c, d );
}`;

/** Next level of the gather pyramid: mean radiance and the depth of its first texel. */
export const PYRAMID = HEAD + /* glsl */ `
uniform sampler2D tSrc;
void main() {
  ivec2 b = ivec2( gl_FragCoord.xy ) * 2;
  ivec2 mx = textureSize( tSrc, 0 ) - 1;
  vec4 s0 = texelFetch( tSrc, min( b, mx ), 0 ), s1 = texelFetch( tSrc, min( b + ivec2( 1, 0 ), mx ), 0 );
  vec4 s2 = texelFetch( tSrc, min( b + ivec2( 0, 1 ), mx ), 0 ), s3 = texelFetch( tSrc, min( b + ivec2( 1, 1 ), mx ), 0 );
  gl_FragColor = vec4( ( s0.rgb + s1.rgb + s2.rgb + s3.rgb ) * 0.25, s0.a );
}`;

/** Coarse cells of emitted light for the gather beyond the traced reach after dark. Alpha is the light-weighted depth. */
export const SPILL = HEAD + /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uCells;
void main() {
  ivec2 sz = textureSize( tSrc, 0 );
  vec2 cell = vec2( sz ) / uCells;
  vec2 b = floor( gl_FragCoord.xy ) * cell;
  vec3 acc = vec3( 0.0 );
  float zw = 0.0, zs = 0.0;
  for ( int y = 0; y < 6; y++ ) for ( int x = 0; x < 6; x++ ) {
    vec4 c = texelFetch( tSrc, min( ivec2( b + ( vec2( x, y ) + 0.5 ) / 6.0 * cell ), sz - 1 ), 0 );
    float w = sgLum( c.rgb ) + 1e-5;
    acc += c.rgb; zs += c.a * w; zw += w;
  }
  gl_FragColor = vec4( acc / 36.0, zs / zw );
}`;

const PATTERN = /* glsl */ `
const float SGB[16] = float[16]( 0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5. );
const float SGJ[16] = float[16]( 5., 11., 1., 14., 8., 2., 13., 6., 15., 4., 9., 0., 3., 12., 7., 10. );
`;

/**
 * Visibility-bitmask gather (after Therrien, Levesque and Gilet 2023). Each slice splits the
 * hemisphere into 32 cosine-weighted sectors. A sample covers the sectors between its front face
 * and an assumed back face, so light passes behind thin occluders such as karts and trunks.
 * Newly covered sectors take that sample's radiance and remove ambient visibility.
 * WIDE selects the quarter-resolution gather for broad occlusion and bounce.
 */
export const TRACE = HEAD + VIEW + PATTERN + KART + /* glsl */ `
uniform sampler2D tLin;
uniform sampler2D tL1;
uniform sampler2D tL2;
uniform vec4 uR;     // x radius, y growth per metre, z max radius px, w thickness scale
uniform vec4 uShape; // x AO power, y fade start, z fade end, w bent-normal strength
uniform vec4 uUp;    // xyz world up in view space, w ground/sky ambient ratio
uniform vec4 uGain;  // x bounce gain, y temporal phase, z ground bounce scale, w far gather gain
uniform vec4 uGain2; // x ground share of wide AO, y bounce kept on karts, z occlusion of bounce, w far gather reach
uniform sampler2D tSpill;

#ifdef WIDE
#define LEVEL 2.0
float D( ivec2 p ) { return texelFetch( tL1, clamp( p, ivec2( 0 ), textureSize( tL1, 0 ) - 1 ), 0 ).a; }
#else
#define LEVEL 1.0
float D( ivec2 p ) { return texelFetch( tLin, clamp( p, ivec2( 0 ), ivec2( uGrid.xy ) - 1 ), 0 ).r; }
#endif
vec3 posAt( vec2 p, float d ) { return sgPos( p * LEVEL, d ); }
float edge( float c, float l1, float l2, float r1, float r2 ) {
  float dl = abs( 2.0 * l1 - l2 - c ), dr = abs( 2.0 * r1 - r2 - c );
  return dl < dr ? c - l1 : r1 - c;
}
float bits( uint x ) {
  x = x - ( ( x >> 1u ) & 0x55555555u );
  x = ( x & 0x33333333u ) + ( ( x >> 2u ) & 0x33333333u );
  x = ( x + ( x >> 4u ) ) & 0x0f0f0f0fu;
  return float( ( x * 0x01010101u ) >> 24u );
}
uint sectors( float a, float b ) {
  uint i0 = uint( clamp( a, 0.0, 1.0 ) * 32.0 + 0.5 );
  uint i1 = uint( clamp( b, 0.0, 1.0 ) * 32.0 + 0.5 );
  uint n = i1 > i0 ? i1 - i0 : 0u;
  if ( n == 0u || i0 >= 32u ) return 0u;
  return ( n >= 32u ? 0xffffffffu : ( ( 1u << n ) - 1u ) ) << i0;
}
float ambient( vec3 n ) { return mix( uUp.w, 1.0, 0.5 + 0.5 * dot( n, uUp.xyz ) ); }

void main() {
  ivec2 ip = ivec2( gl_FragCoord.xy );
  vec2 fp = vec2( ip );
  float d = D( ip );
  float fade = 1.0 - smoothstep( uShape.y, uShape.z, d );
  #ifdef WIDE
  if ( fade <= 0.0 ) { gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); return; }
  #else
  if ( fade <= 0.0 ) { gl_FragColor = vec4( 1.0 ); return; }
  #endif

  vec3 P = posAt( fp, d );
  float dx = edge( d, D( ip - ivec2( 1, 0 ) ), D( ip - ivec2( 2, 0 ) ), D( ip + ivec2( 1, 0 ) ), D( ip + ivec2( 2, 0 ) ) );
  float dy = edge( d, D( ip - ivec2( 0, 1 ) ), D( ip - ivec2( 0, 2 ) ), D( ip + ivec2( 0, 1 ) ), D( ip + ivec2( 0, 2 ) ) );
  vec3 N = normalize( cross( posAt( fp + vec2( 0, 1 ), d + dy ) - P, posAt( fp + vec2( 1, 0 ), d + dx ) - P ) );
  vec3 V = normalize( -P );
  float pxPerM = 1.0 / ( d * uProj.y * 2.0 * uGrid.z * LEVEL * uView.w );
  P += N * ( 0.7 / pxPerM ) + V * ( d * 0.0006 );

  float px = clamp( ( uR.x + uR.y * d ) * pxPerM, 4.0, uR.z );
  float R = px / pxPerM; // world radius consistent with the clamped screen radius

  ivec2 q = ip & 3;
  float n1 = fract( SGB[ q.y * 4 + q.x ] / 16.0 + 1.0 / 32.0 + uGain.y );
  float n2 = fract( SGJ[ q.y * 4 + q.x ] / 16.0 + 1.0 / 32.0 + uGain.y * 1.618 );

  float occ = 0.0, wsum = 0.0;
  vec3 gi = vec3( 0.0 ), bent = vec3( 0.0 );

  for ( int s = 0; s < SLICES; s++ ) {
    float phi = ( float( s ) + n1 ) * ( 3.14159265 / float( SLICES ) );
    vec2 dir = vec2( cos( phi ), sin( phi ) );
    vec3 ortho = normalize( vec3( dir, 0.0 ) - dot( vec3( dir, 0.0 ), V ) * V );
    vec3 axis = cross( ortho, V );
    vec3 pn = N - axis * dot( N, axis );
    float pl = length( pn );
    if ( pl < 1e-3 ) continue;
    pn /= pl;
    vec3 T = cross( pn, axis ); // tangent in the slice, toward +dir
    float jit = fract( n2 + float( s ) * 0.618034 );
    uint mask = 0u, gmask = 0u;
    float o = 0.0, moment = 0.0;
    vec3 g = vec3( 0.0 );

    for ( int side = 0; side < 2; side++ ) {
      float sg = side == 0 ? 1.0 : -1.0;
      vec2 sd = dir * sg;
      for ( int i = 0; i < STEPS; i++ ) {
        float t = ( float( i ) + jit ) / float( STEPS );
        #ifdef WIDE
          float off = 1.5 + t * ( 0.35 + 0.65 * t ) * ( px - 1.5 );
        #else
          float off = 1.5 + t * t * ( px - 1.5 );
        #endif
        vec2 sp = floor( fp + sd * off + 0.5 );
        #ifdef WIDE
          if ( off > 12.0 ) sp = floor( sp * 0.5 ) * 2.0; // where the coarse texel took its depth
        #endif
        vec2 uv = ( sp * LEVEL + 0.5 ) / uGrid.xy;
        if ( any( greaterThan( uv, vec2( 1.0 ) ) ) || any( lessThan( uv, vec2( 0.0 ) ) ) ) break;
        #ifdef WIDE
          vec4 smp = off > 12.0 ? textureLod( tL2, uv, 0.0 ) : textureLod( tL1, uv, 0.0 );
          float ds = smp.a;
        #else
          float ds = textureLod( tLin, uv, 0.0 ).r;
        #endif
        vec3 S = posAt( sp, ds );
        vec3 v = S - P;
        float len = length( v ) + 1e-5;
        if ( len > R ) continue;
        vec3 L = v / len;
        if ( dot( L, pn ) <= 0.03 ) continue;

        // Assumed thickness grows with distance so sparse far samples still close up walls.
        float thick = uR.w * min( 0.3 * R + 0.6 * off / pxPerM, 1.5 * len + 0.1 * R );
        vec3 away = S * inversesqrt( dot( S, S ) );
        vec3 Lb = normalize( v + away * thick );
        float uf = 0.5 + 0.5 * dot( L, T );
        // The back face always lies further toward this side's horizon than the front face.
        float ub = dot( Lb, pn ) > 0.0 ? 0.5 + 0.5 * dot( Lb, T ) : ( sg > 0.0 ? 1.0 : 0.0 );
        ub = sg > 0.0 ? max( ub, uf ) : min( ub, uf );
        uint m = sectors( min( uf, ub ), max( uf, ub ) );
        #ifdef WIDE
          // Walls and ground continue behind their visible face, so bounce treats them as deeper.
          vec3 Lg = normalize( v + away * ( thick * 1.5 + 0.25 * len ) );
          float ug = dot( Lg, pn ) > 0.0 ? 0.5 + 0.5 * dot( Lg, T ) : ( sg > 0.0 ? 1.0 : 0.0 );
          ug = sg > 0.0 ? max( ug, uf ) : min( ug, uf );
          uint gm = sectors( min( uf, ug ), max( uf, ug ) );
          uint gf = gm & ~gmask;
          gmask |= gm;
          if ( gf != 0u ) {
            vec2 e = min( uv, 1.0 - uv );
            // The visible face of the emitter points roughly back at the camera.
            float facing = clamp( 0.85 - 0.5 * dot( L, away ), 0.5, 1.0 );
            // Solid angle already carries the falloff; only taper at the end of the reach.
            g += smp.rgb * ( bits( gf ) / 32.0 * facing * smoothstep( 0.0, 0.06, min( e.x, e.y ) ) * ( 1.0 - smoothstep( 0.7 * R, R, len ) ) );
          }
        #endif
        uint fresh = m & ~mask;
        if ( fresh == 0u ) continue;
        mask |= m;
        float w = bits( fresh ) / 32.0;

        #ifdef WIDE
          w *= 1.0 - smoothstep( 0.4 * R, R, len );
        #else
          w *= 1.0 - smoothstep( 0.3 * R, R, len );
        #endif
        o += w;
        moment += w * ( ( uf + ub ) * 0.5 - 0.5 );
      }
    }
    occ += o * pl;
    gi += g * pl;
    wsum += pl;
    float freeV = max( 1.0 - o, 0.2 );
    bent += pl * normalize( pn - T * clamp( moment / freeV * 2.0, -1.5, 1.5 ) );
  }

  float inv = 1.0 / max( wsum, 1e-3 );
  float vis = pow( clamp( 1.0 - occ * inv, 0.0, 1.0 ), uShape.x );
  // Re-weight the remaining ambient by where the opening faces.
  vec3 B = dot( bent, bent ) > 1e-6 ? normalize( bent ) : N;
  float corr = clamp( ambient( B ) / ambient( N ), 0.7, 1.3 );
  vis = clamp( vis * mix( 1.0, corr, uShape.w ), 0.0, 1.0 );

  #ifdef WIDE
    float upness = smoothstep( 0.5, 0.9, dot( N, uUp.xyz ) );
    gi *= inv * uGain.x * mix( 1.0, uGain.z, upness );
    gi *= mix( 1.0, vis, uGain2.z );
    if ( uGain.w > 0.0 ) {
      // Light from beyond the traced reach. Each coarse cell acts as a small area source,
      // weighted by the receiver's cosine and by distance.
      vec2 uv0 = fp * LEVEL / uGrid.xy;
      ivec2 cs = textureSize( tSpill, 0 );
      vec3 sp = vec3( 0.0 );
      float far = uGain2.w;
      for ( int i = 0; i < 16; i++ ) {
        float fi = float( i ) + 0.5;
        float ang = fi * 2.39996 + n1 * 6.2832;
        vec2 at = uv0 + vec2( cos( ang ), sin( ang ) ) * ( sqrt( fi / 16.0 ) * 0.4 ) * vec2( uGrid.y / uGrid.x, 1.0 );
        if ( any( lessThan( at, vec2( 0.0 ) ) ) || any( greaterThanEqual( at, vec2( 1.0 ) ) ) ) continue;
        ivec2 ci = ivec2( at * vec2( cs ) );
        vec4 c = texelFetch( tSpill, ci, 0 );
        vec3 v = sgPos( ( vec2( ci ) + 0.5 ) / vec2( cs ) * uGrid.xy, c.a ) - P;
        float l2 = dot( v, v ) + 1e-3;
        float len = sqrt( l2 );
        float ndl = max( dot( N, v / len ) * 0.8 + 0.2, 0.0 );
        float fall = smoothstep( 0.3 * R, 0.8 * R, len ) * ( 1.0 - smoothstep( 0.3 * far, far, len ) );
        sp += c.rgb * ( ndl * fall );
      }
      gi += sp / 16.0 * ( uGain.w * mix( 1.0, uGain.z, upness ) * mix( 0.5, 1.0, vis ) );
    }
    for ( int k = 0; k < KARTS; k++ ) {
      if ( k >= uKartN ) break;
      vec3 r = P - uKart[k].xyz;
      if ( dot( r, r ) > 6.0 ) continue;
      vec3 l = kartLocal( k, r );
      float near = 1.0 - smoothstep( 0.3, 1.2, length( max( abs( l ) - vec3( 0.5, 0.6, 0.8 ), 0.0 ) ) );
      gi *= mix( 1.0, uGain2.y, near );
    }
    // Open ground in a street canyon is already dim; keep broad occlusion for walls and soffits.
    vis = mix( vis, 1.0, upness * ( 1.0 - uGain2.x ) );
  #else
    // Soft occlusion of the sky by each kart body, which the depth buffer only half sees.
    for ( int k = 0; k < KARTS; k++ ) {
      if ( k >= uKartN ) break;
      vec3 r = P - uKart[k].xyz;
      if ( dot( r, r ) > 12.0 ) continue;
      vec3 l = kartLocal( k, r );
      float ground = smoothstep( 0.5, 0.8, dot( N, uKartU[k].xyz ) ) * ( 1.0 - smoothstep( 0.08, 0.3, abs( l.y ) ) );
      vec2 bq = max( abs( l.xz ) - vec2( 0.35, 0.6 ), 0.0 );
      float q2 = dot( bq, bq );
      vis *= 1.0 - ( 0.6 * exp( -q2 * 4.0 ) + 0.4 * exp( -q2 * 1.1 ) ) * ground * uKart[k].w;
    }
  #endif
  #ifdef WIDE
    gl_FragColor = vec4( gi * fade, mix( 1.0, vis, fade ) );
  #else
    gl_FragColor = vec4( mix( 1.0, vis, fade ) );
  #endif
}`;

/** Separable edge-aware blur. Weights cover whole periods of the 4x4 pattern. */
export const BLUR = HEAD + /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tLin;
uniform ivec2 uDir;
ivec2 mx;
#ifdef WIDE
float D( ivec2 p ) { return texelFetch( tLin, clamp( p, ivec2( 0 ), mx ), 0 ).a; }
#else
float D( ivec2 p ) { return texelFetch( tLin, clamp( p, ivec2( 0 ), mx ), 0 ).r; }
#endif
void main() {
  mx = textureSize( tSrc, 0 ) - 1;
  ivec2 p = ivec2( gl_FragCoord.xy );
  vec4 c = texelFetch( tSrc, p, 0 );
  float d = D( p );
  float l = d - D( p - uDir ), r = D( p + uDir ) - d;
  float slope = abs( l ) < abs( r ) ? l : r;
  #ifdef WIDE
    float tol = 1.0 / ( 0.03 * d + 0.05 );
    const int RAD = 6;
  #else
    float tol = 1.0 / ( 0.012 * d + 0.02 );
    const int RAD = 5;
  #endif
  vec4 acc = c; float wa = 1.0;
  for ( int i = -RAD; i <= RAD; i++ ) {
    if ( i == 0 ) continue;
    ivec2 o = clamp( p + uDir * i, ivec2( 0 ), mx );
    float err = abs( D( o ) - ( d + slope * float( i ) ) );
    #ifdef WIDE
      float kw = 1.0 - abs( float( i ) ) / 7.0;
    #else
      float kw = 1.0 - abs( float( i ) ) / 6.5;
    #endif
    float w = kw * clamp( 1.5 - err * tol, 0.0, 1.0 );
    acc += texelFetch( tSrc, o, 0 ) * w; wa += w;
  }
  gl_FragColor = acc / wa;
}`;

/**
 * Short temporal filter. History is accepted only where depth agrees and is clamped to the
 * current neighbourhood, so nothing can trail behind moving geometry.
 */
export const TEMPORAL = (HEAD + VIEW).replace('varying vec2 vUv;', 'in vec2 vUv;') + /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tLin;
uniform sampler2D tHist;
uniform sampler2D tHistD;
uniform mat4 uReproj; // current view (+z forward) -> previous clip
uniform vec4 uT;      // x max history weight, y valid, z wide AO weight
uniform sampler2D tWide;
uniform sampler2D tWideD;
layout( location = 0 ) out vec4 o0;
layout( location = 1 ) out vec4 o1;
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy );
  ivec2 mx = ivec2( uGrid.xy ) - 1;
  float nearV = texelFetch( tSrc, p, 0 ).r;
  vec4 c = vec4( 0.0, 0.0, 0.0, nearV );
  float d = texelFetch( tLin, p, 0 ).r;
  {
    vec2 hp = vec2( p ) * 0.5;
    ivec2 b = ivec2( floor( hp ) ); vec2 f = hp - vec2( b );
    ivec2 wm = textureSize( tWide, 0 ) - 1;
    vec4 acc = vec4( 0.0 ), nr = vec4( 0.0, 0.0, 0.0, 1.0 ); float ws = 0.0, best = 1e9;
    for ( int i = 0; i < 4; i++ ) {
      ivec2 o = ivec2( i & 1, i >> 1 ); ivec2 t = clamp( b + o, ivec2( 0 ), wm );
      float err = abs( texelFetch( tWideD, t, 0 ).a - d ) / ( d + 1e-3 );
      vec4 s = texelFetch( tWide, t, 0 );
      vec2 bw = mix( 1.0 - f, f, vec2( o ) );
      float w = bw.x * bw.y * ( exp2( -err * 40.0 ) + 1e-3 );
      acc += s * w; ws += w;
      if ( err < best ) { best = err; nr = s; }
    }
    vec4 wd = ws > 0.01 ? acc / ws : nr;
    float wideV = mix( 1.0, wd.a, uT.z );
    // The two scales overlap, so combine them between a minimum and a product.
    float v = mix( min( c.a, wideV ), c.a * wideV, 0.6 );
    // Contact occlusion also shades the bounce, so creases stay grounded.
    c = vec4( wd.rgb * nearV * mix( nearV, 1.0, 0.5 ), v );
  }
  float ratio = c.a / max( nearV, 1e-3 );
  o1 = vec4( d, 0.0, 0.0, 1.0 );
  o0 = c;
  if ( uT.y < 0.5 || d >= uDepth.w * 0.999 ) return;
  vec4 clip = uReproj * vec4( sgPos( vec2( p ), d ), 1.0 );
  if ( clip.w <= 0.0 ) return;
  vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
  if ( any( lessThan( uv, vec2( 0.0 ) ) ) || any( greaterThan( uv, vec2( 1.0 ) ) ) ) return;

  // clip.w is the expected previous depth.
  vec2 hp = ( uv / uView.zw - 0.5 ) / uGrid.z;
  ivec2 b = ivec2( floor( hp ) );
  vec2 f = hp - vec2( b );
  vec4 h = vec4( 0.0 ); float ws = 0.0;
  float tol = 0.015 * clip.w + 0.03;
  for ( int i = 0; i < 4; i++ ) {
    ivec2 o = ivec2( i & 1, i >> 1 );
    ivec2 t = clamp( b + o, ivec2( 0 ), mx );
    vec2 bw = mix( 1.0 - f, f, vec2( o ) );
    float err = abs( texelFetch( tHistD, t, 0 ).r - clip.w );
    float w = bw.x * bw.y * clamp( 1.0 - err / tol, 0.0, 1.0 );
    h += texelFetch( tHist, t, 0 ) * w; ws += w;
  }
  float speed = length( hp - vec2( p ) );
  if ( ws < 0.3 ) {
    // Objects that travel with the camera stay put on screen.
    float err = abs( texelFetch( tHistD, p, 0 ).r - d );
    if ( err > 0.01 * d + 0.02 ) return;
    h = texelFetch( tHist, p, 0 ); ws = 1.0; speed = 4.0;
  }
  h /= ws;

  float m1 = c.a, m2 = c.a * c.a, lo = c.a, hi = c.a;
  for ( int i = 0; i < 4; i++ ) {
    ivec2 o = i == 0 ? ivec2( 2, 0 ) : i == 1 ? ivec2( -2, 0 ) : i == 2 ? ivec2( 0, 2 ) : ivec2( 0, -2 );
    float s = texelFetch( tSrc, clamp( p + o, ivec2( 0 ), mx ), 0 ).r * ratio;
    m1 += s; m2 += s * s; lo = min( lo, s ); hi = max( hi, s );
  }
  m1 /= 5.0;
  float sd = sqrt( max( m2 / 5.0 - m1 * m1, 0.0 ) );
  float moving = clamp( speed / 12.0, 0.0, 1.0 );
  float ext = sd * mix( 1.5, 0.75, moving ) + 0.01;
  h.a = clamp( h.a, max( lo, m1 - ext ), min( hi, m1 + ext ) );
  vec3 tolG = c.rgb * mix( 0.5, 0.2, moving ) + 1e-4;
  h.rgb = clamp( h.rgb, c.rgb - tolG, c.rgb + tolG );
  float a = uT.x * mix( 1.0, 0.6, moving ) * clamp( ws * 1.5, 0.0, 1.0 );
  o0 = mix( c, h, a );
}`;

export const TEMPORAL_VERT = /* glsl */ `
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

/** Full-resolution resolve, injected into the composite. Relies on tDepth, uDepth and linearDepth. */
export const APPLY = /* glsl */ `
uniform sampler2D tGi;
uniform sampler2D tGiDepth;
uniform vec4 uGiA; // x direct AO weight, y working scale, z exposure, w debug
uniform vec4 uGiB; // rgb inverse ambient tint, w ambient radiance (irradiance / pi)
uniform vec4 uGiC; // x direct radiance estimate, y albedo prior, z bounce limit, w night
uniform vec2 uGiD; // x indoor, y absolute night allowance
#define SG_W vec3( 0.2126, 0.7152, 0.0722 )

vec4 sgResolve( vec2 fragPx ) {
  float d = linearDepth( texelFetch( tDepth, ivec2( fragPx ), 0 ).r );
  vec2 h = ( fragPx - 0.5 ) / uGiA.y;
  ivec2 b = ivec2( floor( h + 1e-3 ) );
  vec2 f = clamp( h - vec2( b ), 0.0, 1.0 );
  ivec2 mx = textureSize( tGi, 0 ) - 1;
  vec4 acc = vec4( 0.0 ), near = vec4( 0.0, 0.0, 0.0, 1.0 );
  float ws = 0.0, best = 1e9;
  for ( int i = 0; i < 4; i++ ) {
    ivec2 o = ivec2( i & 1, i >> 1 );
    ivec2 t = clamp( b + o, ivec2( 0 ), mx );
    float err = abs( texelFetch( tGiDepth, t, 0 ).r - d ) / ( d + 1e-3 );
    vec4 s = texelFetch( tGi, t, 0 );
    vec2 bw = mix( 1.0 - f, f, vec2( o ) );
    float w = bw.x * bw.y * ( exp2( -err * 120.0 ) + 1e-4 );
    acc += s * w; ws += w;
    if ( err < best ) { best = err; near = s; }
  }
  return ws > 0.02 ? acc / ws : near;
}

vec3 sgApply( vec3 c, float a, vec4 g, float amount ) {
  float share = clamp( 1.0 - a, 0.0, 1.0 );
  if ( share <= 0.002 ) return c;
  float recv = clamp( share / ${MASK_KNEE.toFixed(2)}, 0.0, 1.0 );
  float ind = clamp( ( share - ${MASK_KNEE.toFixed(2)} ) / ${(1 - MASK_KNEE).toFixed(2)}, 0.0, 1.0 );
  float l = max( dot( c, SG_W ), 1e-6 );

  // Albedo estimate: radiance over the light this pixel probably receives.
  float E = uGiB.w + ( 1.0 - ind ) * uGiC.x;
  float albL = clamp( l / max( E, 1e-5 ), 0.04, 1.2 );
  // At night and indoors the incident light is unknown, so lean on the prior and keep some texture.
  float art = max( uGiC.w, uGiD.x );
  albL = clamp( uGiC.y * pow( albL / uGiC.y, mix( 0.6, 0.35, art ) ), 0.05, 0.7 );
  vec3 tint = c / l * mix( vec3( 1.0 ), uGiB.rgb, ind );
  tint /= max( dot( tint, SG_W ), 1e-4 );
  tint = clamp( mix( vec3( 1.0 ), tint, mix( 0.45, 0.3, art ) ), 0.5, 1.6 );
  vec3 alb = albL * tint;

  // Multi-bounce occlusion (Jimenez et al. 2016) with this pixel's albedo.
  float v = clamp( g.a, 0.0, 1.0 );
  vec3 ma = clamp( alb, 0.0, 0.9 );
  vec3 A = 2.0404 * ma - 0.3324, B = -4.7951 * ma + 0.6417, C = 2.7552 * ma + 0.6903;
  vec3 mb = clamp( max( vec3( v ), ( ( v * A + B ) * v + C ) * v ), 0.0, 1.0 );
  float aoShare = min( recv * mix( uGiA.x, 1.0, ind ) * amount, 1.0 );
  // Ease occlusion in the darkest tones.
  aoShare *= mix( mix( 0.85, 1.0, smoothstep( 0.004, 0.03, l ) ), 1.0, art );
  vec3 o = c * max( 1.0 - aoShare * ( 1.0 - mb ), 0.0 );

  // Bounce matters most in shade; sunlit receivers keep their contrast.
  vec3 add = alb * g.rgb * recv * mix( mix( 0.4, 0.8, art ), 1.0, ind );
  // Foliage already models light scattered through its canopy.
  float leaf = smoothstep( 0.05, 0.3, ( c.g - max( c.r, c.b ) ) / l ) * ( 1.0 - art );
  add *= 1.0 - 0.6 * leaf;
  // Bound the lift relative to what is there, with a small absolute allowance.
  // After dark the bounce fills dim surroundings of lamps and leaves lit areas alone.
  float limN = ( uGiD.y + 1.2 * l ) * ( 1.0 - 0.85 * smoothstep( 0.8 * uGiD.y, 5.0 * uGiD.y, l ) ) * uGiC.z;
  float limD = uGiC.z * l + mix( 0.08, 0.03, uGiD.x ) * uGiB.w * uGiC.y;
  float lim = mix( limD, limN, uGiC.w );
  float al = dot( add, SG_W );
  add *= inversesqrt( 1.0 + ( al * al ) / ( lim * lim ) );
  vec3 res = o + add;
  // Keep the result from gaining more colour than the surface or a muted bounce carries.
  float rl = max( dot( res, SG_W ), 1e-6 );
  float s0 = ( max( c.r, max( c.g, c.b ) ) - min( c.r, min( c.g, c.b ) ) ) / l;
  float s1 = ( max( res.r, max( res.g, res.b ) ) - min( res.r, min( res.g, res.b ) ) ) / rl;
  float cap = max( s0, mix( 0.35, 0.9, uGiC.w ) );
  return s1 > cap ? mix( vec3( rl ), res, cap / s1 ) : res;
}
`;

export const APPLY_PASS = HEAD + /* glsl */ `
uniform vec4 uDepth;
uniform vec3 uProj;
uniform sampler2D tDepth;
uniform sampler2D tColor;
uniform float uAOAmount;
float linearDepth( float raw ) {
  if ( uProj.z > 0.5 ) return raw >= 0.999999 ? uDepth.w : min( exp2( raw * uDepth.x ) - 1.0, uDepth.w );
  float den = raw + uDepth.y;
  return clamp( uDepth.x / ( abs( den ) < 1e-12 ? 1e-12 : den ), 0.0, uDepth.w );
}
` + APPLY + /* glsl */ `
void main() {
  vec4 s = texelFetch( tColor, ivec2( gl_FragCoord.xy ), 0 );
  gl_FragColor = vec4( sgApply( sgClean( s.rgb ), sgBad( s.a ) ? 1.0 : s.a, sgResolve( gl_FragCoord.xy ), uAOAmount ), 1.0 );
}`;
