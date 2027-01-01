// The hotel body and upper storey, lit zone by zone with the measured colours.
import { BAY, ENT, FIT, TER, TUR } from '../body/layout';
import { H } from '../plan';
import { RUNS, Y } from '../roof/layout';
import { f } from './common';
import { col as cl, knob as kn } from './scheme';

export const BODY = /* glsl */`
{
  int mode = int(lmU0.x + 0.5);
  float pk = floor(fbK.y + 0.5);
  int fi = int(mod(pk, 64.0));
  float rid = floor(pk / 64.0);
  vec4 fa = fbA[fi], fb = fbB[fi], fc = fbC[fi];
  vec2 fn = vec2(-fa.w, fa.z), rel = ffP.xz - fa.xy;
  vec3 p = vec3(dot(rel, fa.zw), ffP.y, dot(rel, fn));
  vec3 n = vec3(dot(ffN.xz, fa.zw), ffN.y, dot(ffN.xz, fn));
  vec3 v = vec3(dot(ffV.xz, fa.zw), ffV.y, dot(ffV.xz, fn));
  int zone = int(fc.x + 0.5);
  bool loggia = zone >= 1 && zone <= 3;
  float depth = fc.y, y = p.y;
  float kc = clamp(floor((p.x - fb.y) / fb.z + 0.5), 0.0, fb.w - 1.0), dx = p.x - fb.y - kc * fb.z;
  float j = clamp(floor((p.x - fb.y) / fb.z), 0.0, max(fb.w - 2.0, 0.0)), dm = p.x - fb.y - (j + 0.5) * fb.z;
  float fid = float(fi);
  float vary = 1.0 + ffVar * (lmH(vec2(kc + fid * 17.0, 3.1)) - 0.5) * 2.0;
  float varyB = 1.0 + ffVar * (lmH(vec2(j + fid * 17.0, 8.7)) - 0.5) * 2.0;
  float face = clamp(n.z, 0.0, 1.0);
  // Relief under light from below: undersides catch it, tops fall into shade.
  float upLit = max(mix(1.0, 0.65 + 0.35 * face + 0.7 * ffDown - 0.45 * ffUp + 0.15 * n.x, ffRel), 0.15);
  float h = max(y - ${f(H.base)}, 0.0);

  if (mode == 1) {
    int skin = int(lmU0.y + 0.5);
    vec3 C;
    float tex = ffTex;
    float sh = ${kn('shade')};
    float ao = clamp(1.0 - (1.0 - ffAO) * 0.5 * sh, 0.2, 1.0) * clamp(1.0 - (1.0 - ffOcc) * 0.7 * sh, 0.2, 1.0);
    if (skin == 17 || (lmU0.w <= 0.0 && y > ${f(H.eave - 0.5)} && vLmColor.r > vLmColor.g * 2.0)) {
      C = ${cl('tiles')} * clamp(ffAlb / 0.06, 0.5, 1.6);
      tex = 1.0; ao = 1.0;
      ffHue = vec3(1.0);
    } else if (zone == 6) {
      if (y < ${f(TUR.top + 0.35)}) {
        float t = max(y - ${f(TUR.foot)}, 0.0);
        float beam = exp(-ffSq(dx / (0.9 + t * 0.2)));
        C = mix(${cl('frieze')}, ${cl('wing')}, 0.35 + 0.65 * beam) * (0.75 + 0.5 * exp(-t / 3.0)) * upLit;
        if (y > ${f(TUR.top - 0.8)}) C = mix(${cl('cornice')}, ${cl('lip')}, ffDown) * (1.0 - 0.6 * ffUp);
      } else {
        float t = max(y - ${f(TUR.plinth)}, 0.0);
        C = mix(${cl('wing')}, ${cl('ceil')}, 0.6 * exp(-t / 1.2)) * (0.8 + 0.2 * face) * (1.0 - 0.6 * ffUp);
        if (y > ${f(H.cap - 0.5)}) C = mix(${cl('cornice')}, ${cl('ceil')}, ffDown) * (1.0 - 0.7 * ffUp);
      }
      C *= vary;
    } else if (y < ${f(H.base - 0.03)}) {
      float t = max(y - ${f(FIT.y)}, 0.0);
      float beam = zone == 0 ? 0.0 : exp(-ffSq(dx / (0.35 + t * 0.22))) * smoothstep(${f(FIT.y - 0.1)}, ${f(FIT.y + 0.4)}, y) * exp(-t / 3.5);
      C = ${cl('base')} * (0.8 + 0.3 * smoothstep(0.0, 7.0, y)) + ${cl('colLow')} * 0.8 * beam * vary;
      if (loggia) C += ${cl('winLow')} * 0.5 * smoothstep(0.0, 0.5, -p.z);
      C *= upLit;
    } else if (y < ${f(H.colTop - 0.04)} || (y < ${f(H.colTop + 0.6)} && p.z < -0.15 && loggia)) {
      float top = max(${f(H.colTop)} - y, 0.0);
      // Profile up a column shaft.
      vec3 shaft = mix(${cl('colLow')}, ${cl('colMid')}, smoothstep(1.5, 4.5, h));
      shaft = mix(shaft, ${cl('colUp')}, smoothstep(4.5, 8.0, h));
      float hot = exp(-max(h - 0.6, 0.0) / 1.3) * ${kn('flare')};
      if (loggia) {
        float r = fc.w;
        vec2 q = vec2(dx, p.z + 1.0);
        bool onCol = skin == 3 || skin == 4 || (length(q) < r * 1.75 && max(abs(q.x), abs(q.y)) < r * 1.25 && (h < 0.5 || top < 1.1) && !(ffDown > 0.7 && top < 0.02));
        if (onCol) {
          // Fittings at both flanks: the sides of the shaft run brighter than its face.
          vec2 nq = normalize(n.xz + vec2(0.0, 1e-3));
          float side = abs(nq.x);
          float flank = max(mix(1.0, 0.7 + 0.8 * side * side + 0.25 * nq.x, ffRel * ffCon), 0.2);
          float flute = skin == 3 || skin == 4 ? 1.0 + 0.18 * ffRel * cos(vLmUv.x / 0.24 * 6.2831) * (1.0 - smoothstep(0.06, 0.25, ffPx)) : 1.0;
          C = mix(shaft * flank * flute, ${cl('foot')}, clamp(hot * (0.7 + 0.5 * side), 0.0, 1.0)) * vary;
          C *= 1.0 + 0.4 * ffDown * ffRel;
          ao = mix(1.0, ffOcc, 0.5);
        } else if (top < 0.05 || (y > ${f(H.colTop - 0.02)} && p.z < -1.8)) {
          // Ceiling, brightest over each bay and toward the back wall.
          float mid = exp(-ffSq(dm / (fb.z * 0.45)));
          C = mix(${cl('wall')}, ${cl('ceil')}, smoothstep(0.2, 2.2, -p.z) * (0.6 + 0.4 * mid)) * varyB;
          if (ffDown < 0.5) C *= 0.8;
          ao = mix(1.0, ffOcc, 0.6);
        } else if (h < 1.0 && p.z > -1.3 && p.z < -0.6 && zone == 1) {
          C = ${cl('parapet')} * (0.6 + 0.3 * face) * (0.6 + 0.6 * exp(-h / 0.4)) * (0.8 + 0.3 * exp(-ffSq(dm / 1.8)));
          ao = mix(1.0, ffOcc, 0.5);
        } else {
          vec3 wall = mix(${cl('wallLow')}, ${cl('wall')}, smoothstep(0.5, 4.0, h));
          wall = mix(wall, ${cl('ceil')}, 0.8 * exp(-top / 0.9));
          // Washes on the responds and around the wall lamp and pendant.
          float resp = exp(-ffSq(dx / (0.7 + h * 0.1)));
          vec2 sd = vec2(dx, y - ${f(BAY.lamp)}), pd = vec2(dm, y - ${f(BAY.pendant)});
          float shape = 0.8 + 0.5 * resp + 1.0 * exp(-dot(sd, sd) / 0.8) + 0.5 * exp(-dot(pd, pd) / 2.5);
          shape *= mix(0.85, 1.0, smoothstep(-depth - 0.4, -depth, p.z));
          C = wall * max(mix(1.0, shape, ffCon), 0.2) * vary * max(mix(1.0, 0.65 + 0.35 * face + 0.5 * ffDown - 0.35 * ffUp, ffRel), 0.2);
          if (p.z > -0.1) C = mix(shaft, ${cl('foot')}, clamp(hot, 0.0, 1.0));
          ao = clamp(1.0 - (1.0 - ffOcc) * 0.8 * sh - (1.0 - ffAO) * 0.25 * sh, 0.2, 1.0);
          if (skin == 7) C = mix(C, ${cl('win')} * 0.8, 0.6);
        }
      } else {
        float beam = zone == 0 ? 0.3 : exp(-ffSq(dx / (0.8 + h * 0.25)));
        C = mix(${cl('colUp')}, ${cl('wing')}, 0.4 + 0.6 * beam);
        C = mix(C, ${cl('foot')}, clamp(hot * beam, 0.0, 1.0));
        C = mix(C, ${cl('ceil')}, 0.4 * exp(-top / 0.8) * beam);
        C *= upLit * vary * (zone == 0 ? 0.7 : 1.0);
      }
    } else if (y < ${f(H.deck - 0.03)}) {
      float over = exp(-ffSq(dx / 1.2));
      if (y < ${f(ENT.arch)}) C = ${cl('arch')} * (0.85 + 0.35 * over * ffCon + 0.3 * exp(-(y - ${f(H.colTop)}) / 0.4));
      else if (y < ${f(ENT.frieze)}) C = mix(${cl('arch')}, ${cl('cornice')}, 0.7);
      else if (y < ${f(ENT.dentil)}) C = ${cl('frieze')} * (0.9 + 0.25 * over) + ${cl('cornice')} * 0.4 * exp(-(${f(ENT.dentil)} - y) / 0.25);
      else if (y < ${f(ENT.soffit + 0.12)} && (p.z < ${f(ENT.out - 0.1)} || ffDown > 0.5)) C = ${cl('cornice')} * (0.8 + 0.3 * (1.0 - over));
      else if (y < ${f(H.cornice + 0.1)}) C = mix(${cl('cornice')}, ${cl('lip')}, smoothstep(20.8, 21.2, y)) * (0.85 + 0.15 * face);
      else C = ${cl('attic')} * (1.0 + 0.8 * exp(-(y - ${f(H.cornice)}) / 0.35)) + ${cl('cornice')} * 0.3 * step(22.65, y);
      if (y < ${f(ENT.soffit)} || y > ${f(H.cornice + 0.1)}) C *= upLit;
      else C *= 1.0 - 0.6 * ffUp;
      if (zone == 0) C *= 0.7;
      ao = clamp(1.0 - (1.0 - ffOcc) * 0.8 * sh - (1.0 - ffAO) * 0.25 * sh, 0.2, 1.0);
    } else if (zone == 1) {
      float under = max(${f(TER.soffit)} - y, 0.0), t = y - ${f(H.deck)};
      if (p.z > 0.3 || (y > ${f(H.parapet + 0.4)} && p.z > ${f(TER.eave + 0.15)})) {
        C = ${cl('terrace')} * 1.3; // flag poles and trophies
      } else if (p.z > -1.0 && y < ${f(H.parapet + 0.4)}) {
        C = ${cl('balustrade')} * (0.7 + 0.6 * exp(-t / 0.6)) * (0.7 + 0.3 * face + 0.1 * ffUp) * varyB;
        ao = mix(1.0, ffOcc, 0.5);
      } else if (y > ${f(H.eave + 0.03)}) {
        C = ${cl('dormer')} * (0.6 + 0.4 * face) * (1.0 - 0.5 * ffUp);
      } else if (y > ${f(TER.soffit - 0.03)}) {
        // One continuous line under the eave.
        float deep = smoothstep(${f(TER.eave)}, ${f(TER.wall)}, p.z);
        C = ffDown > 0.5 ? mix(${cl('terrace')} * 0.8, ${cl('eave')} * 1.15, deep) * (0.85 + 0.25 * exp(-ffSq(dm / 2.0))) : ${cl('eave')} * 0.8;
        ao = 1.0;
      } else {
        bool bracket = p.z > ${f(TER.wall + 0.2)} && under < 1.7;
        vec2 sd = vec2(abs(abs(dm) - fb.z * 0.32), y - 26.9);
        float wash = exp(-under / 0.7);
        C = mix(${cl('terrace')} * (1.0 - 0.35 * ${kn('shape')} * smoothstep(1.0, 4.0, under)), ${cl('eave')}, 0.75 * wash) * varyB;
        C += ${cl('eave')} * 0.35 * exp(-dot(sd, sd) / 0.35) * ffCon;
        if (bracket) C = mix(${cl('terrace')}, ${cl('eave')}, 0.4) * (0.55 + 0.6 * ffDown);
        else C *= mix(1.0, 0.75 + 0.25 * face + 0.3 * ffDown - 0.4 * ffUp, ffRel);
        ao = mix(1.0, ffOcc, 0.6);
      }
    } else if (zone == 4 || zone == 2) {
      float t = y - ${f(H.deck)};
      float beam = exp(-ffSq(dx / (0.9 + t * 0.25)));
      C = y > 28.4 ? ${cl('dormer')} : mix(${cl('terrace')}, ${cl('eave')}, 0.25 + 0.4 * beam * exp(-t / 3.0) + 0.4 * ffDown) * upLit;
    } else C = ${cl('attic')} * (1.0 - 0.5 * ffUp);
    // A share of the authored fittings keeps local variation.
    float kept = max(mix(1.0, clamp(0.6 + ffL0 * 3.0, 0.6, 1.6), ${kn('keep')}), 0.2);
    ffC = C * tex * ao * kept * mix(vec3(1.0), ffHue, 0.5);
  } else if (mode == 2) {
    float sz = floor(fbK.x + 0.5);
    vec2 size = max(vec2(mod(sz, 256.0), mod(floor(sz / 256.0), 256.0)) * 0.05, vec2(0.3));
    float style = floor(sz / 65536.0);
    vec2 g = clamp(vLmUv / size, 0.0, 1.0);
    vec2 par = clamp(v.xy / max(-v.z, 0.3), vec2(-2.5), vec2(2.5)) / size * 2.0;
    float r1 = lmH(vec2(rid, 1.7)), r2 = lmH(vec2(rid, 5.3));
    float bars = 0.0;
    if (style > 0.5) {
      vec2 cnt = style < 1.5 ? vec2(3.0, 2.0) : style < 2.5 ? vec2(2.0, 3.0) : style < 3.5 ? vec2(3.0, 1.0) : vec2(1.0, 3.0);
      vec2 bw = min(0.06 / size * cnt, vec2(0.25)), w = ffPx / size * cnt;
      bars = max(ffCov(g.x * cnt.x, -bw.x, bw.x, w.x), ffCov(g.y * cnt.y, -bw.y, bw.y, w.y));
      bars = max(bars, 1.0 - ffIn(vLmUv.x, 0.12, size.x - 0.12, ffPx) * ffIn(vLmUv.y, 0.12, size.y - 0.12, ffPx));
    }
    float room = ffRoom(g, par, rid, lmU0.y, ffPx / size.y);
    vec3 C, frameC;
    float on;
    if (loggia && y > ${f(H.base)} && y < ${f(H.colTop)}) {
      bool upper = lmU1.x > 0.5;
      on = step(r1, upper ? ${kn('litShare')} : ${kn('lowShare')});
      vec2 pg = (g - vec2(0.5, 0.68)) / vec2(0.4, 0.35);
      C = upper ? ${cl('win')} * (0.7 + 0.3 * room + 0.5 * exp(-dot(pg, pg))) * (0.9 + 0.2 * r2) : ${cl('winLow')} * room * (0.7 + 0.6 * r2);
      C = mix(${cl('wallLow')} * 0.35 * room, C, on);
      frameC = ${cl('wall')} * 0.9;
    } else if (y > ${f(H.eave)} && zone != 6) {
      on = step(r1, 0.3);
      C = mix(${cl('dormer')} * 0.4, ${cl('terWin')} * (0.5 + 0.5 * r2), on) * room;
      frameC = ${cl('dormer')};
    } else if (y > ${f(H.deck)} && zone != 6) {
      on = step(r1, ${kn('terShare')});
      C = mix(${cl('terrace')} * 0.45, ${cl('terWin')} * (0.7 + 0.5 * r2), on) * room;
      frameC = ${cl('terrace')} * 1.2;
    } else if (y < ${f(H.base)}) {
      on = step(r1, 0.8);
      C = mix(${cl('base')} * 0.4, ${cl('winLow')} * (0.7 + 0.6 * r2), on) * room;
      frameC = ${cl('base')} * 0.5;
    } else {
      on = step(r1, min(lmU0.z * 1.2, 0.9));
      C = mix(${cl('frieze')} * 0.4, ${cl('win')} * (0.45 + 0.5 * r2), on) * room;
      frameC = ${cl('wing')} * 0.8;
    }
    ffC = mix(C, frameC, bars);
  } else if (mode == 3) {
    ffC = mix(ffD0, ${cl('winLow')} * clamp(ffL0 * 6.0, 0.3, 2.5), 0.4);
  } else if (mode == 4) {
    if (lmU0.w < 1.5) ffC = ${cl('balustrade')} * 1.4;
    else ffC = ${cl('lamp')} * (lmU0.w > 4.0 ? 1.6 : 1.1) * clamp(vLmInfo.y, 0.3, 1.0);
  } else ffK = 0.0;
}
`;

export const ROOF = /* glsl */`
{
  int mode = int(lmU0.x + 0.5);
  float y = ffP.y;
  int ri = int(rfK.y + 0.5) - 1;
  bool onRun = (mode == 1 || mode == 9) && ri >= 0 && ri < ${RUNS.length};
  if (onRun && lmU0.w > 0.5) {
    vec4 A = rfA[ri], B = rfB[ri], R = rfC[ri];
    vec2 d = ffP.xz - A.xy, fn = vec2(-A.w, A.z);
    float s = dot(d, A.zw), o = dot(d, fn), face = clamp(dot(ffN.xz, fn), 0.0, 1.0);
    float kc = clamp(floor((s - B.x) / B.y + 0.5), 0.0, B.z), dx = s - B.x - kc * B.y;
    float bk = clamp(floor((s - B.x) / B.y), 0.0, max(B.z - 1.0, 0.0)), bx = s - B.x - (bk + 0.5) * B.y;
    float h = max(y - ${f(Y.floor)}, 0.0);
    float vary = 1.0 + ffVar * (lmH(vec2(kc, float(ri))) - 0.5) * 2.0;
    float rel = mix(1.0, 0.7 + 0.3 * face + 0.5 * ffDown - 0.5 * ffUp, ffRel);
    float tex = clamp(ffAlb / 0.5, 0.1, 1.2) * mix(1.0, ffOcc, 0.5);
    vec3 C;
    float win = 0.0; vec3 W = vec3(0.0);
    if (B.z < 0.5) C = ${cl('band')} * rel;
    else if (y < ${f(Y.c0 - 0.01)}) {
      float onPier = 1.0 - smoothstep(R.x + 0.02, R.x + 0.12, abs(dx));
      float beam = exp(-ffSq(dx / (0.45 + h * 0.25)));
      vec3 pier = mix(${cl('pier')}, ${cl('pierFoot')}, exp(-h / 0.9)) * (0.8 + 0.3 * beam) * mix(0.25, 1.0, clamp(face + ffDown * 0.5, 0.0, 1.0)) * vary;
      float near = exp(-max(abs(dx) - R.x, 0.0) / 0.8);
      vec3 wall = ${cl('upFrieze')} * (0.8 + 0.6 * near + 0.5 * exp(-(${f(Y.c0)} - y) / 0.25)) * rel * (o < -0.15 ? 0.7 : 1.0);
      C = mix(wall, pier, onPier);
      if (mode == 9) {
        float oh = R.y - 0.1, pitch = 2.0 * oh / R.z;
        win = ffIn(bx, -oh, oh, ffPx) * ffIn(y, ${f(Y.sill)}, ${f(Y.head)}, ffPx) * ffCov((bx + oh) / pitch, 0.17, 0.83, ffPx / pitch);
        float id = bk + float(ri) * 20.0;
        W = mix(${cl('upFrieze')} * 0.4, ${cl('upWin')} * (0.6 + 0.8 * lmH(vec2(id, 8.1))), step(lmH(vec2(id, 3.3)), ${kn('upShare')}));
      }
    } else if (y < ${f(Y.c1 + 0.35)}) {
      float beam = exp(-ffSq(dx / 1.4));
      C = ${cl('upCornice')} * (0.75 + 0.5 * beam) * rel;
    } else C = ${cl('band')} * (1.0 + 0.4 * exp(-(y - ${f(Y.c1)}) / 0.5)) * rel;
    if (R.w > 0.5) C *= 0.8;
    ffC = mix(C * tex, W, win);
  } else if (mode == 2) {
    float pk = floor(rfK.y + 0.5);
    vec2 size = max(vec2(mod(pk, 256.0), mod(floor(pk / 256.0), 128.0)) * 0.1, vec2(0.3));
    float id = floor(pk / 32768.0);
    vec2 g = clamp(vLmUv / size, 0.0, 1.0);
    vec2 T = normalize(vec2(lmWorldN.z, -lmWorldN.x) + vec2(1e-5, 0.0));
    vec2 par = clamp(vec2(dot(ffV.xz, T), ffV.y) / max(-dot(ffV, lmWorldN), 0.3), vec2(-2.5), vec2(2.5)) / size * 2.0;
    float on = step(lmH(vec2(id, 3.3)), ${kn('upShare')});
    float room = ffRoom(g, par, id, lmU0.y, ffPx / size.y);
    if (size.x > 6.0) ffK = 0.0;
    ffC = mix(${cl('upFrieze')} * 0.4, ${cl('upWin')} * (0.6 + 0.8 * lmH(vec2(id, 8.1))), on) * room;
    if (lmU1.z > 0.0) ffC *= 0.5 * (1.0 - ffCov(vLmUv.y / lmU1.z, 0.5, 1.0, ffPx / lmU1.z)) + 0.1;
  } else if (mode == 5) {
    ffC = ${cl('sign')} * (lmU0.y > 0.5 ? 1.2 : 0.25);
  } else if (mode == 6) {
    ffC = ${cl('lamp')} * 0.8;
  } else if (mode == 4) {
    ffC = ${cl('upFrieze')} * 0.35 * clamp(ffAlb / 0.1, 0.4, 1.8) * ffHue;
  } else if (mode == 1 || mode == 9) {
    ffC = max(ffD0 * 0.8, ${cl('band')} * 0.5 * clamp(ffAlb / 0.6, 0.1, 1.3));
  } else ffK = 0.0;
}
`;

export const GROUNDS = /* glsl */`
{
  // Pull the garden's light toward the hotel's measured colour.
  vec3 t = ${cl('wall')} / max(bbLum(${cl('wall')}), 1e-3);
  if (lmU0.x > 4.5 && lmU0.x < 5.5) ffK = 0.0; // pool water
  ffC = mix(ffD0, t * ffL0, ${kn('grounds')});
}
`;
