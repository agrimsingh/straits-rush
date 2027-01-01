import { CELL, HM } from './city';

/** The bounce field: FN x FN probes of FCELL metres at several heights above the ground, stacked in one atlas. */
export const FN = 128, FCELL = 9, FSPAN = FN * FCELL, FOFF = (HM * CELL - FSPAN) / 2;
export const LEVELS = [2, 10, 30, 70, 150];

export const LEVEL_GLSL = /* glsl */ `
const float DBL[${LEVELS.length}] = float[${LEVELS.length}]( ${LEVELS.map((v) => v.toFixed(1)).join(', ')} );
`;

const HEAD = /* glsl */ `
uniform sampler2D tH;
#define CELL ${CELL.toFixed(1)}
#define HM ${HM}
#define DBW vec3( 0.2126, 0.7152, 0.0722 )
ivec2 cl( ivec2 p ) { return clamp( p, ivec2( 0 ), ivec2( HM - 1 ) ); }
vec4 H( ivec2 p ) { return texelFetch( tH, cl( p ), 0 ); }
`;

/** Height above which each column of the height map is in sunlight. */
export const SHADE = HEAD + /* glsl */ `
uniform vec3 uSunDir;
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy );
  float hl = max( length( uSunDir.xz ), 1e-3 );
  vec2 dir = uSunDir.xz / hl;
  float rise = uSunDir.y / hl * CELL;
  float top = H( p ).g - 2.0, t = 1.0;
  for ( int i = 0; i < 56; i++ ) {
    top = max( top, H( p + ivec2( floor( dir * t + 0.5 ) ) ).r - rise * t );
    t += max( 1.0, t * 0.07 );
  }
  gl_FragColor = vec4( top, 0.0, 0.0, 1.0 );
}`;

export const VERT3 = /* glsl */ `
void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

const OUT2 = /* glsl */ `
layout( location = 0 ) out vec4 o0;
layout( location = 1 ) out vec4 o1;
`;

/**
 * Sunlight bounced onto each probe by the ground, roofs and walls around it, in units of the sky light.
 * o0: light on walls facing +x, -x, +z, -z. o1: rgb mean light over those walls, a light on a soffit.
 */
export const FIELD = HEAD + LEVEL_GLSL + OUT2 + /* glsl */ `
uniform sampler2D tC;
uniform sampler2D tS;
uniform vec4 uSun;  // xyz toward the sun, w sun over sky irradiance
uniform vec3 uSunC;
uniform vec4 uK;    // x ground gain, y wall gain, z reach m, w distance falloff m
#define DIRS 12
#define STEPS 16
#define PI 3.14159265
float shadeAt( ivec2 p ) { return texelFetch( tS, cl( p ), 0 ).r; }
// Share of a wall's and of a soffit's view that lies below elevation angle a.
float fWall( float a ) { return 0.5 + ( a + sin( a ) * cos( a ) ) / PI; }
float fDown( float a ) { float c = cos( min( a, 0.0 ) ); return c * c; }

void main() {
  ivec2 px = ivec2( gl_FragCoord.xy );
  int lv = px.y / ${FN};
  vec2 at = ( vec2( px.x, px.y - lv * ${FN} ) + 0.5 ) * ${FCELL.toFixed(1)} + ${FOFF.toFixed(1)};
  ivec2 p = ivec2( at / CELL );
  vec4 c = H( p );
  float y0 = c.g + DBL[lv];
  // Probes inside a building step out to the nearest open side.
  if ( c.r > y0 - 0.5 ) {
    bool found = false;
    for ( int r = 1; r <= 4; r++ ) for ( int i = 0; i < 8; i++ ) {
      if ( found ) break;
      float a = float( i ) * 0.785398;
      ivec2 q = p + ivec2( floor( vec2( cos( a ), sin( a ) ) * float( r ) * 1.5 + 0.5 ) );
      vec4 s = H( q );
      if ( s.r < s.g + DBL[lv] - 0.5 ) { p = q; c = s; y0 = s.g + DBL[lv]; found = true; }
    }
    if ( !found ) { o0 = vec4( -1.0 ); o1 = vec4( 0.0 ); return; }
  }
  float hl = max( length( uSun.xz ), 1e-3 );
  vec2 sd = uSun.xz / hl;
  vec4 lobes = vec4( 0.0 ); vec3 sum = vec3( 0.0 ); float down = 0.0;
  for ( int i = 0; i < DIRS; i++ ) {
    float a = ( float( i ) + 0.5 ) * ( 2.0 * PI / float( DIRS ) );
    vec2 dir = vec2( cos( a ), sin( a ) );
    float hz = -0.5 * PI, t = 0.75, prev = c.r, w = 0.0;
    vec3 prevC = c.r > c.g + 2.0 ? vec3( 0.22 ) : texelFetch( tC, cl( p ), 0 ).rgb;
    float prevLit = step( shadeAt( p ), c.r + 0.5 );
    for ( int k = 0; k < STEPS; k++ ) {
      ivec2 q = p + ivec2( floor( dir * t + 0.5 ) );
      vec4 s = H( q );
      float dist = t * CELL;
      float fall = ( 1.0 - smoothstep( 0.65 * uK.z, uK.z, dist ) ) / ( 1.0 + dist / uK.w );
      vec3 L = vec3( 0.0 ); float dw = 0.0, dd = 0.0;
      // Floor of the stretch just crossed.
      float e0 = atan( prev - y0, dist );
      if ( e0 > hz ) {
        float f = fWall( e0 ) - fWall( hz ), g = fDown( e0 ) - fDown( hz );
        vec3 E = prevC * ( uSun.w * uSun.y * uK.x * prevLit * fall );
        L += E * f; dd += dot( E, DBW ) * g; dw += f; hz = e0;
      }
      vec4 col = texelFetch( tC, cl( q ), 0 );
      float e1 = atan( s.r - y0, dist );
      if ( e1 > hz + 0.002 ) {
        float f = fWall( e1 ) - fWall( hz ), g = fDown( e1 ) - fDown( hz );
        // Facing of the wall from the slope of the height map.
        vec2 gr = vec2( H( q + ivec2( 1, 0 ) ).r - H( q - ivec2( 1, 0 ) ).r, H( q + ivec2( 0, 1 ) ).r - H( q - ivec2( 0, 1 ) ).r );
        vec2 n = length( gr ) > 1.0 ? -normalize( gr ) : -dir;
        if ( dot( n, dir ) > 0.0 ) n = -dir;
        float lo = max( y0 + dist * tan( max( hz, -1.5 ) ), prev ), hi = s.r;
        float sh = shadeAt( p + ivec2( floor( dir * max( t - 1.0, 0.0 ) + 0.5 ) ) );
        float vis = clamp( ( hi - max( lo, sh ) ) / max( hi - lo, 0.5 ), 0.0, 1.0 );
        vec3 E = col.rgb * ( uSun.w * max( dot( n, sd ), 0.0 ) * hl * uK.y * vis * fall );
        L += E * f; dd += dot( E, DBW ) * g; dw += f; hz = e1;
      }
      sum += L; w += dot( L, DBW ); down += dd;
      prev = s.r;
      prevC = col.a > 0.5 ? vec3( 0.22, 0.21, 0.2 ) : col.rgb;
      prevLit = step( shadeAt( q ), s.r + 0.5 );
      t += max( 1.0, t * 0.24 );
      if ( hz > 1.5 ) break;
    }
    lobes += w * max( vec4( dir.x, -dir.x, dir.y, -dir.y ), 0.0 );
  }
  // (2 pi / DIRS) * (pi / 2) / pi
  o0 = lobes * ( PI / float( DIRS ) );
  o1 = vec4( sum * uSunC / float( DIRS ), down / float( DIRS ) );
}`;

/** Fills probes left inside buildings and softens the field within each level. */
export const SPREAD = OUT2 + /* glsl */ `
uniform sampler2D t0; uniform sampler2D t1;
uniform ivec2 uDir;
void main() {
  ivec2 px = ivec2( gl_FragCoord.xy );
  int lv = px.y / ${FN};
  ivec2 p = ivec2( px.x, px.y - lv * ${FN} );
  vec4 a = vec4( 0.0 ), b = vec4( 0.0 ); float ws = 0.0;
  for ( int i = -2; i <= 2; i++ ) {
    ivec2 q = clamp( p + uDir * i, ivec2( 0 ), ivec2( ${FN - 1} ) ) + ivec2( 0, lv * ${FN} );
    vec4 s = texelFetch( t0, q, 0 );
    float w = s.x < 0.0 ? 0.0 : exp( -float( i * i ) / 2.5 );
    a += s * w; b += texelFetch( t1, q, 0 ) * w; ws += w;
  }
  o0 = ws > 0.0 ? a / ws : vec4( -1.0 ); o1 = b / max( ws, 1e-4 );
}`;
