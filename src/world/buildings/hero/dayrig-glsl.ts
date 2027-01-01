// Daylight shaping for chosen hero towers: each face takes its own tone in shade, so the massing reads.
// One uniform-gated block in the shared hero shader; `hRig[0].x` is 0 for every other hero. Data in dayrig.ts.

/** vec4s before the tone table, bearings in the table, and the whole uniform. */
export const RIG_HEAD = 17, RIG_DIRS = 16, RIG_SIZE = RIG_HEAD + RIG_DIRS / 4;

export const RIG_PARS = /* glsl */ `
uniform vec4 hRig[${RIG_SIZE}];
vec2 hRigWin = vec2(0.5, 2.0); // height in the opening, opening height in metres
float hRigIn = 0.0;
float hRigAt(int i) { i = i & ${RIG_DIRS - 1}; return hRig[${RIG_HEAD} + (i >> 2)][i & 3]; }
vec3 hRigSat(vec3 c, float s) { return max(mix(vec3(hLum(c)), c, s), 0.0); }
float hRigDay() { return hRig[0].x * (1.0 - smoothstep(0.1, 0.6, hEnv.x)); }
// 1 inside the annex beside the shaft: beyond a vertical plane and under its roof
float hRigAnnex() { vec4 a = hRig[7]; return a.w > 0.0 && vHWorld.y - hBld.x < a.w && dot(vHWorld.xz, a.xy) > a.z ? 1.0 : 0.0; }
float hRigFold(vec3 n) { return 1.0 + hRig[8].w * clamp(n.y * 4.0 + dot(n.xz, vec2(-hRig[7].y, hRig[7].x)) * 3.0, -1.0, 1.0); }
`;

/** Inside the window branch, where the opening is known. */
export const RIG_WIN = /* glsl */ `hRigWin = vec2(oq.y, os.y);`;
/** Before the surface is handed to the lighting. */
export const RIG_SURF = /* glsl */ `hRigIn = indoor;`;

export const RIG_AO = /* glsl */ `
if (hRig[0].x > 0.0 && hEnv.x < 0.6) {
  vec4 r0 = hRig[0], r1 = hRig[1], r2 = hRig[2], r3 = hRig[3], r4 = hRig[4], r5 = hRig[5], r6 = hRig[6];
  vec3 rN = normalize(vHN);
  float up = vHWorld.y - hBld.x, span = max(hBld.y - hBld.x, 1.0);
  float hl = length(rN.xz);
  vec2 dir = hl > 0.3 ? rN.xz / hl : normalize(vHWorld.xz - r3.xy + vec2(1e-3, 0.0));
  float az = fract(atan(dir.x, -dir.y) / 6.2831853) * ${RIG_DIRS}.0;
  int ai = int(floor(az));
  float tone = mix(hRigAt(ai), hRigAt(ai + 1), az - float(ai)) - 0.5;
  float annex = hRigAnnex();
  float shaft = (r3.z > 0.0 ? smoothstep(r3.z - 0.5, r3.z + 0.5, up) : 1.0) * (1.0 - annex);
  float ts = clamp((up - r3.z) / max(span - r3.z, 1.0), 0.0, 1.0);
  float day = hRigDay() * (1.0 - hRigIn);
  float share = mix(r4.w, 1.0, shaft);
  // solved light field over the two faces seen from the river: stops on wall and glass, and a rise with height
  vec4 fd = hRig[11], fs = hRig[14], fx = hRig[15], fy = hRig[16];
  vec3 fld = vec3(0.0);
  if (fx.w > 0.0) {
    vec2 w = exp2(fx.w * (vec2(dot(dir, fd.xy), dot(dir, fd.zw)) - 1.0));
    w /= max(w.x + w.y, 1.0);
    float t = clamp((up - fs.x) / (fs.y - fs.x), 0.0, 1.0) - 0.5;
    vec4 fa = hRig[12], fb = hRig[13];
    fld = w.x * vec3(fa.xy + fa.z * t, fa.w) + w.y * vec3(fb.xy + fb.z * t, fb.w);
    fld.xy *= shaft;
    // one broad mass mirrored in the glass below a sloping edge
    float along = dot(vHWorld.xz - r3.xy, vec2(-dir.y, dir.x));
    float edge = mix(fs.x, fs.y, fy.x) + along * fy.y;
    fld.y -= fld.z * shaft * (1.0 - smoothstep(edge - fy.z, edge + fy.z, up));
  }
  float kw = exp2(tone * r0.y * share + r0.w * (ts - 0.5) * shaft + fld.x) * pow(max(vHLight.a, 0.2), r5.x);
  vec3 gw = mix(r4.rgb, r1.rgb, shaft) * kw * mix(vec3(1.0), r6.rgb, clamp(-tone * 2.0, 0.0, 1.0) * share);
  float kg = exp2(tone * r0.z * share + r3.w * (ts - 0.5) * shaft + fld.y);
  // a band of darker glazing on the faces that look one way
  vec4 rb = hRig[10];
  if (rb.w > 0.0 && up > r1.w && up < r5.w && dot(dir, rb.xy) > rb.z) kg *= rb.w;
  kg *= 1.0 - r6.w * smoothstep(1.0 - min(r5.y / max(hRigWin.y, 0.5), 0.8), 1.0, hRigWin.x) * shaft;
  // each opening darkens from sill to head
  kg *= 1.0 + fx.x * shaft * (0.5 - hRigWin.x);
  vec3 gg = mix(vec3(1.0), r2.rgb, shaft) * kg;
  if (annex > 0.0) {
    // pale, cool panels of the annex screen
    float pale = smoothstep(0.18, 0.3, hLum(ho.alb)) * step(ho.alb.r, ho.alb.b + 0.01);
    gw = mix(r4.rgb * kw * (fx.w > 0.0 ? fx.y : 1.0), hRig[8].rgb * hRigFold(rN), pale);
    gg = hRig[8].rgb;
    totalEmissiveRadiance *= mix(vec3(1.0), gg, day);
  }
  vec3 ind = reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular;
  vec3 res = mix((fx.w > 0.0 ? hRigSat(ind, mix(1.0, fs.w, shaft)) : ind) * gw, hRigSat(ind, mix(1.0, r2.w, shaft)) * gg, ho.glass);
  // keep the split between diffuse and specular
  vec3 k = min(res / max(ind, vec3(1e-5)), vec3(8.0));
  vec3 add = max(res - ind * k, 0.0);
  k = mix(vec3(1.0), k, day);
  reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * k + add * day;
  reflectedLight.indirectSpecular *= k;
  // share of the correction that also reaches direct light
  if (fx.z > 0.0) reflectedLight.directDiffuse *= mix(vec3(1.0), k, fx.z);
}
`;

/** Inside photo glazing, before the pane's albedo: evens out blinds and open panes by day and keeps the mullions. */
export const RIG_GLAZE = /* glsl */ `float bd = bc, rg = hRig[0].x > 0.0 && vHWorld.y - hBld.x > hRig[3].z && hRigAnnex() < 0.5 ? hRigDay() : 0.0; vec3 bcol2 = g6.rgb;
    if (rg > 0.0) {
      float ev = hRig[9].x * rg;
      body = mix(body, g6.rgb * hRig[9].z, ev); bcol2 = mix(g6.rgb, g6.rgb * hRig[9].z, ev); bd = mix(bc, 0.5, ev);
    }`;
export const RIG_GLAZE_F0 = /* glsl */ `if (rg > 0.0) ho.f0 *= mix(1.0, hRig[9].y, rg);`;

/** After the clear glass output. */
export const RIG_CLEAR = /* glsl */ `
if (hRig[0].x > 0.0 && hEnv.x < 0.6) {
  vec3 rN = normalize(vHN); if (dot(rN, cameraPosition - vHWorld) < 0.0) rN = -rN;
  float day = hRigDay() * hRigAnnex(), al = mix(1.0, hRig[5].z, day);
  gl_FragColor.rgb *= mix(vec3(1.0), hRig[8].rgb * hRigFold(rN), day) * al;
  gl_FragColor.a = min(gl_FragColor.a * al, 0.95);
}
`;
