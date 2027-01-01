import { MAX_MOVERS } from './motion';

const COMMON = /* glsl */ `
varying vec2 vUv;
vec3 toY( vec3 c ) { return vec3( dot( c, vec3( 0.25, 0.5, 0.25 ) ), dot( c, vec3( 0.5, 0.0, -0.5 ) ), dot( c, vec3( -0.25, 0.5, -0.25 ) ) ); }
vec3 fromY( vec3 c ) { return clamp( vec3( c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z ), 0.0, 1.0 ); }
vec3 rgb( vec3 c ) { return clamp( c, 0.0, 1.0 ); }

// History alpha packs 8 bits of log depth, 4 bits of age and, in the sign, whether a mover was here.
// Each of the 4096 codes is an exactly representable half float.
float packMeta( float d, bool sky, float age, bool mover ) {
  float dq = sky ? 255.0 : clamp( floor( ( log2( max( d, 0.25 ) ) + 2.0 ) * 16.0 + 0.5 ), 0.0, 254.0 );
  float k = clamp( floor( age + 0.5 ), 0.0, 15.0 ) * 256.0 + dq;
  float s = exp2( floor( k / 1024.0 ) );
  float a = ( 1024.0 + mod( k, 1024.0 ) ) * s;
  return mover ? -a : a;
}
// x depth (1e6 for sky), y age, z mover
vec3 unpackMeta( float a ) {
  float m = abs( a );
  if ( !( m >= 1024.0 && m < 16384.0 ) ) return vec3( 0.0, 0.0, 0.0 );
  uint b = floatBitsToUint( m );
  float k = float( ( ( b >> 23 ) & 255u ) - 137u ) * 1024.0 + float( ( b >> 13 ) & 1023u );
  float age = floor( k / 256.0 ), dq = k - age * 256.0;
  return vec3( dq > 254.5 ? 1e6 : exp2( dq / 16.0 - 2.0 ), age, a < 0.0 ? 1.0 : 0.0 );
}`;

export const RESOLVE = COMMON + /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tHist;
uniform vec4 uDepth;
uniform vec3 uProj;
uniform vec4 uIn;   // input size, 1/size
uniform vec4 uOut;  // output size, 1/size
uniform vec4 uJit;  // xy jitter in ndc (unjittered = jittered + xy), zw full projection offset
uniform vec4 uT;    // x history valid, y debug, w camera motion 0..1
uniform vec4 uWater; // xyz world up in view space, w camera height above water (or -1e9)
uniform mat4 uReproj;
uniform mat4 uReprojSky;
uniform mat4 uToBox[${MAX_MOVERS}];
uniform mat4 uToPrev[${MAX_MOVERS}];
uniform vec4 uRect[${MAX_MOVERS}];
uniform vec4 uBounds;
uniform int uMovers;

float lin( float raw ) {
  if ( uProj.z > 0.5 ) return raw >= 0.999999 ? uDepth.w : min( exp2( raw * uDepth.x ) - 1.0, uDepth.w );
  float den = raw + uDepth.y;
  return clamp( uDepth.x / ( abs( den ) < 1e-12 ? 1e-12 : den ), 0.0, uDepth.w );
}
float depthAt( ivec2 p ) { return lin( texelFetch( tDepth, clamp( p, ivec2( 0 ), ivec2( uIn.xy ) - 1 ), 0 ).r ); }
vec3 colorAt( ivec2 p ) { return toY( rgb( texelFetch( tColor, clamp( p, ivec2( 0 ), ivec2( uIn.xy ) - 1 ), 0 ).rgb ) ); }
vec3 viewPos( vec2 uv, float d ) { return vec3( ( uv * 2.0 - 1.0 + uJit.zw ) * uProj.xy * d, -d ); }
vec3 metaAt( ivec2 p ) { return unpackMeta( texelFetch( tHist, clamp( p, ivec2( 0 ), ivec2( uOut.xy ) - 1 ), 0 ).a ); }

vec3 hist( vec2 uv ) {
  vec2 pos = uv * uOut.xy;
  vec2 c = floor( pos - 0.5 ) + 0.5, f = pos - c, f2 = f * f, f3 = f2 * f;
  vec2 w0 = f2 - 0.5 * ( f3 + f ), w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w3 = 0.5 * ( f3 - f2 ), w2 = 1.0 - w0 - w1 - w3;
  vec2 wm = w1 + w2, tm = ( c + w2 / wm ) * uOut.zw, t0 = ( c - 1.0 ) * uOut.zw, t3 = ( c + 2.0 ) * uOut.zw;
  vec4 acc = vec4( textureLod( tHist, vec2( tm.x, t0.y ), 0.0 ).rgb, 1.0 ) * ( wm.x * w0.y )
    + vec4( textureLod( tHist, vec2( t0.x, tm.y ), 0.0 ).rgb, 1.0 ) * ( w0.x * wm.y )
    + vec4( textureLod( tHist, tm, 0.0 ).rgb, 1.0 ) * ( wm.x * wm.y )
    + vec4( textureLod( tHist, vec2( t3.x, tm.y ), 0.0 ).rgb, 1.0 ) * ( w3.x * wm.y )
    + vec4( textureLod( tHist, vec2( tm.x, t3.y ), 0.0 ).rgb, 1.0 ) * ( wm.x * w3.y );
  return rgb( acc.rgb / acc.a );
}

// Edge-directed smoothing for pixels that have no usable history.
vec3 spatial( vec2 uv, vec3 c, vec3 n, vec3 s, vec3 e, vec3 w ) {
  float hi = max( c.x, max( max( n.x, s.x ), max( e.x, w.x ) ) ), lo = min( c.x, min( min( n.x, s.x ), min( e.x, w.x ) ) );
  float range = hi - lo;
  if ( range < max( 0.04, hi * 0.12 ) ) return c;
  float gy = abs( n.x + s.x - 2.0 * c.x ), gx = abs( e.x + w.x - 2.0 * c.x );
  vec2 dir = gy >= gx ? vec2( 0.0, abs( n.x - c.x ) > abs( s.x - c.x ) ? 1.0 : -1.0 ) : vec2( abs( e.x - c.x ) > abs( w.x - c.x ) ? 1.0 : -1.0, 0.0 );
  vec2 along = dir.yx * uIn.zw, across = dir * uIn.zw;
  vec2 mid = uv + across * 0.5;
  float edge = toY( textureLod( tColor, mid, 0.0 ).rgb ).x;
  float lim = range * 0.25;
  float a = 0.0, b = 0.0, da = 0.0, db = 0.0;
  for ( int i = 1; i <= SEARCH; i++ ) {
    float t = float( i ) * ( i > 2 ? 1.5 : 1.0 );
    if ( abs( da ) < lim ) { a = t; da = toY( textureLod( tColor, mid - along * t, 0.0 ).rgb ).x - edge; }
    if ( abs( db ) < lim ) { b = t; db = toY( textureLod( tColor, mid + along * t, 0.0 ).rgb ).x - edge; }
  }
  float k = 0.5 - min( a, b ) / ( a + b );
  if ( ( ( a < b ? da : db ) < 0.0 ) == ( c.x < edge ) ) k = 0.0;
  float avg = 0.25 * ( n.x + s.x + e.x + w.x );
  float sub = clamp( abs( avg - c.x ) / range, 0.0, 1.0 );
  k = max( k, sub * sub * 0.3 );
  return toY( rgb( textureLod( tColor, uv + across * k, 0.0 ).rgb ) );
}

void main() {
  vec2 uv = gl_FragCoord.xy * uOut.zw;
  vec2 jit = uJit.xy * 0.5 * uIn.xy;          // jitter in input pixels
  vec2 q = uv * uIn.xy - jit;              // this output pixel in the jittered input
  ivec2 ip = clamp( ivec2( floor( q ) ), ivec2( 0 ), ivec2( uIn.xy ) - 1 );
  vec2 iuv = ( vec2( ip ) + 0.5 ) * uIn.zw;

  vec3 c = colorAt( ip );
  vec3 n = colorAt( ip + ivec2( 0, 1 ) ), s = colorAt( ip - ivec2( 0, 1 ) );
  vec3 e = colorAt( ip + ivec2( 1, 0 ) ), w = colorAt( ip - ivec2( 1, 0 ) );
  vec3 m1 = c + n + s + e + w, m2 = c * c + n * n + s * s + e * e + w * w;
  vec3 lo = min( c, min( min( n, s ), min( e, w ) ) ), hi = max( c, max( max( n, s ), max( e, w ) ) );
  vec3 lo5 = lo, hi5 = hi;

  float d0 = depthAt( ip );
  float nd = d0; ivec2 np = ip;
  float fd = d0;

  vec2 off = q - ( vec2( ip ) + 0.5 );
  // Gaussian reconstruction around the output pixel, like a lens spreading light over the sensor.
  float ratio = uOut.x * uIn.z;
  #ifdef UPSCALE
  float kf = -3.2 * ratio * ratio;
  #else
  // Resampling already softens a moving image, so the kernel narrows with camera motion.
  float kf = -mix( SOFT, SOFT * 1.8, uT.w );
  #endif
  vec4 rec = vec4( c, 1.0 ) * exp2( kf * dot( off, off ) );
  #define REC( col, o ) { vec2 dd = vec2( o ) - off; rec += vec4( col, 1.0 ) * exp2( kf * dot( dd, dd ) ); }
  REC( n, vec2( 0, 1 ) ) REC( s, vec2( 0, -1 ) ) REC( e, vec2( 1, 0 ) ) REC( w, vec2( -1, 0 ) )

  for ( int i = 0; i < 4; i++ ) {
    ivec2 o = ivec2( ( i & 1 ) * 2 - 1, ( i >> 1 ) * 2 - 1 );
    vec3 t = colorAt( ip + o );
    m1 += t; m2 += t * t; lo = min( lo, t ); hi = max( hi, t );
    REC( t, o )
    float dq = depthAt( ip + o );
    if ( dq < nd ) { nd = dq; np = ip + o; }
    fd = max( fd, dq );
  }
  #if TAPS > 1
  for ( int i = 0; i < 4; i++ ) {
    ivec2 o = i < 2 ? ivec2( i * 2 - 1, 0 ) : ivec2( 0, i * 2 - 5 );
    float dq = depthAt( ip + o );
    if ( dq < nd ) { nd = dq; np = ip + o; }
    fd = max( fd, dq );
  }
  #endif
  m1 /= 9.0; m2 /= 9.0;
  vec3 sd = sqrt( max( m2 - m1 * m1, 0.0 ) );

  float skyAt = uDepth.w * 0.999;
  bool sky = nd >= skyAt, skyC = d0 >= skyAt;
  vec2 nuv = ( vec2( np ) + 0.5 ) * uIn.zw;
  vec4 P = vec4( viewPos( nuv, nd ), 1.0 );
  vec4 pc = sky ? uReprojSky * P : uReproj * P;
  bool mover = false, nearMover = false;
  if ( uMovers > 0 && all( greaterThan( uv, uBounds.xy ) ) && all( lessThan( uv, uBounds.zw ) ) ) {
    nearMover = true;
    if ( !sky ) for ( int i = 0; i < ${MAX_MOVERS}; i++ ) {
      if ( i >= uMovers ) break;
      vec4 r = uRect[i];
      if ( any( lessThan( nuv, r.xy ) ) || any( greaterThan( nuv, r.zw ) ) ) continue;
      vec3 b = abs( ( uToBox[i] * P ).xyz );
      if ( max( b.x, max( b.y, b.z ) ) < 1.0 ) { pc = uToPrev[i] * P; mover = true; break; }
    }
  }
  vec3 C = viewPos( iuv, d0 );
  // Edge pixels borrow a mover's velocity; only the body itself is remembered as one.
  bool body = mover && d0 < nd * 1.15;
  bool water = !mover && !skyC && abs( dot( C, uWater.xyz ) + uWater.w ) < 0.04 + d0 * 0.0015;

  vec2 prev = pc.xy / max( pc.w, 1e-4 ) * 0.5 + 0.5;
  vec2 vel = ( nuv + uJit.xy * 0.5 ) - prev;
  vec2 huv = uv - vel;
  float speed = length( vel * uOut.xy );

  vec3 cur = rec.rgb / max( rec.a, 1e-5 );
  #ifdef UPSCALE
  float conf = clamp( rec.a, 0.0, 1.0 );
  #else
  if ( water ) cur = c;
  #endif

  if ( uT.y > 0.5 && uT.y < 1.5 ) {
    gl_FragColor = vec4( clamp( abs( vel * uOut.xy ) / 16.0, 0.0, 1.0 ), mover ? 1.0 : water ? 0.5 : 0.0, packMeta( d0, skyC, 1.0, body ) );
    return;
  }

  bool valid = uT.x > 0.5 && pc.w > 0.0 && all( greaterThanEqual( huv, vec2( 0.0 ) ) ) && all( lessThanEqual( huv, vec2( 1.0 ) ) );
  float still = 1.0 - smoothstep( 0.1, 1.5, speed );
  float age = 0.0;
  vec3 h = cur;
  float lost = 0.0;

  if ( valid ) {
    ivec2 hp = clamp( ivec2( huv * uOut.xy ), ivec2( 0 ), ivec2( uOut.xy ) - 1 );
    vec4 h0 = texelFetch( tHist, hp, 0 );
    vec3 meta = unpackMeta( h0.a );
    age = meta.y;
    if ( speed > 0.05 || nearMover || mover ) {
      // Expected depth of this pixel's own surface last frame.
      float expect = skyC ? 1e6 : d0 * pc.w / max( nd, 1e-3 );
      float far = meta.x, near = meta.x, was = meta.z;
      ivec2 base = ivec2( floor( huv * uOut.xy - 0.5 ) );
      for ( int i = 0; i < 4; i++ ) {
        vec3 t = metaAt( base + ivec2( i & 1, i >> 1 ) );
        far = max( far, t.x ); near = min( near, t.x ); was = max( was, t.z );
      }
      #if TAPS > 1
      for ( int i = 0; i < 4; i++ ) {
        vec3 t = metaAt( hp + ( i < 2 ? ivec2( i * 4 - 2, 0 ) : ivec2( 0, i * 4 - 10 ) ) );
        far = max( far, t.x ); near = min( near, t.x );
      }
      #endif
      // Hidden last frame: everything stored nearby was in front of this surface.
      float tol = skyC ? 0.0 : 0.1 + 0.004 * min( speed, 20.0 );
      if ( far < expect * ( 1.0 - tol ) ) lost = 1.0;
      // Something nearer arrived where only background was.
      if ( body && near > expect * 1.25 ) lost = 1.0;
      if ( !mover && meta.z > 0.5 ) lost = 1.0;
      if ( body && was < 0.5 ) lost = 1.0;
      if ( !mover && was > 0.5 ) age = min( age, 2.0 );
    }
    if ( lost > 0.5 ) valid = false;
    else h = toY( speed < 0.02 ? rgb( h0.rgb ) : hist( huv ) );
  }

  if ( uT.y > 1.5 ) {
    gl_FragColor = vec4( lost, valid ? 0.0 : 0.5, sky ? 0.4 : 0.0, packMeta( d0, skyC, 1.0, body ) );
    return;
  }

  if ( !valid ) {
    vec3 o = cur;
    if ( !water ) {
      #ifdef UPSCALE
      o = mix( cur, spatial( q * uIn.zw, c, n, s, e, w ), 0.7 );
      #else
      o = spatial( iuv, c, n, s, e, w );
      #endif
    }
    gl_FragColor = vec4( fromY( o ), packMeta( d0, skyC, 1.0, body ) );
    return;
  }

  // How far static reprojection can be trusted in motion.
  float calm = ( 1.0 - smoothstep( 1.0, 12.0, speed ) );
  float trust = still;
  if ( !mover && !nearMover && !sky ) trust = max( still, 0.45 * calm );
  if ( sky && !nearMover ) trust = max( still, 0.15 * calm );

  float gam = mix( 0.85, 1.75, trust );
  if ( mover ) gam = 0.8;
  if ( water ) gam = 1.5;
  vec3 margin = vec3( 0.01, 0.005, 0.005 ) * trust * ( water ? 0.0 : 1.0 );
  vec3 bmin = max( m1 - gam * sd, lo ) - margin, bmax = min( m1 + gam * sd, hi ) + margin;
  if ( sky && still < 0.5 ) { bmin = max( bmin, mix( lo, lo5, 0.5 ) ); bmax = min( bmax, mix( hi, hi5, 0.5 ) ); }
  vec3 cen = 0.5 * ( bmin + bmax ), ext = 0.5 * ( bmax - bmin ) + 0.002;
  vec3 dv = h - cen, u = abs( dv / ext );
  float ma = max( u.x, max( u.y, u.z ) );
  vec3 hc = ma > 1.0 ? cen + dv / ma : h;

  float maxAge = mix( MAX_MOVE, 15.0, trust );
  if ( mover ) maxAge = 5.0;
  if ( sky ) maxAge = mix( 4.0, 15.0, still );
  age = min( age, maxAge );

  // History well outside the box means the reprojection missed.
  float miss = abs( h.x - hc.x );
  float reject = smoothstep( 0.015, 0.12, miss ) * ( 1.0 - 0.8 * trust );
  if ( sky || nearMover ) reject = max( reject, smoothstep( 0.01, 0.08, miss ) * ( 1.0 - still ) );
  age *= 1.0 - 0.85 * reject;

  float alpha = 1.0 / ( age + 1.0 );
  #ifdef UPSCALE
  alpha = clamp( alpha * mix( 0.35, 1.6, conf ), 0.02, 1.0 );
  #endif
  // Water: favour samples that land on this pixel and restore the fine contrast that blending costs.
  #ifndef UPSCALE
  if ( water ) { cur.x += ( cur.x - m1.x ) * 0.4; alpha = clamp( 0.4 * exp2( -6.0 * dot( off, off ) ), 0.03, 1.0 ); }
  #endif
  vec3 o = mix( hc, cur, alpha );
  gl_FragColor = vec4( fromY( o ), packMeta( d0, skyC, age + 1.0, body ) );
}`;

export const OUTPUT = COMMON + /* glsl */ `
uniform sampler2D tHist;
uniform vec4 uOut;
uniform float uSharp;
uniform float uDither;
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
vec3 F( ivec2 p ) { return texelFetch( tHist, clamp( p, ivec2( 0 ), ivec2( uOut.xy ) - 1 ), 0 ).rgb; }
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy );
  vec3 c = F( p );
  if ( uSharp > 0.0 ) {
    vec3 n = F( p + ivec2( 0, 1 ) ), s = F( p - ivec2( 0, 1 ) ), e = F( p + ivec2( 1, 0 ) ), w = F( p - ivec2( 1, 0 ) );
    vec3 lo = min( c, min( min( n, s ), min( e, w ) ) ), hi = max( c, max( max( n, s ), max( e, w ) ) );
    // Contrast-adaptive and held inside the local range, so edges gain no halos.
    vec3 amp = sqrt( clamp( min( lo, 1.0 - hi ) / max( hi, 1e-3 ), 0.0, 1.0 ) );
    vec3 k = -amp * 0.2 * uSharp;
    c = clamp( ( c + ( n + s + e + w ) * k ) / ( 1.0 + 4.0 * k ), lo, hi );
  }
  float r = ign( gl_FragCoord.xy );
  float tri = r * 2.0 - 1.0;
  tri = sign( tri ) * ( 1.0 - sqrt( max( 1.0 - abs( tri ), 0.0 ) ) );
  gl_FragColor = vec4( clamp( c + tri * uDither / 255.0, 0.0, 1.0 ), 1.0 );
}`;
