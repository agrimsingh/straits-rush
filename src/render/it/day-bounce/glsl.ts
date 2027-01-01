import { CELL, HM } from './city';
import { FN, FSPAN, LEVELS, LEVEL_GLSL } from './field';

/** Per-frame shaders of the facade bounce. View space has +z into the screen. */

const HEAD = /* glsl */ `
varying vec2 vUv;
#define DBW vec3( 0.2126, 0.7152, 0.0722 )
float dbLum( vec3 c ) { return dot( c, DBW ); }
`;

const VIEW = HEAD + /* glsl */ `
uniform vec4 uDbMask; // x weight of direct light in the mask, y 1 for the GI mask layout, z reach of the mask
uniform vec4 uDepth;
uniform vec3 uProj;
uniform vec4 uGrid;  // xy working size, z full pixels per working pixel
uniform vec4 uView;  // xy projection offset, zw 1/full size
uniform sampler2D tColor;
uniform sampler2D tDepth;
// x receiver share, y indirect fraction of the diffuse light.
vec2 dbMask( float a ) {
  float s = ( floatBitsToUint( a ) & 0x7f800000u ) == 0x7f800000u ? 0.0 : clamp( 1.0 - a, 0.0, 1.0 );
  float k = uDbMask.y > 0.5 ? 0.3 : max( uDbMask.x, 0.05 );
  return vec2( clamp( s / k, 0.0, 1.0 ), clamp( ( s - k ) / ( 1.0 - k ), 0.0, 1.0 ) );
}
float dbDepth( float raw ) {
  if ( uProj.z > 0.5 ) return raw >= 0.999999 ? uDepth.w : min( exp2( raw * uDepth.x ) - 1.0, uDepth.w );
  float den = raw + uDepth.y;
  return clamp( uDepth.x / ( abs( den ) < 1e-12 ? 1e-12 : den ), 0.0, uDepth.w );
}
vec3 dbPos( vec2 full, float d ) {
  vec2 ndc = ( full + 0.5 ) * uView.zw * 2.0 - 1.0;
  return vec3( ( ndc + uView.xy ) * uProj.xy * d, d );
}
vec3 dbClean( vec3 c ) {
  uvec3 e = floatBitsToUint( c ) & 0x7f800000u;
  return any( equal( e, uvec3( 0x7f800000u ) ) ) ? vec3( 0.0 ) : clamp( c, 0.0, 1024.0 );
}
`;


/** rgb gain on the pixel, a depth. */
export const RESOLVE = VIEW + LEVEL_GLSL + /* glsl */ `
uniform sampler2D tH; uniform sampler2D tS; uniform sampler2D tF0; uniform sampler2D tF1; uniform sampler2D tExp;
uniform mat4 uToWorld;
uniform vec4 uMap;   // xy origin of the height map, zw origin of the field
uniform vec4 uSun;   // xyz toward the sun, w strength
uniform vec4 uA;     // x bounce read as half, y EV at full bounce, z EV at no bounce, w sharpness
uniform vec4 uB;     // x, y range of the indirect fraction read as shade, z share on glass, w share beyond the mask
uniform vec4 uC;     // x fade start, y fade end, z height where facades begin, w probe offset
uniform vec4 uD;     // x, y range of wall brightness over which lift fades, z lift kept on bright walls, w saturation of field colour
uniform vec4 uH;     // x warmth kept on blue glass, y height below which thin posts are left out, z radius of the wall estimate in m, w share read against the local mean
uniform vec4 uE;     // x light beyond the field, z closeness needed, w kept on foliage
uniform vec4 uF;     // x face contrast, y share of the sun-facing term, z height where warmth fades, w soffit gain
uniform vec4 uG;     // x weight of geometric shade, y tall fallback, z evening out over height, w extra EV near the ground
uniform vec3 uWarm;  // tint of full bounce near the ground
uniform vec3 uHigh;  // tint of full bounce high up
uniform vec3 uCool;  // tint where no bounce arrives

float D( ivec2 p ) { return min( dbDepth( texelFetch( tDepth, clamp( p, ivec2( 0 ), textureSize( tDepth, 0 ) - 1 ), 0 ).r ), 8000.0 ); }
float edge( float c, float l1, float l2, float r1, float r2 ) {
  float dl = abs( 2.0 * l1 - l2 - c ), dr = abs( 2.0 * r1 - r2 - c );
  return dl < dr ? c - l1 : r1 - c;
}
vec2 fuv( vec2 at, int lv ) {
  vec2 q = clamp( at, vec2( 0.5 / ${FN}.0 ), vec2( 1.0 - 0.5 / ${FN}.0 ) );
  return vec2( q.x, ( q.y + float( lv ) ) / ${LEVELS.length}.0 );
}
float rel = 1.0; // light on this face over the mean of all four, set by field()
// x light on a wall with these axis weights, y light on a soffit.
vec2 field( vec2 at, float h, vec4 ax, out vec3 chroma ) {
  int lv = 0;
  for ( int i = 0; i < ${LEVELS.length - 2}; i++ ) if ( h > DBL[i + 1] ) lv = i + 1;
  float f = clamp( ( h - DBL[lv] ) / ( DBL[lv + 1] - DBL[lv] ), 0.0, 1.0 );
  vec2 u0 = fuv( at, lv ), u1 = fuv( at, lv + 1 );
  vec4 a = mix( max( textureLod( tF0, u0, 0.0 ), 0.0 ), max( textureLod( tF0, u1, 0.0 ), 0.0 ), f );
  vec4 c = mix( textureLod( tF1, u0, 0.0 ), textureLod( tF1, u1, 0.0 ), f );
  float cl = dbLum( c.rgb );
  chroma = cl > 1e-4 ? clamp( c.rgb / cl, 0.6, 1.6 ) : vec3( 1.0 );
  float mean = dot( a, vec4( 0.25 ) );
  rel = dot( a, ax ) / max( mean, 1e-4 );
  return vec2( max( mean + ( dot( a, ax ) - mean ) * uF.x, 0.0 ), c.a );
}

void main() {
  int k = int( uGrid.z );
  ivec2 mx = textureSize( tDepth, 0 ) - 1;
  ivec2 ip = min( ivec2( gl_FragCoord.xy ) * k + k / 2, mx );
  vec2 fp = vec2( ip );
  float d = D( ip );
  gl_FragColor = vec4( 1.0, 1.0, 1.0, d );
  float fade = ( 1.0 - smoothstep( uC.x, uC.y, d ) ) * uSun.w;
  if ( fade <= 0.0 ) return;

  vec3 P = dbPos( fp, d );
  vec3 Pw = ( uToWorld * vec4( P, 1.0 ) ).xyz;
  vec2 hm = ( Pw.xz - uMap.xy ) / ${CELL.toFixed(1)};
  bool inMap = all( greaterThan( hm, vec2( 0.0 ) ) ) && all( lessThan( hm, vec2( ${HM}.0 ) ) );
  vec4 hc = inMap ? texelFetch( tH, ivec2( hm ), 0 ) : vec4( 4.0, 4.0, 400.0, 1.0 );
  float h = Pw.y - hc.g;
  // Buildings only: on or beside a mapped footprint. Elsewhere only tall structures count.
  float on = smoothstep( uE.z, uE.z + 0.25, hc.a ) * ( 1.0 - smoothstep( hc.b + 10.0, hc.b + 30.0, Pw.y ) );
  on = max( on, uG.y * smoothstep( 20.0, 30.0, h ) ) * smoothstep( 0.3, 1.0, h );
  if ( on <= 0.001 ) return;

  int s = max( k, 2 );
  float fs = float( s );
  float dx = edge( d, D( ip - ivec2( s, 0 ) ), D( ip - ivec2( 2 * s, 0 ) ), D( ip + ivec2( s, 0 ) ), D( ip + ivec2( 2 * s, 0 ) )) / fs;
  float dy = edge( d, D( ip - ivec2( 0, s ) ), D( ip - ivec2( 0, 2 * s ) ), D( ip + ivec2( 0, s ) ), D( ip + ivec2( 0, 2 * s ) )) / fs;
  vec3 N = normalize( cross( dbPos( fp + vec2( 0, 1 ), d + dy ) - P, dbPos( fp + vec2( 1, 0 ), d + dx ) - P ) );
  if ( dot( N, P ) > 0.0 ) N = -N;
  vec3 Nw = mat3( uToWorld ) * N;
  float facade = on * ( 1.0 - smoothstep( 0.45, 0.7, Nw.y ) );
  if ( facade <= 0.001 ) return;
  vec2 nh = Nw.xz / max( length( Nw.xz ), 1e-3 );
  float mpp = d * uProj.y * 2.0 * uView.w; // metres per pixel
  if ( h < uC.z + 3.0 && inMap ) {
    // Near the street, keep to walls with a building right behind them and leave posts, signs and people out.
    float back = 0.0;
    for ( int i = 0; i < 3; i++ ) {
      vec4 q = texelFetch( tH, clamp( ivec2( hm - nh * ( 0.4 + float( i ) * 0.6 ) ), ivec2( 0 ), ivec2( ${HM - 1} ) ), 0 );
      back = max( back, step( Pw.y + 1.0, q.r ) );
    }
    int r = int( clamp( 1.6 / mpp, 2.0, 120.0 ) );
    float tol = 1.5 + 0.05 * d;
    float wide = step( D( ip - ivec2( r, 0 ) ), d + tol ) * step( D( ip + ivec2( r, 0 ) ), d + tol );
    facade *= mix( back * wide, 1.0, smoothstep( uC.z, uC.z + 3.0, h ) );
    if ( facade <= 0.001 ) return;
  }

  // Shade from the material's own split of light, or from facing and the height map.
  vec4 raw = texelFetch( tColor, ip, 0 );
  vec2 m = dbMask( raw.a );
  float geo = 1.0 - smoothstep( 0.0, 0.25, dot( Nw, uSun.xyz ) );
  if ( inMap ) {
    ivec2 q = clamp( ivec2( hm + nh * 1.5 ), ivec2( 0 ), ivec2( ${HM - 1} ) );
    geo = max( geo, 1.0 - smoothstep( -3.0, 3.0, Pw.y - texelFetch( tS, q, 0 ).r ) );
  }
  float known = 1.0 - smoothstep( uDbMask.z * 0.8, uDbMask.z, d );
  float shade = mix( geo * uB.w, mix( uB.z * geo, mix( smoothstep( uB.x, uB.y, m.y ), geo, uG.x ), m.x ), known );
  if ( shade <= 0.001 ) return;

  if ( h < uH.y ) {
    // Posts and trunks standing before a wall.
    int r = int( clamp( 1.0 / mpp, 2.0, 80.0 ) );
    float gap = 2.5 + 0.05 * d;
    facade *= 1.0 - step( d + gap, D( ip - ivec2( r, 0 ) ) ) * step( d + gap, D( ip + ivec2( r, 0 ) ) );
    if ( facade <= 0.001 ) return;
  }
  // Brightness and colour of the stretch of wall around this point, so its texture keeps its contrast.
  vec3 c0 = dbClean( raw.rgb );
  float ls = 0.0, ws = 0.0;
  vec3 cs = vec3( 0.0 );
  float rr = clamp( uH.z / mpp, 6.0, 48.0 );
  for ( int i = 0; i < 12; i++ ) {
    float a = float( i ) * 2.39996, rad = sqrt( ( float( i ) + 0.3 ) / 12.0 ) * rr;
    ivec2 q = clamp( ip + ivec2( vec2( cos( a ), sin( a ) ) * rad ), ivec2( 0 ), mx );
    float w = i == 0 ? 1.0 : 1.0 - smoothstep( 0.04, 0.15, abs( D( q ) - d ) / d );
    vec3 c = dbClean( texelFetch( tColor, q, 0 ).rgb );
    float l = dbLum( c ) + 1e-4;
    ls += log2( l ) * w; cs += c / l * w; ws += w;
  }
  float wall = exp2( ls / ws ) * texelFetch( tExp, ivec2( 0 ), 0 ).r;
  cs /= ws;
  // Foliage in front of walls: yellow green, unlike the cyan of green glass.
  vec3 n0 = c0 / ( dbLum( c0 ) + 1e-4 );
  float leaf = max( smoothstep( 0.06, 0.2, cs.g - max( cs.r, cs.b ) ) * smoothstep( 0.05, 0.25, cs.g - cs.b ),
                    smoothstep( 0.1, 0.3, n0.g - max( n0.r, n0.b ) ) * smoothstep( 0.1, 0.3, n0.g - n0.b ) );
  facade *= mix( 1.0, uE.w, leaf * ( 1.0 - smoothstep( 40.0, 60.0, h ) ) );

  vec2 at = ( Pw.xz + nh * uC.w - uMap.zw ) / ${FSPAN.toFixed(1)};
  vec2 ed = min( at, 1.0 - at );
  float inside = smoothstep( 0.0, 0.1, min( ed.x, ed.y ) );
  vec4 ax = max( vec4( nh.x, -nh.x, nh.y, -nh.y ), 0.0 ); ax *= ax;
  vec3 chroma;
  vec2 f = field( at, h, ax, chroma );
  float e = mix( f.x, f.y * uF.w, smoothstep( 0.3, 0.8, -Nw.y ) );

  // Walls turned from the sun face sunlit neighbours.
  vec2 sd = uSun.xz / max( length( uSun.xz ), 1e-3 );
  float away = clamp( ( 0.15 - dot( nh, sd ) ) / 1.15, 0.0, 1.0 );
  float typical = mix( 1.0, 0.35, smoothstep( 20.0, 160.0, h ) );
  float x = mix( uE.x * ( 0.4 + 1.2 * away ), e / ( uA.x * mix( 1.0, typical, uG.z ) ), inside );
  // Optionally weigh this face against the mean around it, which separates the faces of one tower.
  x = mix( x, mix( 1.0, clamp( rel, 0.2, 2.5 ), inside ) * sqrt( max( x, 0.05 ) ), uH.w );
  x *= mix( 1.0, 0.3 + 1.4 * away, uF.y );
  x = pow( max( x, 1e-4 ), uA.w );
  float t = x / ( 1.0 + x );

  float lowF = 1.0 - smoothstep( 0.0, uF.z, h );
  float room = 1.0 - clamp( log2( wall / uD.x ) / log2( uD.y / uD.x ), 0.0, 1.0 );
  float ev = mix( uA.z, uA.y + uG.w * lowF, t );
  ev = ev > 0.0 ? ev * mix( uD.z, 1.0, room ) : ev * mix( 1.0, 0.5, room );

  // Blue glass takes less of the warmth of the ground.
  float blue = smoothstep( 0.1, 0.5, cs.b - cs.r );
  vec3 lit = mix( uHigh, uWarm, lowF * mix( 1.0, uH.x, blue ) ) * max( mix( vec3( 1.0 ), chroma, uD.w ), 0.0 );
  vec3 tint = mix( uCool, lit, t );
  vec3 g = exp2( ev ) * tint / dbLum( tint );
  g = mix( vec3( 1.0 ), g, shade * facade * fade );
  gl_FragColor = vec4( g, d );
}`;

export const BLUR = HEAD + /* glsl */ `
uniform sampler2D tSrc;
uniform ivec2 uDir;
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy ), mx = textureSize( tSrc, 0 ) - 1;
  vec4 c = texelFetch( tSrc, p, 0 );
  vec3 acc = c.rgb; float ws = 1.0;
  float inv = 1.0 / ( 0.04 * c.a + 0.1 );
  for ( int i = 1; i <= 8; i++ ) {
    int o = i <= 4 ? i : 4 - i;
    vec4 t = texelFetch( tSrc, clamp( p + uDir * o, ivec2( 0 ), mx ), 0 );
    float w = ( 1.0 - 0.2 * float( abs( o ) ) ) * clamp( 1.0 - abs( t.a - c.a ) * inv, 0.0, 1.0 );
    acc += t.rgb * w; ws += w;
  }
  gl_FragColor = vec4( acc / ws, c.a );
}`;

/** Folded into the composite after metering, so exposure and the road stay as they are. */
export const APPLY = /* glsl */ `
uniform sampler2D tDb;
uniform vec4 uDbA; // x scale, z kept on bright pixels, w saturation of the wall colour
uniform vec4 uDbB; // xyz tint of the darkest tones, w brightness below which it applies
vec3 dbGain() {
  vec2 h = ( gl_FragCoord.xy - 0.5 - floor( uDbA.x * 0.5 ) ) / uDbA.x;
  ivec2 b = ivec2( floor( h ) );
  vec2 f = h - vec2( b );
  ivec2 mx = textureSize( tDb, 0 ) - 1;
  vec4 s0 = texelFetch( tDb, clamp( b, ivec2( 0 ), mx ), 0 ), s1 = texelFetch( tDb, clamp( b + ivec2( 1, 0 ), ivec2( 0 ), mx ), 0 );
  vec4 s2 = texelFetch( tDb, clamp( b + ivec2( 0, 1 ), ivec2( 0 ), mx ), 0 ), s3 = texelFetch( tDb, clamp( b + ivec2( 1, 1 ), ivec2( 0 ), mx ), 0 );
  vec3 dev = abs( s0.rgb - 1.0 ) + abs( s1.rgb - 1.0 ) + abs( s2.rgb - 1.0 ) + abs( s3.rgb - 1.0 );
  if ( dev.r + dev.g + dev.b < 0.004 ) return vec3( 1.0 );
  float d = linearDepth( texelFetch( tDepth, ivec2( gl_FragCoord.xy ), 0 ).r );
  vec4 err = abs( vec4( s0.a, s1.a, s2.a, s3.a ) - d ) / ( d + 1e-3 );
  vec4 w = vec4( ( 1.0 - f.x ) * ( 1.0 - f.y ), f.x * ( 1.0 - f.y ), ( 1.0 - f.x ) * f.y, f.x * f.y ) * ( exp2( -err * 50.0 ) + 1e-3 );
  return ( s0.rgb * w.x + s1.rgb * w.y + s2.rgb * w.z + s3.rgb * w.w ) / max( dot( w, vec4( 1.0 ) ), 1e-8 );
}
vec3 dbApply( vec3 c ) {
  vec3 g = dbGain();
  if ( g == vec3( 1.0 ) ) return c;
  float l = dot( c, W709 ), gl = max( dot( g, W709 ), 1e-3 );
  vec3 tint = g / gl;
  // How far this pixel is in the effect, read back from its gain.
  float on = clamp( ( abs( gl - 1.0 ) + length( tint - 1.0 ) ) * 12.0, 0.0, 1.0 );
  float leaf = smoothstep( 0.12, 0.35, ( c.g - max( c.r, c.b ) ) / ( l + 1e-4 ) );
  on *= 1.0 - leaf;
  float lift = gl > 1.0 ? mix( gl, 1.0, ( 1.0 - uDbA.z ) * smoothstep( 0.3, 1.5, l ) ) : gl;
  vec3 o = max( mix( vec3( l ), c, mix( 1.0, uDbA.w, on ) ), 0.0 );
  o *= lift * tint * mix( vec3( 1.0 ), uDbB.rgb, on * ( 1.0 - smoothstep( 0.0, uDbB.w, l ) ) );
  return mix( o, c, leaf );
}
`;

/** The composite with the pass applied to its exposed light, or null if its shape changed. */
export function foldDayBounce(src: string): string | null {
  const IN = 'c *= e;';
  const main = src.lastIndexOf('void main()'), at = src.indexOf(IN, main);
  if (main < 0 || at < 0 || !src.includes('linearDepth') || !src.includes('W709')) return null;
  return src.slice(0, main) + APPLY + src.slice(main, at + IN.length) + ' c = dbApply( c );' + src.slice(at + IN.length);
}
