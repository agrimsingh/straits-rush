import { CLOTH0, FACE_H, FACE_W, FACE_Y, HAIR_L } from './atlas';
import { HIP_Y } from './rig';
import { POSE_GLSL } from './pose.glsl';

const VERT_PARS = /* glsl */ `
uniform highp sampler2D uLook;
uniform vec4 uZoneA[16];
uniform vec4 uZoneB[16];
attribute vec4 aSkin; attribute vec4 aInfo; attribute vec4 aMorph;
attribute vec4 iPos; attribute vec4 iA; attribute vec4 iS0; attribute vec4 iS1; attribute vec4 iM; attribute vec4 iO; attribute vec4 iC; attribute vec4 iX; attribute vec4 iF;
${POSE_GLSL}
int gLook;
vec4 LK(int i) { return texelFetch(uLook, ivec2(i, gLook), 0); }
vec3 gP, gN, gBind; vec2 gUV;
float gHidden; vec3 gDown = vec3(0, -1, 0);
vec4 qmix4(vec4 a, vec4 b, float t) { if (dot(a, b) < 0.0) b = -b; return normalize(mix(a, b, t)); }

// Close the fingers around a handle.
vec3 curlHand(vec3 p, vec3 wr, float inward, float R) {
  float d = wr.y - p.y - 0.085;
  if (d <= 0.0 || p.z < wr.z - 0.04) return p;
  float a = d / R, x = (p.x - wr.x) * inward - 0.004;
  float r = R - x;
  return vec3(wr.x + inward * (R + 0.004 - r * cos(a)), wr.y - 0.085 - r * sin(a), p.z);
}
void crowdSkin() {
  gLook = int(iA.y + 0.5);
  pF0 = vec3(iX.zw, iF.x); pF1 = iF.yzw;
  pS0 = iS0; pS1 = iS1; pM = iM; pO = iO; pC = iC;
  int part = int(aInfo.w + 0.5);
  gHidden = 0.0;
  if (part > 0 && ((int(iA.z + 0.5) >> part) & 1) == 0) { gHidden = 1.0; gP = vec3(0, -500, 0); gN = vec3(0, 1, 0); gBind = position; gUV = vec2(0); return; }
  int reg = int(aSkin.w + 0.5);
  vec3 p = position, n = normal;
  gUV = aInfo.xy;
  int ba = int(aSkin.x + 0.5), bb = int(aSkin.y + 0.5); float w = aSkin.z;
  if (reg == 8) {
    vec4 bd = LK(0), s0 = LK(6), s1 = LK(7);
    float hem = mix(0.95, 0.1, s0.w), u = aInfo.x;
    float y = mix(1.03, hem, u);
    float inner = aInfo.y > 0.5 ? 1.0 : 0.0;
    float drop = max(0.0, 0.9 - y);
    float grow = 1.0 + max(bd.x, -0.3) * 0.13 + bd.y * 0.06;
    float topT = smoothstep(1.05, 0.9, y);
    vec2 rad = mix(vec2(0.16, 0.118) + vec2(0.012, 0.03) * bd.z, vec2(0.186, 0.138), topT) * grow;
    float fl = s1.w * 0.45 * drop / 0.8 + 0.006 * bd.w;
    rad += vec2(fl * 0.6, fl * 0.8 + 0.03 * drop);
    rad *= 1.0 - inner * 0.1;
    p = vec3(position.x * rad.x, y, position.z * rad.y + 0.008);
    n = normalize(vec3(position.x, 0.25, position.z));
    BX xP = rawB(0), xL = rawB(11), xR = rawB(15);
    vec4 qP = xP.q, qL = xL.q, qR = xR.q;
    vec3 pp = piv(xP, p);
    float kL = clamp(0.5 - position.x * 1.6, 0.0, 1.0);
    vec3 wn = qrot(qP, n);
    float sitA = smoothstep(0.3, 0.5, min(abs(qL.x), abs(qR.x)));
    float follow = 0.9 * smoothstep(0.98, 0.78, y);
    vec3 sp_ = pp;
    if (sitA < 1.0) {
      // Upright: the cloth hangs from the hips and is pushed out only where a leg reaches it.
      vec3 hL = piv(xL, BIND[11]), hR = piv(xR, BIND[15]);
      vec3 kL_ = piv(xL, BIND[12]), kR_ = piv(xR, BIND[16]);
      vec3 aL = piv(rawB(12), BIND[13]), aR = piv(rawB(16), BIND[17]);
      vec3 fwd = normalize(qrot(qP, vec3(0, 0, -1)) * vec3(1, 0, 1));
      float hy = pp.y;
      vec3 cL = hy > kL_.y ? mix(kL_, hL, clamp((hy - kL_.y) / max(hL.y - kL_.y, 0.05), 0.0, 1.0)) : mix(aL, kL_, clamp((hy - aL.y) / max(kL_.y - aL.y, 0.05), 0.0, 1.0));
      vec3 cR = hy > kR_.y ? mix(kR_, hR, clamp((hy - kR_.y) / max(hR.y - kR_.y, 0.05), 0.0, 1.0)) : mix(aR, kR_, clamp((hy - aR.y) / max(kR_.y - aR.y, 0.05), 0.0, 1.0));
      float dL = dot(cL - hL, fwd), dR = dot(cR - hR, fwd);
      // Below the knee the hem keeps some of the knee's reach.
      float low_ = smoothstep(0.0, 0.2, kL_.y - hy);
      dL = mix(dL, max(dL, dot(kL_ - hL, fwd) * 0.8), low_); dR = mix(dR, max(dR, dot(kR_ - hR, fwd) * 0.8), low_);
      float fz = -position.z; // + front
      float wL = smoothstep(-1.0, 0.3, -position.x), wR = smoothstep(-1.0, 0.3, position.x);
      float push = fz > 0.0 ? max(max(dL, 0.0) * wL, max(dR, 0.0) * wR) : min(min(dL, 0.0) * wL, min(dR, 0.0) * wR);
      push *= smoothstep(-0.1, 0.45, abs(fz)) * 1.2;
      sp_ = pp + fwd * push * smoothstep(0.97, 0.88, y);
      // Keep the cloth outside both legs in every direction, including sideways steps.
      float clr = mix(0.1, 0.08, smoothstep(0.1, 0.5, drop)) * grow * (1.0 - inner * 0.1);
      vec2 ctr2 = 0.5 * (hL.xz + hR.xz), out2 = normalize(sp_.xz - ctr2 + 1e-4);
      float need = 0.0;
      for (int q = 0; q < 2; q++) {
        // Distance along the outward ray that clears this leg.
        vec2 o = sp_.xz - (q == 0 ? cL.xz : cR.xz);
        float al = dot(o, out2), perp2 = max(dot(o, o) - al * al, 0.0);
        if (perp2 < clr * clr) need = max(need, sqrt(clr * clr - perp2) - al);
      }
      sp_.xz += out2 * min(need, 0.1) * smoothstep(0.97, 0.88, y);
      sp_.y += abs(push) * 0.12;
    }
    if (sitA > 0.0) {
      vec3 lL = piv(xL, p), lR = piv(xR, p);
      float below = smoothstep(${(HIP_Y - 0.36).toFixed(3)}, ${(HIP_Y - 0.48).toFixed(3)}, y);
      if (below > 0.0) { lL = mix(lL, piv(rawB(12), p), below * 0.8); lR = mix(lR, piv(rawB(16), p), below * 0.8); }
      sp_ = mix(sp_, mix(pp, mix(lR, lL, kL), follow), sitA);
    }
    gP = bodyWarp(sp_, sp_.z, y);
    gN = normalize(mix(wn, qrot(qmix4(qR, qL, kL), n), follow * sitA));
    gBind = p; gUV = vec2(u, position.x);
  } else {
    gBind = p;
    if (reg == 6) {
      vec4 st = LK(11); int sty = int(st.y + 0.5);
      float len = LK(5).w, vol = LK(9).w;
      float sd = st.z > 0.5 ? 1.0 : -1.0, vv = (vol < 0.0 ? 0.0 : 0.7 + 0.6 * fract(vol * 3.1));
      vec3 c = vec3(0.0, 1.6, 0.01);
      float cu = aMorph.x, fc = max(aMorph.y, 0.0);
      float ang = abs(aMorph.w) * 3.14159;
      float su = p.x * sd; // su > 0: the heavy side
      float topW = 1.0 - smoothstep(0.35, 1.0, cu), edge = smoothstep(0.45, 1.0, cu);
      float fw = smoothstep(0.0, 0.75, fc);
      vec3 rad = normalize(p - c);
      float cut = fract(st.z * 11.3), jag = sin(aMorph.w * 23.0 + st.z * 17.0);
      float bump = (0.003 * sin(aMorph.w * 29.0 + st.z * 30.0) + 0.0015 * jag) * smoothstep(0.1, 0.5, cu);
      float grow = 0.0, up = 0.0, drop = 0.0, shift = 0.0, push = 0.0;
      float sides = smoothstep(0.5, 1.3, ang) * smoothstep(0.35, 0.8, cu);
      if (sty == 1) {
        if (cut < 0.4) { grow = -0.001; up = -0.002; drop = -0.005 * fw - 0.006 * sides; } // buzz
        else if (cut < 0.75) { grow = 0.003 * topW - 0.002 * sides; up = 0.011 * smoothstep(0.0, 0.25, cu) * topW * fc; drop = -0.01 * fw; push = 0.004 * fw; } // quiff
        else { grow = 0.003 * topW; up = 0.005 * topW; drop = 0.014 * fw; push = 0.006 * fw; } // textured fringe
      }
      else if (sty == 2) { float h_ = smoothstep(-0.06, 0.06, su);
        if (cut < 0.6) { grow = 0.007 * topW * h_ + 0.002 * h_ - 0.002 * sides * (1.0 - h_); up = 0.01 * topW * (0.3 + h_) * (0.5 + fc);
          drop = fw * (0.018 * h_ - 0.006); shift = 0.014 * (edge * fw + topW); push = 0.007 * fw; }
        else { grow = 0.004 * topW; up = 0.008 * topW * (0.6 + 0.6 * (1.0 - fc)); drop = -0.008 * fw - 0.004 * sides; push = 0.0; } // swept back
      }
      else if (sty == 3) {
        if (cut < 0.5) { grow = 0.002 + 0.004 * topW; up = 0.004 * topW; drop = fw * (0.01 + 0.012 * smoothstep(-0.04, 0.04, su)) + 0.008 * sides; push = 0.007 * fw; shift = 0.012 * edge * fw; }
        else { float h_ = smoothstep(0.1, 0.6, ang); grow = 0.003 + 0.004 * h_ * topW; up = 0.006 * topW * h_; drop = fw * (0.004 + 0.018 * h_); shift = clamp(su * 40.0, -1.0, 1.0) * 0.005 * edge * fw; push = 0.008 * fw; } // centre part
      }
      else if (sty == 4) { grow = 0.004 + (st.z > 0.985 ? 0.012 : 0.0); up = 0.003 * topW; drop = fw * (cut < 0.4 ? 0.024 : 0.022 - 0.018 * smoothstep(0.02, -0.04, su)); shift = cut < 0.4 ? 0.0 : 0.01 * edge * fw; push = 0.012 * fw; }
      else if (sty <= 6) { grow = 0.0; drop = -0.002 * fw; }
      else { float h_ = smoothstep(-0.05, 0.06, su); grow = 0.003; up = 0.003 * topW; drop = fw * (0.002 + 0.012 * h_ * smoothstep(0.2, 1.0, ang)); shift = 0.008 * edge * fw; push = 0.006 * fw; }
      if (sty <= 3) drop += 0.0015 * jag;
      grow += bump;
      if (vol < 0.0) { grow = -0.004; up = -0.012; drop *= 0.4; if (aMorph.z > 0.5) gHidden = 1.0; }
      if ((sty == 5 || sty == 6 || (len > 0.05 && aMorph.z > 1.5)) && aMorph.z > 0.5) gHidden = 1.0;
      bool tailOn = len > 0.05;
      p += rad * grow * (0.4 + 0.6 * (1.0 - cu * 0.5)) * vv;
      p.y += up * vv - drop * edge;
      p.x += sd * shift * vv;
      p.z -= push * edge;
      float back_ = tailOn ? smoothstep(0.8, 1.5, ang) : 0.0;
      if (back_ > 0.0) {
        // Long hair follows a dome and leaves the skull at its widest instead of tucking into the nape.
        float ph = cu * 1.5708, dome = 0.2 + 0.8 * pow(sin(ph), 0.8);
        vec2 o_ = vec2(sin(aMorph.w * 3.14159) * 0.086, -cos(aMorph.w * 3.14159) * 0.112);
        float hat_ = vol < 0.0 ? 1.0 - smoothstep(0.8, 1.0, cu) : 0.0;
        vec3 q_ = vec3(o_.x * dome * (1.0 - 0.12 * hat_), 1.59 + (0.12 - 0.018 * hat_) * cos(ph) + up * vv * 0.5, 0.012 + o_.y * dome * (1.0 - 0.12 * hat_));
        p = mix(p, q_, back_);
        n = normalize(mix(n, normalize(vec3(o_.x / 0.0081 * dome, 0.0, o_.y / 0.013 * dome) / 11.0 + vec3(0.0, 0.15 + cos(ph), 0.0)), back_));
      }
      if (aInfo.x > 0.01 && !tailOn) { p -= rad * 0.015; }
      if (aInfo.y > 0.5 && !tailOn) gHidden = 1.0;
      gBind = p;
      gUV = vec2(aMorph.w * 0.5, tailOn ? (1.72 - p.y) * 1.6 : cu * 0.6);
      if (tailOn && aInfo.x > 0.0) {
        bool lng = sty >= 7;
        float a0 = 1.3;
        float cover = smoothstep(1.05, 1.3, ang);
        float u = aInfo.x, jit = sin(aMorph.w * 31.0 + st.z * 20.0);
        // Level hem, measured from the crown side of the skull.
        float hemY = 1.62 - 0.36 * len - (lng ? 0.02 : 0.0) + (lng ? 0.018 : 0.008) * jit + (lng ? 0.03 : 0.008) * smoothstep(2.2, 1.2, ang);
        float y = mix(p.y, min(hemY, p.y - 0.02), u);
        float L_ = max(0.0, 1.6 - y);
        float frontA = lng ? mix(1.3, 1.9, smoothstep(0.03, 0.2, L_)) : mix(1.3, 1.35, smoothstep(0.0, 0.12, L_));
        float th_ = sign(aMorph.w) * mix(ang, mix(frontA, 3.14159, clamp((ang - a0) / (3.14159 - a0), 0.0, 1.0)), smoothstep(0.0, 0.25, u));
        float rx = 0.086, rz = 0.112, cz = 0.012;
        if (!lng) {
          rx += (st.z > 0.985 ? 0.014 : 0.004) * smoothstep(0.0, 0.4, u) - 0.012 * smoothstep(0.6, 1.0, u); rz -= 0.012 * smoothstep(0.5, 1.0, u);
        } else {
          // Gather behind the neck, then spread over the upper back.
          float nk = smoothstep(0.05, 0.16, L_), bk = smoothstep(0.1, 0.26, L_);
          rx = mix(mix(rx, 0.088, nk), 0.115, bk) * (1.0 - 0.15 * smoothstep(0.7, 1.0, u));
          rz = mix(rz, 0.1, nk); cz = mix(cz, 0.058, bk);
          rz += 0.012 * max(LK(0).x, 0.0) * bk;
        }
        float clump = 0.006 * sin(aMorph.w * 41.0 + st.z * 9.0) * u;
        if (sty == 8) clump += sin(L_ * 40.0 + th_ * 2.0) * 0.007 * smoothstep(0.05, 0.15, L_);
        rx += clump; rz += clump;
        if (aInfo.y > 0.5) { rx -= 0.01; rz -= 0.01; }
        else if (u > 0.99) { rx -= 0.006; rz -= 0.006; }
        vec3 q = vec3(sin(th_) * rx, y, cz - cos(th_) * rz);
        float ease = smoothstep(0.0, 0.15, u);
        p = mix(p, q, ease * cover);
        vec3 out_ = normalize(normalize(vec3(sin(th_) / rx, 0.0, -cos(th_) / rz)) + vec3(0.0, 0.15, 0.0));
        n = normalize(mix(n, aInfo.y > 0.5 ? -out_ : out_, ease * cover));
        w = smoothstep(0.08, 0.24, L_) * 0.9 * cover; bb = 2;
        gBind = p;
        // Values past 1 mark the ragged tips.
        gUV.y = u > 0.99 ? 2.6 : (1.72 - p.y) * 1.6;
        p -= rad * 0.02 * (1.0 - cover);
      }
    } else if (reg == 20) {
      float k = LK(10).w, u = position.y;
      vec2 o = position.xz;
      gUV = vec2(aInfo.y * 0.4, u * 1.5);
      if (k < 1.5) {
        float r = 0.016 + 0.024 * sin(min(u * 1.3, 1.0) * 2.6 + 0.2) * (1.0 - smoothstep(0.5, 1.0, u)) ;
        r *= u > 0.99 ? 0.2 : (u < 0.01 ? 0.6 : 0.6 + 0.4 * smoothstep(0.0, 0.2, u));
        vec3 ax_ = vec3(0.0, 1.64 - 0.24 * u * u - 0.02 * u, 0.1 + 0.075 * sqrt(u) - 0.01 * u);
        p = ax_ + vec3(o.x * r, o.y * r * (1.0 - u), o.y * r * smoothstep(0.0, 0.4, u));
        n = normalize(vec3(o.x, o.y * (1.0 - u), o.y));
      } else {
        float ph = mix(0.25, 3.1, u), r = sin(ph);
        n = vec3(o.x * r, o.y * r, cos(ph) * -0.8 + 0.3);
        p = vec3(0.0, 1.64, 0.115) + vec3(o.x * r * 0.045, o.y * r * 0.042, cos(ph) * -0.035);
        p += n * 0.003 * sin(u * 20.0 + aInfo.y * 6.0);
      }
      gBind = p;
    } else if (iC.w > -0.5 && (reg <= 3 || reg == 7 || reg == 9 || reg == 11)) {
      vec4 bd = LK(0);
      float d = bd.x * aMorph.x * (reg == 2 || reg == 3 ? 0.01 : 0.018) + bd.y * aMorph.y * 0.03 + bd.z * aMorph.z * 0.035;
      if (reg == 0) {
        d *= 0.25;
        vec4 st = LK(11);
        if (aInfo.y > 1.5 && ((int(iA.z + 0.5) & 8) != 0 || st.y == 4.0 || st.y >= 7.0)) p.x *= 0.75;
        float jaw = (fract(st.z * 7.7) - 0.5) * smoothstep(1.58, 1.5, p.y), fwd = smoothstep(-0.04, -0.075, p.z);
        p.x *= 1.0 + 0.06 * jaw + 0.03 * (fract(st.z * 3.3) - 0.5) - 0.05 * bd.y * smoothstep(1.58, 1.5, p.y);
        p.z -= fwd * ((st.x > 2.5 ? 0.003 : -0.002) + 0.005 * (fract(st.z * 5.1) - 0.5));
        p.y -= 0.003 * jaw;
      }
      if (reg >= 1 && reg <= 3) {
        vec4 cv = LK(1);
        float cov;
        if (reg == 1) { float tp_ = step(cv.z, aInfo.x); cov = mix(0.7 * aMorph.w, aMorph.w, tp_); }
        else cov = (1.0 - step((reg == 2 ? cv.x : cv.y) + 0.005, aInfo.x)) * (reg == 2 ? aMorph.w : 1.0);
        float th = reg == 1 ? 0.004 + 0.006 * bd.w : reg == 2 ? 0.002 + 0.0045 * bd.w * (0.7 + smoothstep(0.1, 0.3, aInfo.x) * 0.6) + 0.003 * smoothstep(cv.x - 0.12, cv.x, aInfo.x) * step(cv.x, 0.95) : 0.003 + (0.004 + 0.01 * bd.w) * (0.4 + 0.8 * smoothstep(0.2, 0.95, aInfo.x));
        if (reg == 3) th += (0.003 + bd.w * 0.007) * exp(-pow((aInfo.x - 0.53) / 0.14, 2.0)) + (0.004 + bd.w * 0.008) * smoothstep(0.72, 1.0, aInfo.x) * step(0.9, cv.y);
        if (reg == 1) { th *= 1.0 + 0.2 * smoothstep(1.25, 1.05, aInfo.x) * step(cv.z, 0.95); th *= 1.0 - 0.6 * smoothstep(0.12, 0.17, abs(p.x)) * smoothstep(1.2, 1.32, aInfo.x); }
        d += cov * th;
        if (reg == 1 && cv.z < 0.95) d += (1.0 - smoothstep(0.87, 1.06, aInfo.x)) * smoothstep(0.86, 0.864, aInfo.x) * 0.006;
        if (reg == 3) { float skl_ = LK(6).w; if (skl_ > 0.0) d = mix(d, min(d, 0.0) - 0.022, smoothstep(0.0, 0.06, p.y - mix(0.95, 0.1, skl_))); }
        if (reg == 3) { float tuck = 1.0 - smoothstep(-0.03, 0.12, aInfo.x); d = mix(d, min(d, 0.0) - 0.012, tuck); d += cov * 0.003 * smoothstep(cv.y - 0.08, cv.y, aInfo.x); }
      }
      if (reg == 7 || reg == 11) d = max(d, 0.0) + (reg == 11 ? 0.004 * bd.w : 0.01 * aMorph.x);
      // Keep the deltoid under a draped scarf.
      if (reg == 2 && ((int(iA.z + 0.5)) & 8) != 0) d -= 0.012 * (1.0 - smoothstep(0.0, 0.12, aInfo.x));
      p += (reg == 1 ? vec3(n.x, n.y * smoothstep(0.82, 0.95, p.y), n.z) : n) * d;
      if (reg == 11 && part == 8) p.x += max(bd.x + bd.y * 0.6, 0.0) * 0.012 * smoothstep(1.3, 1.07, p.y);
      if (reg == 11 || reg == 7) { p.x += clamp(p.x * 6.0, -1.0, 1.0) * iO.w * 0.8 * smoothstep(1.25, 1.38, p.y) * smoothstep(1.49, 1.44, p.y); }
      if (reg == 1) p.x += clamp(p.x * 6.0, -1.0, 1.0) * iO.w * smoothstep(1.25, 1.38, p.y) * smoothstep(1.47, 1.42, p.y);
    } else if (reg == 18) p.z += LK(0).x * 0.012 - 0.008;
    else if (reg == 19) p.x += max(LK(0).x + LK(0).y * 0.6, 0.0) * 0.012;
    else if (reg == 12 && part == 11 && ((int(iA.z + 0.5)) & 1024) == 0) { p.x *= 0.9; p.z += 0.014; }
    else if (reg == 16) { float us = 0.82 + 0.36 * fract(LK(11).z * 13.7); p = vec3(p.x * us, 0.95 + (p.y - 0.95) * (0.8 + 0.4 * fract(us * 7.0)), p.z * us); }
    else if (reg == 13 && aInfo.x > 0.5 && LK(4).w < 1.2) { gHidden = 1.0; }
    if (iC.w < -0.5) {
      // Far ribbons spread sideways to the camera.
      BX F = poseBone(ba);
      vec3 ctr = skinV(F, ba, p);
      float c0 = cos(iPos.w), s0 = sin(iPos.w);
      mat2 toL = mat2(c0, s0, -s0, c0);
      vec3 cam = (cameraPosition - iPos.xyz) / iA.x; cam.xz = toL * cam.xz;
      vec3 toC = normalize(cam - ctr), ax_ = qrot(F.q, n);
      vec3 side_ = cross(ax_, toC); side_ = dot(side_, side_) < 1e-6 ? vec3(1, 0, 0) : normalize(side_);
      float hw = aInfo.y;
      if (reg == 1) hw *= 1.0 - 0.25 * abs(toC.x) * step(0.1, abs(hw));
      gBind = p + vec3(hw * 0.8, 0.0, -toC.z * abs(hw) * 1.2 + 0.0001);
      if (reg == 0) { gBind.z = -toC.z * 0.08 + 0.02; }
      gP = ctr + side_ * hw + toC * 0.02;
      gN = normalize(toC * 0.55 + side_ * sign(hw) * 0.8 + vec3(0.0, 0.3, 0.0));
      gDown = ax_;
    } else {
    BX A = poseBone(ba);
    if (reg == 4 && pO.x < -0.5 && position.x > 0.0) p = curlHand(p, BIND[10], -1.0, 0.024);
    else if (reg == 4 && position.x < 0.0 && ((int(iA.z + 0.5) & 128) != 0)) p = curlHand(p, BIND[7], 1.0, 0.024);
    else if (reg == 4) p = curlHand(p, BIND[bb], -sign(position.x), 0.04 / clamp(pTuck * 4.0, 0.3, 1.0));
    if (reg == 4 && pTuck > 0.3) {
      // Hands in pockets: fold the fingers away inside the hip.
      vec3 c_ = BIND[bb];
      float t_ = smoothstep(0.3, 0.9, pTuck);
      p -= c_;
      p.y = mix(p.y, min(p.y, 0.0) + max(-p.y, 0.0) * -0.18, t_);
      p.xz *= 1.0 - 0.5 * t_ * smoothstep(0.002, 0.012, -p.y);
      p += c_;
    }
    if (w > 0.001 && bb != ba) { BX Bx = poseBone(bb); gP = mix(skinV(A, ba, p), skinV(Bx, bb, p), w); gN = normalize(mix(qrot(A.q, n), qrot(Bx.q, n), w)); }
    else { gP = skinV(A, ba, p); gN = qrot(A.q, n); }
    gDown = qrot(A.q, vec3(0, -1, 0));
    }

  }
  gP *= iA.x;
  float cs = cos(iPos.w), sn = sin(iPos.w);
  mat2 R2 = mat2(cs, -sn, sn, cs);
  gP.xz = R2 * gP.xz; gN.xz = R2 * gN.xz; gDown.xz = R2 * gDown.xz;
  gP += iPos.xyz;
  if (gHidden > 0.5) gP = iPos.xyz + vec3(0, -500, 0);
}
`;

// rotation.y = h: x' = x cos + z sin; z' = -x sin + z cos. mat2 is column-major: (c,-s),(s,c) gives that.
export const vertPars = (vary: boolean) => VERT_PARS + (vary ? /* glsl */ `
varying vec4 vP0; varying vec4 vP1; varying vec3 vCol; varying vec4 vP2; flat varying vec4 vP3; flat varying vec4 vZ0; flat varying vec4 vZ1;
` : '');

export const VERT_VARY = /* glsl */ `
crowdSkin();
objectNormal = gN;
{
  int reg = int(aSkin.w + 0.5);
    vec4 tp = LK(2), bt = LK(3), skn_ = LK(4), hr = LK(5), ac = LK(6), sc = LK(8);
  float trim_ = sc.w;
  vP0 = vec4(gBind, gUV.x); vP1 = vec4(gUV.y, aInfo.z, aSkin.w, iA.w); vP2 = vec4(gDown, iC.y);
  vP3 = vec4(iA.y, iA.z, iC.w, 0.0);
  vec3 c = tp.rgb;
  if (reg == 4) c = skn_.rgb;
  else if (reg == 5) c = LK(9).rgb;
  else if (reg == 6 || reg == 20) c = hr.rgb;
  else if (reg == 7 || reg == 12) c = sc.rgb;
  else if (reg == 8) c = mix(tp.rgb, bt.rgb, step(trim_, aInfo.x));
  else if (reg == 10 || reg == 11 || reg == 18 || reg == 19) c = LK(7).rgb;
  else if (reg == 16) c = LK(10).rgb;
  else if (reg == 15) c = vec3(0.72, 0.68, 0.6);
  else if (reg == 13 || reg == 14 || reg == 17) c = vec3(0.02);
  vCol = c;
  int z = int(iC.x + 0.5);
  vZ0 = uZoneA[z]; vZ1 = vec4(uZoneB[z].x, iX.x, 0.0, iX.y);
}
`;

export const FRAG_PARS = /* glsl */ `
uniform highp sampler2DArray uDetail; uniform highp sampler2D uLook;
varying vec4 vP0; varying vec4 vP1; varying vec3 vCol; varying vec4 vP2; flat varying vec4 vP3; flat varying vec4 vZ0; flat varying vec4 vZ1;
float cRough = 0.8, cAO = 1.0, cSkin = 0.0, cPor = 0.6, cWet = 1.0, cHair = 0.0, cCloth = 0.0, cSheen = 0.5; vec2 cBump = vec2(0.0); vec2 cBumpUv; float cSun = 1.0, cFold = 0.0, cOcc = 1.0; vec3 cLdir = vec3(0, 1, 0), cLcol = vec3(0); float cGlow = 0.0, cFw = 0.0; vec3 cGlowC = vec3(0.1, 0.12, 0.16);
vec3 vBind, vTop, vBot, vSkin, vHair, vDown; vec4 vInfo, vAux, vLookA, vLookB, vAcc, vSt;
vec4 FL(int i) { return texelFetch(uLook, ivec2(i, int(vP3.x + 0.5)), 0); }
bool has(float bits, float b) { return mod(floor(bits / b + 0.01), 2.0) > 0.5; }
#define FW_ ${FACE_W.toFixed(4)}
#define FY_ ${FACE_Y.toFixed(4)}
#define FH_ ${FACE_H.toFixed(4)}
float crowdOcc(float y, float mid) {
  // Neighbours hem in the lower body and the sides; the head shades the neck.
  return mix(0.5, 1.0, smoothstep(0.5, 1.4, y)) * (1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.07, abs(y - 1.47)))) * mix(0.75, 1.0, mid);
}
vec3 pattern(vec3 c, vec2 uv, float pat) {
  if (pat < 0.5) return c;
  // Patterns melt into their average colour well before they alias.
  float fade = 1.0 - smoothstep(0.15, 0.5, cFw);
  vec3 alt = c * 0.55 + 0.03;
  if (dot(c, vec3(0.33)) < 0.1) alt = c + 0.1;
  if (pat < 1.5) return mix(c, alt, mix(0.12, 0.3 * smoothstep(0.0, 1.0, sin(uv.y * 90.0)), fade));
  if (pat < 2.5) return mix(c, mix(alt, vAcc.rgb, 0.3), 0.12);
  return mix(c, vAcc.rgb, 0.85 * (1.0 - smoothstep(0.03, 0.036 + cFw * 0.02, abs(uv.y - 1.28))));
}
`;

export const FRAG_MAIN = /* glsl */ `
{
  vBind = vP0.xyz; vInfo = vec4(vP0.w, vP1.xyz); vAux = vec4(vP1.w, vP2.w, 0.0, vP3.z); vDown = vP2.xyz;
  vec4 tp = FL(2), bt = FL(3), skn_ = FL(4), hr = FL(5), sc = FL(8);
  vTop = tp.rgb; vBot = bt.rgb; vSkin = skn_.rgb; vHair = hr.rgb; vAcc = FL(6);
  vLookA = FL(1); if (hr.w < 0.0) vLookA.w += 16.0; vLookB = vec4(tp.w, bt.w, skn_.w, sc.w); vSt = FL(11);
  if (((int(vP3.y + 0.5)) & 8) != 0) { vHair = sc.rgb; vLookA.w += 128.0; }
}
if (vAux.x < 0.999 || vZ1.y != 0.0) {
  float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  // Complementary dither across an LOD hand-over.
  if (vZ1.y > 0.0 ? dn >= vZ1.y : (vZ1.y < 0.0 && dn < -vZ1.y)) discard;
  if (dn > vAux.x) discard;
}
{
  int reg = int(vInfo.w + 0.5);
  vec3 bp = vBind;
  cFw = fwidth(bp.y * 40.0);
  bool nearF = vAux.w > 0.5;
  float fab = vSt.w;
  vec3 col = vCol; float ao = vInfo.z; float cloth = 1.0;
  cRough = vLookB.y; cPor = 0.7;
  float lay = vLookA.w;
  float ax = abs(bp.x);
  // Cylindrical lookup for cloth tiles; gradients from position avoid seam lines.
  vec2 ctr = (reg == 2 || reg == 4) ? vec2(sign(bp.x) * 0.178, 0.012) : reg == 3 ? vec2(sign(bp.x) * 0.085, 0.0) : vec2(0.0, 0.01);
  vec2 rel = bp.xz - ctr;
  float rr = (reg == 2 ? 0.04 : reg == 3 ? 0.065 : 0.13);
  vec2 cuv = vec2(0.5 + atan(rel.x * (reg == 3 ? sign(bp.x) : 1.0), -rel.y) / 6.2832, reg == 1 ? (bp.y - 0.8) / 0.7 : reg == 8 || reg == 7 ? vInfo.x : vInfo.x * 0.0 + (reg == 2 ? (1.385 - bp.y) / 0.535 : (0.9 - bp.y) / 0.82));
  vec3 gx3 = dFdx(bp), gy3 = dFdy(bp);
  vec2 gs = vec2(1.0 / (6.2832 * rr), 1.5);
  vec2 gdx = vec2(length(gx3.xz), gx3.y) * gs, gdy = vec2(length(gy3.xz), gy3.y) * gs;
  if (reg <= 4) {
    float isTop = 0.0, isBot = 0.0, edge = 1.0;
    if (reg == 1) {
      float front = smoothstep(0.03, -0.05, bp.z);
      float scoop = has(lay, 1.0) ? 0.022 : (vLookA.x < 0.5 ? 0.05 * fract(vLookB.z * 7.0) : 0.025);
      float neck = 1.465 - front * (0.025 + scoop * (1.0 - smoothstep(0.0, has(lay, 1.0) ? 0.05 : 0.09, ax))) + smoothstep(0.07, 0.12, ax) * 0.1 + (has(lay, 1.0) ? 0.012 : 0.0);
      float ew = max(cFw * 0.02, 0.002);
      float covd = 1.0 - smoothstep(neck - ew, neck + ew, bp.y);
      isTop = smoothstep(vLookA.z - ew, vLookA.z + ew, bp.y) * covd;
      isBot = covd - isTop;
      edge = min(abs(bp.y - neck), abs(bp.y - vLookA.z));
      if (bp.y < vLookA.z && vLookA.z < 0.95) ao *= mix(0.6, 1.0, smoothstep(0.0, 0.03, vLookA.z - bp.y));
      if (bp.y < neck) ao *= 1.0 - 0.12 * (1.0 - smoothstep(0.008, 0.014, neck - bp.y));
    } else if (reg == 2 || reg == 3) {
      float l = reg == 2 ? vLookA.x : vLookA.y;
      float c = l > 0.96 ? 2.0 : l;
      float ew = max(cFw * 0.03, 0.004);
      float covd = 1.0 - smoothstep(c - ew, c + ew, vInfo.x);
      if (reg == 2) isTop = covd; else { isTop = covd * smoothstep(vLookA.z - 0.006, vLookA.z, bp.y) * (1.0 - step(0.95, vLookA.z)); isBot = covd - isTop; }
      edge = abs(vInfo.x - c) * 0.6;
      ao *= mix(mix(0.6, 1.0, smoothstep(0.0, 0.07, vInfo.x - c)), 1.0, covd);
      if (vInfo.x < c) ao *= 1.0 - 0.1 * smoothstep(c - 0.03, c - 0.02, vInfo.x) * step(c, 1.0);
    }
    cloth = isTop + isBot;
    vec3 skin = vSkin;
    // Legs hidden inside a skirt take its colour, so nothing skin-toned can show through.
    if (reg == 3 && vAcc.w > 0.0) {
      float under = smoothstep(0.05, 0.09, bp.y - mix(0.95, 0.1, vAcc.w));
      skin = mix(skin, (vLookB.w > 0.99 ? vTop : vBot) * 0.8, under);
      if (under > 0.5 && isTop < 0.5) { isBot = 1.0; cloth = 1.0; }
    }
    // Under a headscarf any skin that peeks through reads as cloth.
    if (reg == 1 && has(lay, 128.0)) skin = vHair;
    if (reg == 0 && !nearF) { float sc = smoothstep(bp.z > 0.01 ? 1.55 : 1.63, bp.z > 0.01 ? 1.58 : 1.66, bp.y) * (has(lay, 16.0) ? 0.6 * step(0.03, bp.z) : 1.0);
      if (has(lay, 128.0)) sc = bp.z < -0.03 && bp.y < 1.64 ? 0.0 : 1.0;
      skin = mix(skin * (0.8 + 0.2 * smoothstep(0.0, 0.03, abs(bp.y - 1.59))), vHair, sc); cSkin = 1.0 - sc; }
    else if (reg == 0) {
      cSkin = 1.0;
      if (vInfo.y > 1.5) skin *= vec3(1.0, 0.9, 0.88);
      else {
        float fr = smoothstep(-0.02, -0.05, bp.z);
        if (fr > 0.0) {
          vec2 fuv = vec2(bp.x / FW_ + 0.5, (bp.y - FY_) / FH_);
          vec2 fs_ = 1.0 / vec2(FW_, FH_);
          float L0 = floor(vSt.x + 0.5) * 2.0;
          vec4 fa = textureGrad(uDetail, vec3(clamp(fuv, 0.0, 1.0), L0), gx3.xy * fs_ * 0.55, gy3.xy * fs_ * 0.55);
          vec4 fn = textureGrad(uDetail, vec3(clamp(fuv, 0.0, 1.0), L0 + 1.0), gx3.xy * fs_, gy3.xy * fs_);
          fr *= step(0.0, fuv.y) * step(fuv.y, 1.0);
          vec3 sc = skin * mix(vec3(1.0), vec3(1.12, 0.78, 0.78), fa.g * 1.4);
          float sl = dot(skin, vec3(0.3, 0.59, 0.11));
          sc = mix(sc, vec3(mix(0.25, sl, 0.6)), fa.a) * pow(max(fa.r * 2.0, 0.0), 1.15);
          sc = mix(sc, min(vHair, skin * 0.6) * 0.9 + skin * 0.04, fa.b);
          skin = mix(skin, sc, fr);
          ao *= mix(1.0, fn.b, fr);
          cBump = (fn.rg - 0.5) * 1.6 * fr; cBumpUv = fuv;
          cSkin -= fa.a * fr;
          cSheen = fn.a;
        }
        float ang = abs(atan(bp.x, -bp.z + 0.01));
        float line = 1.654 - 0.048 * smoothstep(0.5, 1.4, ang) - 0.105 * smoothstep(1.7, 2.6, ang);
        float scalp = smoothstep(line - 0.016, line + 0.004, bp.y) * 0.95;
        if (has(lay, 16.0)) scalp = smoothstep(line - 0.02, line, bp.y) * smoothstep(1.66, 1.63, bp.y) * smoothstep(0.9, 1.5, ang) * 0.9;
        if (has(lay, 128.0)) scalp = max(smoothstep(-0.045, -0.03, bp.z), smoothstep(1.635, 1.645, bp.y));
        skin = mix(skin, vHair, scalp);
        cSkin *= 1.0 - scalp;
      }
    } else {
      cSkin = 1.0 - cloth;
      if (reg == 4) skin *= vec3(1.0, 0.95, 0.93) * (0.95 + 0.05 * step(1.0, vInfo.x));
    }
    if (cloth > 0.0) {
      vec3 puv_c = vTop;
      if (isTop > 0.0) {
        puv_c = pattern(vTop, reg == 1 ? vec2(bp.x, bp.y) : vec2(bp.z, bp.y), vLookB.x);
        if (reg == 1) {
          float fr = step(bp.z, 0.0);
          if (has(lay, 128.0)) puv_c = mix(puv_c, vHair, smoothstep(1.39, 1.41, bp.y) * (1.0 - smoothstep(0.12, 0.15, ax)));
          if (nearF && has(lay, 1.0)) {
            puv_c *= 1.0 - fr * 0.14 * step(abs(ax - 0.013), 0.0015 + cFw * 0.008);
            puv_c *= 1.0 - fr * 0.3 * (1.0 - smoothstep(0.003, 0.005 + cFw * 0.01, length(vec2(ax, mod(bp.y, 0.08) - 0.04)))) * (1.0 - smoothstep(0.2, 0.6, cFw));
          }
          if (has(lay, 4.0)) { float o_ = fr * (1.0 - smoothstep(0.045, 0.05 + cFw * 0.01, ax - max(0.0, bp.y - 1.3) * 0.2)); puv_c = mix(vAcc.rgb, puv_c, o_); }
          if (has(lay, 2.0) && fr > 0.5 && nearF) {
            float lx = (bp.y - 1.2) * 0.22 + 0.01;
            float strap = (1.0 - smoothstep(0.005, 0.007 + cFw * 0.01, abs(ax - lx))) * step(1.19, bp.y) * step(ax, 0.09);
            puv_c = mix(puv_c, vec3(0.05, 0.07, 0.12), strap);
            if (ax < 0.026 && bp.y > 1.12 && bp.y < 1.2) puv_c = bp.y > 1.175 ? vec3(0.1, 0.2, 0.4) : vec3(0.6);
          }
        } else if (has(lay, 4.0) && !has(lay, 64.0)) puv_c = vAcc.rgb;
      }
      vec3 bot = vBot;
      if (reg == 3 && vAcc.w > 0.0 && vLookB.w > 0.99) bot = mix(bot, vTop * 0.8, smoothstep(0.05, 0.09, bp.y - mix(0.95, 0.1, vAcc.w)));
      if (reg == 1 && has(lay, 8.0) && isBot > 0.0 && bp.y > vLookA.z - 0.032) { bot = vec3(0.03, 0.025, 0.022); cRough = 0.5; }
      if (nearF) {
        cuv.x = (vSt.z > 0.5 ? -cuv.x : cuv.x) + (fract(vSt.z * 5.3) - 0.5) * 0.06;
        vec4 cl_ = textureGrad(uDetail, vec3(cuv, ${CLOTH0.toFixed(1)} + float(reg) - 1.0), gdx, gdy);
        float amp = (fab > 0.5 && fab < 1.5 ? 0.85 : fab > 1.5 && fab < 2.5 ? 0.7 : 1.15) * cloth;
        if (reg == 1) amp *= 0.55 + 0.3 * fract(vSt.z * 3.7);
        if (reg == 1 && isBot > 0.5) amp *= 0.6 * smoothstep(0.84, 0.95, bp.y);
        if (reg == 3) amp *= smoothstep(0.05, 0.2, vInfo.x);
        cBump = (cl_.rg - 0.5) * 2.0 * amp; cBumpUv = cuv;
        float cav = 1.0 + (cl_.b - 0.5) * 0.7 * amp;
        cFold = (cl_.b - 0.5) * min(amp * 1.4, 1.3);
        float seam = 1.0 - 0.1 * cl_.a * amp;
        ao *= mix(1.0, clamp(cav * 1.3 - 0.3, 0.6, 1.0), cloth);
        puv_c *= cav * seam; bot *= cav * seam;
      }
      if (fab > 0.5 && fab < 1.5) cRough -= 0.15; else if (fab > 1.5) cRough -= 0.25;
      cCloth = cloth;
      col = skin * (1.0 - cloth) + puv_c * isTop + bot * isBot;
      if (nearF) col *= 1.0 - 0.12 * cloth * (1.0 - smoothstep(0.004, 0.01, edge));
    } else col = skin;
    if (cloth < 0.5) { cRough = reg == 0 ? mix(0.72, 0.2, smoothstep(0.6, 1.0, cSheen)) : 0.68; cPor = 0.05; }
  } else if (reg == 5) {
    cloth = 0.0; cRough = 0.6; cPor = 0.3;
    float so = nearF ? 1.0 - smoothstep(0.25, 0.3, vInfo.x) : 0.15;
    vec3 sole = dot(vCol, vec3(0.33)) > 0.35 ? vCol * 0.75 : (fract(vLookB.z * 3.7) > 0.6 ? vec3(0.45, 0.44, 0.42) : vCol * 0.6);
    col = mix(col, sole, so);
  } else if (reg == 6 || reg == 20) {
    cloth = 0.0; cRough = 0.68; cPor = 0.15;
    if (nearF) {
      float hv = reg == 6 ? (1.72 - bp.y) * 1.6 : vInfo.y;
      vec2 huv = vec2(vInfo.x * 4.0 + vSt.z + (reg == 6 ? hv * 0.8 * (vSt.z - 0.5) : 0.0), hv);
      if (reg == 6 && vSt.y == 8.0) huv.x += 0.015 * sin(hv * 30.0) * smoothstep(0.2, 0.4, hv);
      vec4 hs = textureGrad(uDetail, vec3(huv, ${HAIR_L.toFixed(1)}), gdx * vec2(1.0, 1.5), gdy * vec2(1.0, 1.5));
      if (reg == 6 && vInfo.y > 1.3 && (vInfo.y - 1.3) * 0.8 > hs.a * 0.5 + hs.r * 0.6) discard;
      float deep = mix(hs.r, hs.g, 0.6);
      col = col * (0.7 + 0.6 * deep);
      cHair = 0.4 + 0.5 * deep; cSheen = hs.a;
      cBump = vec2((hs.b - 0.5) * 0.25, 0.0); cBumpUv = huv;
    } else cHair = 0.6;
  } else if (reg == 7 || reg == 8 || reg == 9 || reg == 12) {
    cCloth = 1.0;
    if (reg == 8) {
      float trim = vLookB.w;
      col = vInfo.x < trim ? pattern(vTop, vec2(bp.x + bp.z, bp.y), vLookB.x) : (trim < 0.35 ? pattern(vBot, vec2(bp.x + bp.z, bp.y), vLookB.x) : vBot);
      if (trim < 0.99) ao *= mix(0.6, 1.0, smoothstep(0.0, 0.08, abs(vInfo.x - trim) + step(vInfo.x, trim - 0.005)));
    }
    if (reg == 9 && has(lay, 4.0)) col = vAcc.rgb;
    if (reg == 7) {
      // Inner cap showing inside the frame, and the folded edge around it.
      col = mix(col, col * 0.8, smoothstep(0.3, 0.5, vInfo.y));
      col = mix(col, mix(col * 0.45, vec3(0.06, 0.055, 0.05), 0.4), smoothstep(0.8, 0.9, vInfo.y));
      col *= 1.0 - 0.5 * (1.0 - ao);
      col *= 1.0 - 0.12 * smoothstep(0.95, 0.97, vInfo.x);
    }
    if (nearF && reg != 9) {
      vec4 cl_ = textureGrad(uDetail, vec3(cuv, ${(CLOTH0 + (0)).toFixed(1)} + (reg == 12 ? 1.0 : 3.0)), gdx, gdy);
      float fk = reg == 7 ? 0.5 * smoothstep(0.3, 0.7, vInfo.x) : 1.0;
      cBump = (cl_.rg - 0.5) * 1.6 * fk * (1.0 - cl_.a); cBumpUv = cuv;
      cFold = (cl_.b - 0.5) * fk;
      col *= (1.0 + (cl_.b - 0.5) * 0.6 * fk) * (1.0 - 0.12 * cl_.a * step(7.5, float(reg)));
    }
  } else if (reg == 10 || reg == 11 || reg == 18 || reg == 19) {
    cRough = 0.62; cPor = 0.4;
    if (reg == 18 && abs(vInfo.x - 0.3) < 0.015) col *= 0.5;
    if (reg == 10) {
      vec3 trimC = dot(col, vec3(0.33)) > 0.2 ? vec3(0.08, 0.06, 0.05) : col * 1.8 + 0.03;
      if (vInfo.y > 0.5) col = trimC;
      else {
        float ew = 0.003 + fwidth(bp.y), hz = abs(bp.z);
        col = mix(col, trimC, 0.8 * (1.0 - smoothstep(0.06, 0.06 + ew * 3.0, vInfo.x)));
        col *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, ew, abs(bp.y + 0.4))) - 0.3 * (1.0 - smoothstep(0.0, ew, abs(hz - 0.135)));
        col *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, ew * 1.5, hz)) * step(abs(bp.x), 0.02);
        // A printed mark on the broad faces of some bags.
        if (fract(vSt.z * 9.1) > 0.4 && abs(bp.x) > 0.04) col = mix(col, trimC, 0.7 * (1.0 - smoothstep(0.03, 0.03 + ew, length(vec2(bp.z, bp.y + 0.27)))));
      }
    }
  } else if (reg == 13 || reg == 14 || reg == 17) {
    cloth = 0.0; cRough = reg == 17 ? 0.5 : 0.35; cPor = 0.0;
    if (reg == 14) { if (vInfo.x > 0.5) { cGlow = 1.0; cGlowC = vec3(0.35, 0.42, 0.55); col = vec3(0.2); } else col = vec3(0.12, 0.13, 0.15); }
  } else if (reg == 15) {
    cloth = 0.0; cRough = 0.6; cPor = 0.0; if (vInfo.x > 0.3 && vInfo.x < 0.65) col = vec3(0.35, 0.2, 0.1);
  } else if (reg == 16) {
    cloth = 0.3; cRough = 0.5; cPor = 0.15; cWet = 2.0;
    col *= 0.85 + 0.15 * smoothstep(0.0, 0.4, vInfo.y);
    float up_ = fract(vSt.z * 6.1);
    if (up_ < 0.2) col = mix(col, vec3(0.5), 0.8 * step(0.5, fract(atan(bp.x, bp.z) * 0.6366)));
    else if (up_ < 0.35) col = mix(col, vec3(0.5), 0.8 * step(0.85, vInfo.x));
  }
  // Ground-facing occlusion, identical at every LOD. Albedo keeps only a trace of it.
  if (reg < 16) ao *= mix(0.8, 1.0, smoothstep(0.0, 1.0, bp.y));
  // Rain soaks shoulders and upper chest first.
  if (vAux.y > 1.0 && cloth > 0.0 && (reg == 1 || reg == 2 || reg == 7 || reg == 9)) {
    float soak = (reg == 2 ? 1.0 - smoothstep(0.15, 0.4, vInfo.x) : reg == 7 ? 0.6 : smoothstep(1.2 + 0.03 * sin(bp.x * 60.0), 1.3 + 0.03 * sin(bp.x * 60.0), bp.y)) * cloth;
    col *= mix(0.9, 0.4, soak); cRough -= 0.25 * soak;
  }
  if (vZ1.w > 0.5 && reg < 16) cOcc = crowdOcc(bp.y, reg == 1 ? 1.0 - smoothstep(0.04, 0.16, ax) : 1.0);
  cAO = clamp(ao, 0.25, 1.0);
  diffuseColor.rgb = col * mix(0.8, 1.0, cAO) * cOcc;
}
`;

export const FRAG_NORMAL = /* glsl */ `
{
  vec2 bx_ = dFdx(cBumpUv), by_ = dFdy(cBumpUv);
  vec3 px_ = dFdx(-vViewPosition), py_ = dFdy(-vViewPosition);
  if (cBump.x != 0.0 || cBump.y != 0.0) {
    vec3 r1 = cross(py_, normal), r2 = cross(normal, px_);
    vec3 T_ = r1 * bx_.x + r2 * by_.x, B_ = r1 * bx_.y + r2 * by_.y;
    float im = max(dot(T_, T_), dot(B_, B_));
    if (im > 0.0) normal = normalize(normal + (T_ * cBump.x + B_ * cBump.y) * inversesqrt(im) * 0.9);
  }
}
totalEmissiveRadiance += cGlow * cGlowC;
`;

export const FRAG_LIGHT = /* glsl */ `
vec3 cwN = transpose(mat3(viewMatrix)) * normal;
// Ceiling-dominated room light: bright on top, falling off down the body, with a fixed off-axis key so form reads.
vec3 cRoomL = normalize(vec3(0.45, 1.0, 0.3));
float cRoom = (0.35 + 0.95 * clamp(dot(cwN, cRoomL) * 0.6 + 0.4, 0.0, 1.0)) * mix(0.7, 1.1, smoothstep(0.0, 1.8, vBind.y));
#ifdef SR_LIT
srWetMask = cWet > 1.5 ? 1.0 : min(vAux.y, 1.0) * 0.6;
srPorosity = cPor;
srPuddleMask = 0.0;
srIndoorMix = vZ0.w;
srSkyVis = vZ1.x;
srLocalIrradiance = vZ0.rgb * cRoom;
cSun = 1.0 - vZ0.w;
cLdir = srLightDir; cLcol = srLightColor * srLightIntensity;
#else
totalEmissiveRadiance += diffuseColor.rgb * vZ0.rgb * 0.318 * cRoom * cAO;
#if NUM_DIR_LIGHTS > 0
cLdir = transpose(mat3(viewMatrix)) * directionalLights[0].direction; cLcol = directionalLights[0].color;
#endif
#endif
`;

export const FRAG_AO = /* glsl */ `
{
  vec3 Vv = normalize(vViewPosition);
  vec3 Lv = normalize((viewMatrix * vec4(cLdir, 0.0)).xyz);
  float ndl = dot(normal, Lv), ndv = clamp(dot(normal, Vv), 0.0, 1.0);
#ifdef SR_LIT
#ifdef SR_CITY
// Street light bounced off paving and facades reaches the shaded side of a body.
if (srBound && SRC_FAR.w > 0.0 && vZ0.w < 1.0) {
  vec4 pool = srCityFar(srWorld.xz);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.318 * pool.rgb * 0.3 * (1.0 - smoothstep(0.0, 10.0, srWorld.y - pool.a)) * (0.8 - 0.3 * cwN.y) * (1.0 - vZ0.w);
}
#endif
#endif
  vec3 amb = reflectedLight.indirectDiffuse;
  float lit = clamp(dot(reflectedLight.directDiffuse, vec3(0.33)) / max(1e-4, dot(cLcol * diffuseColor.rgb, vec3(0.33)) * 0.318 * max(ndl, 0.05)), 0.0, 1.0) * cSun;
  if (cSkin > 0.0) {
    // Warm wrap around the terminator approximates light scattered in skin.
    float wrap = max(0.0, (ndl + 0.5) / 1.5) - max(ndl, 0.0);
    reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.5, 0.35) * cLcol * 0.318 * max(wrap, 0.0) * 0.8 * cSkin * max(lit, 0.25 * cSun);
    // Interscattered light keeps cavities warm and fill softer than on cloth.
    reflectedLight.indirectDiffuse = amb * mix(vec3(1.0), vec3(1.08, 1.02, 1.0) * (1.0 + 0.15 * pow(1.0 - ndv, 2.0)), cSkin) * mix(vec3(cAO), mix(vec3(0.7, 0.55, 0.5), vec3(1.0), mix(cAO, cAO * cAO, vZ0.w)), cSkin);
  } else {
    // In shade, folds and form survive through occlusion and a top-down sky term.
    float shade = (1.0 - lit) * (1.0 - vZ0.w);
    float sky = mix(1.0, 0.68 + 0.45 * clamp(cwN.y * 0.8 + 0.55, 0.0, 1.0), shade);
    reflectedLight.indirectDiffuse *= cAO * mix(1.0, cAO, max(vZ0.w, 0.8 * shade)) * sky * clamp(1.0 + cFold * 2.2 * shade, 0.55, 1.3);
  }
  if (cHair > 0.0) {
    // Kajiya-Kay sheen along the strand direction.
    vec3 T_ = normalize(mat3(viewMatrix) * vDown);
    T_ = normalize(T_ + normal * (cSheen - 0.6) * 0.4 - normal * dot(T_, normal) * 0.7);
    vec3 Lk = normalize(mix(mat3(viewMatrix) * cRoomL, Lv, cSun));
    float th = dot(T_, normalize(Lk + Vv));
    float kk = pow(max(0.0, 1.0 - th * th), 14.0) * cHair;
    vec3 tint = mix(vec3(1.0), diffuseColor.rgb * 4.0, 0.5);
    reflectedLight.directSpecular += tint * kk * (cLcol * 0.018 * lit * smoothstep(-0.2, 0.3, ndl));
    float tv = dot(T_, normalize(Vv + mat3(viewMatrix) * vec3(0, 1, 0)));
    reflectedLight.indirectSpecular += tint * pow(max(0.0, 1.0 - tv * tv), 12.0) * cHair * amb / max(diffuseColor.rgb, vec3(0.02)) * 0.018;
  }
  if (cCloth > 0.0) {
    // Soft fabric sheen at grazing angles.
    float rim = pow(1.0 - ndv, 3.0) * cCloth * (1.2 - cRough);
    reflectedLight.indirectDiffuse += amb * rim * 0.8;
    reflectedLight.directDiffuse += cLcol * 0.318 * rim * 0.12 * lit * smoothstep(-0.3, 0.4, ndl) * (diffuseColor.rgb + 0.05);
  }
  reflectedLight.indirectSpecular *= cAO * (cSkin > 0.5 ? 0.5 : 0.55);
  reflectedLight.directSpecular *= mix(0.4, 0.85, cAO);
}
`;
