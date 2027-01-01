import { INSHADE_APPLY, INSHADE_PARS, inShadeOn } from '../../inshade';

export const MW = 64, MH = 36, BINS = 32, BANDS = 6, SOLVED = 6, ATLAS_H = MH + 2;

const HEAD = /* glsl */ `
varying vec2 vUv;
#define W709 vec3( 0.2126, 0.7152, 0.0722 )
float Y( vec3 c ) { return dot( c, W709 ); }
`;

/** Shared by the meter and the composite. Chroma is roughly CIELAB C. */
const COMMON = /* glsl */ `
uniform vec3 uCamUp;
float camChroma( vec3 c ) { return ( max( c.r, max( c.g, c.b ) ) - min( c.r, min( c.g, c.b ) ) ) * 80.0; }
vec3 camP( vec2 uv, float d ) { return vec3( ( uv * 2.0 - 1.0 ) * uProj.xy * d, d ); }
`;

const OUT = 'gl_FragColor = vec4( o, 1.0 );';
const METER = COMMON + /* glsl */ `
uniform float uCamRad;
vec2 camUv; vec2 camPx; vec3 camOut; vec3 camIn;
float camDepth( vec2 uv ) { return linearDepth( textureLod( tDepth, uv, 0.0 ).r ); }
vec3 camAt( vec2 uv ) { return camP( uv, camDepth( uv ) ); }
`;
const METER_MAIN = /* glsl */ `
vec3 camProbe( vec2 uv, vec2 full ) { camUv = uv; camPx = floor( uv * full ) + 0.5; camHost(); return clamp( camOut, 0.0, 1.0 ); }
void main() {
  ivec2 px = ivec2( gl_FragCoord.xy );
  bool second = px.y >= ${MH};
  ivec2 cell = ivec2( px.x, second ? px.y - ${MH} : px.y );
  vec2 full = vec2( textureSize( tColor, 0 ) );
  vec2 sz = 1.0 / vec2( ${MW}.0, ${MH}.0 ), uv = ( vec2( cell ) + 0.5 ) * sz;
  // Two point samples keep the spread of the full frame; averaging radiance would lift its shadows.
  vec3 a = camProbe( uv - sz * 0.25, full ), rad = camIn;
  vec3 b = camProbe( uv + sz * 0.25, full ); rad = 0.5 * ( rad + camIn );
  vec3 col = 0.5 * ( a + b );
  float d = camDepth( uv ), drop = 0.0;
  vec3 p = camP( uv, d );
  if ( d < 120.0 && -dot( p, uCamUp ) > 0.3 ) {
    vec2 e = sz * 0.3;
    vec3 r = camAt( uv + vec2( e.x, 0 ) ) - p, l = p - camAt( uv - vec2( e.x, 0 ) );
    vec3 u = camAt( uv + vec2( 0, e.y ) ) - p, dn = p - camAt( uv - vec2( 0, e.y ) );
    vec3 n = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( u.z ) < abs( dn.z ) ? u : dn ) + 1e-9 );
    if ( dot( n, p ) > 0.0 ) n = -n;
    if ( dot( n, uCamUp ) > 0.85 ) drop = -dot( p, uCamUp );
  }
  if ( !second ) { gl_FragColor = vec4( col, drop ); return; }
  int dx = abs( cell.x - ${MW / 2} );
  bool kart = dx < 7 && cell.y > 3 && cell.y < 16;
  bool road = drop > 0.0 && cell.y < 18 && dx < 25 - cell.y && !kart && camChroma( col ) < 10.0;
  gl_FragColor = vec4( clamp( dot( rad, W709 ) * uCamRad, 0.005, 1.0 ), road ? 1.0 : 0.0, dot( a, W709 ), dot( b, W709 ) );
}`;

/**
 * The host composite turned into a low-resolution meter, so metering sees the same occlusion, bloom and grade.
 * Rows 0..MH-1: display rgb and how far ground lies below the camera. Rows above: x radiance, y metered road, zw point lumas.
 */
export function meterFrom(src: string): string | null {
  const main = src.lastIndexOf('void main()'), out = src.lastIndexOf(OUT), fetch = 'vec3 c = clean( src.rgb );';
  if (main < 0 || out < main || !src.includes(fetch)) return null;
  const body = src.slice(main, out).replace('void main()', 'void camHost()').replaceAll('gl_FragCoord.xy', 'camPx').replaceAll('vUv', 'camUv')
    .replace(fetch, `${fetch} camIn = c;`).replaceAll(OUT, '{ camOut = o; return; }');
  return src.slice(0, main) + METER + body + 'camOut = o; }\n' + METER_MAIN;
}

/** Rows 0..BANDS-1: partial histograms (x frame, y road, z sunlit road, w shaded road). Row BANDS: per-column sums. */
export const HIST = HEAD + /* glsl */ `
uniform sampler2D tMeter;
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy );
  if ( p.y < ${BANDS} ) {
    vec4 n = vec4( 0.0 );
    for ( int y = 0; y < ${MH / BANDS}; y++ ) for ( int x = 0; x < ${MW}; x++ ) {
      ivec2 q = ivec2( x, p.y * ${MH / BANDS} + y );
      vec4 k = texelFetch( tMeter, q + ivec2( 0, ${MH} ), 0 );
      ivec2 bin = min( ivec2( k.zw * ${BINS}.0 ), ivec2( ${BINS - 1} ) );
      n.x += ( bin.x == p.x ? 0.5 : 0.0 ) + ( bin.y == p.x ? 0.5 : 0.0 );
      if ( k.y > 0.5 && min( int( Y( texelFetch( tMeter, q, 0 ).rgb ) * ${BINS}.0 ), ${BINS - 1} ) == p.x )
        n.yzw += vec3( 1.0, step( 0.09, k.x ), step( k.x, 0.078 ) );
    }
    gl_FragColor = n;
    return;
  }
  vec4 s = vec4( 0.0 );
  for ( int y = 0; y < ${MH}; y++ ) for ( int x = 0; x < 2; x++ ) {
    ivec2 q = ivec2( p.x * 2 + x, y ), top = ivec2( ${MW - 1}, ${MH - 1} );
    vec4 c = texelFetch( tMeter, q, 0 );
    float w = Y( texelFetch( tMeter, min( q + ivec2( 3, 0 ), top ), 0 ).rgb ) + Y( texelFetch( tMeter, max( q - ivec2( 3, 0 ), 0 ), 0 ).rgb )
            + Y( texelFetch( tMeter, min( q + ivec2( 0, 3 ), top ), 0 ).rgb ) + Y( texelFetch( tMeter, max( q - ivec2( 0, 3 ), 0 ), 0 ).rgb );
    bool side = c.a > 0.0 && y < 8 && abs( q.x - ${MW / 2} ) > 8 && abs( q.x - ${MW / 2} ) < 20;
    s += vec4( abs( Y( c.rgb ) - w * 0.25 ), 0.0, side ? c.a : 0.0, side ? 1.0 : 0.0 );
  }
  gl_FragColor = s / ${MH * 2}.0;
}`;

const CURVE = /* glsl */ `
float seg( float x, float x0, float x1, float y0, float y1 ) { return mix( y0, y1, clamp( ( x - x0 ) / max( x1 - x0, 1e-4 ), 0.0, 1.0 ) ); }
float curve( float x, vec4 m, vec4 t ) {
  if ( x < m.x ) return seg( x, 0.0, m.x, 0.0, t.x );
  if ( x < m.y ) return seg( x, m.x, m.y, t.x, t.y );
  if ( x < m.z ) return seg( x, m.y, m.z, t.y, t.z );
  if ( x < m.w ) return seg( x, m.z, m.w, t.z, t.w );
  return seg( x, m.w, 1.0, t.w, 1.0 );
}
`;

/** Solve the frame's response into one texel per group. */
export const SOLVE = HEAD + CURVE + /* glsl */ `
uniform sampler2D tHist;
uniform sampler2D tPrev;
uniform vec4 uT;    // target p5, p50, p95, p99
uniform vec4 uK;    // pull of each anchor
uniform vec4 uZ;    // half width of the band around each target left alone
uniform vec4 uL;    // x max anchor shift, y max expansion, z min slope, w tone on
uniform vec4 uC;    // x local target, y local pull, z camera height over the followed kart
uniform vec4 uG;    // x lit ground target, y pull down, z pull up, w largest lift
uniform vec4 uS;    // x shaded ground target, y its pull, z spread of even ground, w pull of that spread
uniform vec4 uTime; // x blend, y hold, z sun/shade split, w ground on
float hist[${BINS}];
vec3 gh[${BINS}];
float quant( float q, float total, int g ) {
  float want = q * total, acc = 0.0;
  for ( int i = 0; i < ${BINS}; i++ ) {
    float n = g < 0 ? hist[i] : gh[i][g];
    if ( acc + n >= want ) return ( float( i ) + ( want - acc ) / max( n, 1e-4 ) ) / ${BINS}.0;
    acc += n;
  }
  return 1.0;
}
void main() {
  int o = int( gl_FragCoord.x );
  vec4 prev = texelFetch( tPrev, ivec2( o, 0 ), 0 );
  if ( uTime.y > 0.5 ) { gl_FragColor = prev; return; }
  vec4 r;
  if ( o == 4 ) {
    vec4 s = vec4( 0.0 );
    for ( int i = 0; i < ${BINS}; i++ ) s += texelFetch( tHist, ivec2( i, ${BANDS} ), 0 );
    s /= ${BINS}.0;
    float lg = mix( 1.0, uC.x / max( s.x, 0.01 ), uC.y );
    r = vec4( mix( 1.0, clamp( lg, 1.0, 1.6 ), uL.w ), 0.0, s.w > 0.0 ? s.z / s.w : 2.3, s.x );
  } else {
    float total = 0.0; vec3 gs3 = vec3( 0.0 );
    for ( int i = 0; i < ${BINS}; i++ ) {
      vec4 n = vec4( 0.0 );
      for ( int j = 0; j < ${BANDS}; j++ ) n += texelFetch( tHist, ivec2( i, j ), 0 );
      hist[i] = n.x; gh[i] = n.yzw; total += n.x; gs3 += n.yzw;
    }
    vec4 m = vec4( quant( 0.05, total, -1 ), quant( 0.5, total, -1 ), quant( 0.95, total, -1 ), quant( 0.99, total, -1 ) );
    m.x = min( m.x, 0.6 ); m.y = max( m.y, m.x + 0.04 ); m.z = max( m.z, m.y + 0.06 ); m.w = max( m.w, m.z + 0.02 );
    m = min( m, vec4( 0.6, 0.8, 0.96, 0.99 ) );
    // Only frames outside the usual spread of photos are corrected.
    vec4 gap = uT - m;
    gap.x = min( gap.x, 0.0 ); gap.zw = max( gap.zw, 0.0 ); // expand only
    vec4 t = m + clamp( sign( gap ) * max( abs( gap ) - uZ, 0.0 ) * uK, -uL.x, uL.x );
    float lo = m.y - m.x, hi = m.z - m.y;
    t.x = t.y - clamp( t.y - t.x, lo * uL.z, lo * uL.y );
    t.z = t.y + clamp( t.z - t.y, hi * uL.z, hi * uL.y );
    t.x = max( t.x, 0.012 ); t.z = min( t.z, max( 0.92, m.z ) );
    t.w = clamp( max( t.w, t.z + ( m.w - m.z ) * 0.6 ), t.z + 0.01, max( 0.975, m.w ) );
    t = mix( m, t, uL.w );
    if ( o == 0 ) r = m;
    else if ( o == 1 ) r = t;
    else {
      float gt = gs3.x, seen = smoothstep( 0.02, 0.06, gt / total ) * uTime.w * ( 1.0 - smoothstep( 8.0, 14.0, uC.z ) );
      vec4 gc = vec4( 0.3, 0.5, 0.3, 0.5 ), gs = vec4( 0.0 ), gi = vec4( 0.0 );
      if ( seen > 0.0 ) {
        float g10 = quant( 0.1, gt, 0 ), g50 = quant( 0.5, gt, 0 ), g90 = quant( 0.9, gt, 0 );
        float c = curve( g50, m, t ), d = uG.x - c;
        float c2 = c + ( d < 0.0 ? d * uG.y : min( d * uG.z, uG.w ) );
        // Fixed-width anchors keep the curve steady while the spread of the road changes.
        float spread = max( curve( g90, m, t ) - curve( g10, m, t ), 0.04 );
        float h0 = 0.06, h1 = h0 * clamp( mix( 1.0, uS.z / spread, uS.w ), 0.85, 1.25 );
        vec4 even = vec4( c - h0, c + h0, c2 - h1, c2 + h1 );
        gc = even; gs = vec4( 0.0, 0.0, seen, 0.0 ); gi = vec4( g50, 0.0, 0.0, 0.0 );
        if ( uTime.z > 0.0 ) {
          // Sun and shade are told apart by scene radiance, which auto exposure leaves alone.
          // Both anchors always exist; a missing group borrows its place from the other, so the curve never jumps.
          float cls = max( gs3.y + gs3.z, 1.0 ), share = gs3.y / cls;
          float ws = smoothstep( 0.01, 0.04, gs3.y / gt ), wh = smoothstep( 0.01, 0.04, gs3.z / gt );
          float lit = ws > 0.0 ? curve( quant( 0.5, gs3.y, 1 ), m, t ) : c;
          float shade = wh > 0.0 ? curve( quant( 0.5, gs3.z, 2 ), m, t ) : c;
          float h = mix( max( shade * 1.8, shade + 0.15 ), lit, ws );
          float l = mix( h * 0.55, shade, wh );
          l = max( min( l, h - 0.08 ), 0.04 ); h = max( h, l + 0.08 );
          // Cameras hold sun a little lower when it fills the road.
          float sunT = uG.x + mix( 8.0, -7.0, smoothstep( 0.45, 0.9, share ) ) / 255.0;
          float shadeT = uS.x + mix( 0.0, -6.0, smoothstep( 0.15, 0.55, share ) ) / 255.0;
          float dh = sunT - h;
          float oh = ( dh < 0.0 ? dh * uG.y : min( dh * uG.z, uG.w ) ) * ws;
          float ol = clamp( ( shadeT - l ) * uS.y, -0.14, 0.14 ) * wh;
          // A missing group follows the present one partway, keeping the slope sane.
          oh = mix( ol * 0.5, oh, ws ); ol = mix( oh * 0.5, ol, wh );
          float h2 = h + oh, l2 = h2 - clamp( h2 - ( l + ol ), ( h - l ) * 0.6, ( h - l ) * 2.2 );
          gc = mix( even, vec4( l, h, l2, h2 ), uTime.z );
          gs = vec4( uTime.z, 0.0, seen, share );
          gi = vec4( g50, lit, shade, share );
        }
        gc.x = max( gc.x, 0.03 ); gc.z = max( gc.z, 0.03 );
      } else if ( uTime.x < 1.0 ) {
        // Keep the last curve while it fades out.
        if ( o == 2 ) gc = prev;
        if ( o == 3 ) gs = vec4( prev.xy, 0.0, prev.w );
      }
      r = o == 2 ? gc : o == 3 ? gs : gi;
    }
  }
  // The ground reference follows the camera faster than the response adapts.
  float rate = o == 4 ? min( uTime.x * 6.0, 1.0 ) : uTime.x;
  vec4 next = mix( prev, r, rate );
  // Cap how fast the ground correction itself can change.
  if ( o == 2 ) {
    vec2 was = prev.zw - prev.xy, lim = vec2( uTime.x * 0.06 );
    next.zw = next.xy + was + clamp( ( next.zw - next.xy ) - was, -lim, lim );
  }
  gl_FragColor = uTime.x >= 1.0 ? r : next;
}`;

/**
 * Everything the composite reads, in one texture to spare its samplers.
 * Rows 0..MH: x ground drop filled out from neighbours, y coverage, z local contrast offset, w local mean luma.
 * Last row, over input luma: x frame output, y ground offset, z shade weight, w ground weight.
 */
export const BAKE = HEAD + CURVE + /* glsl */ `
uniform sampler2D tSolve;
uniform sampler2D tMeter;
uniform vec4 uF; // x dimming of shaded tones, y highlight rolloff, z contact shadow lift
float ground( float x, vec4 g ) {
  if ( x < g.x ) {
    float y = x * g.z / max( g.x, 1e-3 );
    // Ease the darkest contact shadows on the road.
    float deep = 1.0 - smoothstep( 0.0, g.z * 0.55, y );
    return y + uF.z * deep * smoothstep( 0.0, 0.04, x ) * min( g.z, 0.5 );
  }
  if ( x < g.y ) return seg( x, g.x, g.y, g.z, g.w );
  // Above the lit anchor the slope starts at 1 so paint keeps its contrast, then bends into white.
  float off = g.w - g.y;
  float room = max( 1.0 - g.y, 1e-3 ), f = clamp( ( x - g.y ) / room, 0.0, 1.0 );
  if ( off >= 0.0 ) {
    float span = max( 1.0 - g.w, 1e-3 );
    return g.w + span * ( 1.0 - pow( 1.0 - f, clamp( room / span, 1.0, 3.0 ) ) );
  }
  return x + off * ( 1.0 - f * f );
}
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy );
  if ( p.y == ${MH + 1} ) {
    float x = float( p.x ) / ${MW - 1}.0;
    vec4 m = texelFetch( tSolve, ivec2( 0, 0 ), 0 ), t = texelFetch( tSolve, ivec2( 1, 0 ), 0 );
    vec4 g = texelFetch( tSolve, ivec2( 2, 0 ), 0 ), s = texelFetch( tSolve, ivec2( 3, 0 ), 0 );
    float h = min( 0.06, min( x, 1.0 - x ) );
    float y = ( curve( x - h, m, t ) + 2.0 * curve( x, m, t ) + curve( x + h, m, t ) ) * 0.25;
    float gy = ground( y, g );
    // Dim shaded midtones off the road and roll off the top.
    float mid = smoothstep( 0.15, 0.35, y ) * ( 1.0 - smoothstep( 0.5, 0.75, y ) );
    float fy = y * ( 1.0 - uF.x * mid );
    float over = max( fy - 0.8, 0.0 ) / 0.2;
    fy = mix( fy, fy > 0.8 ? 0.8 + 0.2 * over * ( 1.0 - 0.06 * over ) : fy, uF.y );
    gl_FragColor = vec4( fy, ( gy - fy ) * s.z, ( 1.0 - smoothstep( g.x, g.y, y ) ) * s.x, s.z );
    return;
  }
  ivec2 top = ivec2( ${MW - 1}, ${MH - 1} );
  p = min( p, top );
  vec4 gain = texelFetch( tSolve, ivec2( 4, 0 ), 0 );
  float ref = gain.z, l = Y( texelFetch( tMeter, p, 0 ).rgb );
  // Exclude raised surfaces near the kart; allow for slopes further out.
  float floor0 = abs( p.x - ${MW / 2} ) < 10 && p.y < 18 ? ref - 0.45 - 0.04 * float( p.y ) : max( 0.3, ref * 0.5 - 0.1 * float( p.y ) );
  float drop = 0.0, n = 0.0, wide = 0.0, ws = 0.0, near = 0.0, ns = 0.0;
  for ( int i = 0; i < 9; i++ ) {
    ivec2 o = ivec2( i % 3 - 1, i / 3 - 1 );
    vec4 nb = texelFetch( tMeter, clamp( p + o, ivec2( 0 ), top ), 0 );
    float a = nb.a;
    if ( a > floor0 ) { drop += a; n += 1.0; }
    float nl = Y( nb.rgb ), nd = ( nl - l ) / 0.12, nw = exp( -nd * nd );
    near += nl * nw; ns += nw;
    float v = Y( texelFetch( tMeter, clamp( p + o * 3, ivec2( 0 ), top ), 0 ).rgb );
    float dl = ( v - l ) / 0.2, w = exp( -dl * dl );
    wide += v * w; ws += w;
  }
  gl_FragColor = vec4( n > 0.0 ? drop / n : ref, n > 0.0 ? 1.0 : 0.0, clamp( l - wide / ws, -0.15, 0.15 ) * ( gain.x - 1.0 ), near / ns );
}`;

/** Folded into the end of the composite. */
const APPLY = COMMON + /* glsl */ `
uniform sampler2D tCam;
uniform float uCamW;
uniform vec4 uCamB; // x lit warmth, y shade cool, z ground on, w chroma where ground correction fades
uniform vec4 uCamC; // x taming of strong colour, y cooling, z foliage darkening
${inShadeOn ? INSHADE_PARS : ''}
vec3 camApply( vec3 src ) {
  src = clamp( src, 0.0, 1.0 );
  float l = dot( src, W709 );
  vec4 f = textureLod( tCam, vec2( vUv.x, vUv.y * ${MH}.0 / ${ATLAS_H}.0 ), 0.0 );
  float c0 = camChroma( src ), onRoad = 0.0;
  float flat0 = 0.0;
  if ( f.y > 0.01 ) {
    float d = linearDepth( texelFetch( tDepth, ivec2( gl_FragCoord.xy ), 0 ).r );
    float tol = 0.12 + 0.02 * d;
    flat0 = ( 1.0 - smoothstep( tol, tol * 2.0, abs( -dot( camP( vUv, d ), uCamUp ) - f.x ) ) )
          * min( f.y * 2.0, 1.0 ) * ( 1.0 - smoothstep( 70.0, 120.0, d ) );
  }
  // On the ground the curves follow the local mean, so expansion does not amplify fine texture.
  float key = clamp( l - clamp( l - f.w, -0.08, 0.08 ) * 0.7 * flat0, 0.0, 1.0 );
  vec4 k = textureLod( tCam, vec2( ( key * ${MW - 1}.0 + 0.5 ) / ${MW}.0, ${MH + 1.5} / ${ATLAS_H}.0 ), 0.0 );
  float y = k.x + ( l - key ) + f.z * ( 1.0 - 0.6 * flat0 );
  onRoad = flat0 * uCamB.z * ( 1.0 - smoothstep( uCamB.w, uCamB.w * 2.0, c0 ) );
  y += k.y * onRoad;
${inShadeOn ? INSHADE_APPLY : ''}  vec3 tint = mix( vec3( 0.6, -0.15, -0.45 ) * uCamB.x, vec3( -0.45, 0.05, 0.8 ) * uCamB.y, k.z ) * onRoad * k.w;
  float leaf = smoothstep( 0.01, 0.06, src.g - max( src.r, src.b ) );
  y = clamp( y * ( 1.0 - uCamC.z * leaf ), 0.0, 1.0 );
  float cg = mix( 1.0, clamp( y / max( l, 0.02 ), 0.6, 1.5 ), 0.4 ) * ( 1.0 - uCamC.x * smoothstep( 10.0, 32.0, c0 ) );
${inShadeOn ? '  cg *= isKeep;\n' : ''}  tint += vec3( -0.4, 0.0, 0.6 ) * uCamC.y * ( 1.0 - onRoad ) * smoothstep( 0.05, 0.3, y );
  vec3 o = y + ( src - l ) * cg + tint;
  float ol = clamp( dot( o, W709 ), 0.0, 1.0 );
  vec3 dv = o - ol;
  float mx = max( dv.r, max( dv.g, dv.b ) ), mn = min( dv.r, min( dv.g, dv.b ) );
  o = ol + dv * min( 1.0, min( ( 1.0 - ol ) / max( mx, 1e-4 ), ol / max( -mn, 1e-4 ) ) );
  return mix( src, o, uCamW );
}
`;

/** The composite with the camera response applied to its output, or null if its shape changed. */
export function foldCamera(src: string): string | null {
  const main = src.lastIndexOf('void main()'), out = src.lastIndexOf(OUT);
  if (main < 0 || out < main) return null;
  return src.slice(0, main) + APPLY + src.slice(main, out) + 'o = camApply( o );\n' + src.slice(out);
}
