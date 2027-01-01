// Surface code added to cecil-bake's shared material while the fitted layer is on.
// Kind 10: weathered cladding cassettes. uv counts cassettes; uv.z is the height up the face, 0..1.
// Kind 11: laid paving slabs with per-slab tone. uv in metres.

export const CLAD = 10, SLABS = 11;

export const SURF = /* glsl */ `
float cfMod = 1.0; vec3 cfTint = vec3(1.0); float cfSheen = 0.0;
if (cbKind > 9.5) {
  vec3 alb = vCbCol.rgb;
  float rough = vCbMat.y / 255.0, metal = vCbMat.z / 255.0;
  if (cbKind < 10.5) {
    const vec2 SZ = vec2(1.27, 0.85);
    vec2 cell = floor(cbM), f = fract(cbM), fw = max(abs(cbDx) + abs(cbDy), vec2(1e-4));
    vec2 mm = cbM * SZ, mx = cbDx * SZ, my = cbDy * SZ;
    vec2 d = min(f, 1.0 - f) * SZ, px = fw * SZ;
    vec2 wd = max(vec2(0.011), px * 0.55);
    vec2 jn = (1.0 - smoothstep(wd - px * 0.5, wd + px * 0.5, d)) * mix(vec2(1.0), 0.011 / wd, 0.85);
    float joint = max(jn.x, jn.y);
    vec3 r = pbrHash3(cell + 31.0), r2 = pbrHash3(cell + 77.0);
    PbrSample s = pbrSample(int(vCbMat.x + 0.5), mm, mx, my);
    pbrApply(s, 0.5, 1.0, alb, rough, metal);
    float up = vCbUv.z;
    // Each cassette left the works a shade apart; a few were replaced later.
    float tone = 1.0 + 0.12 * r.x - 0.04 * step(0.9, r2.x);
    cfTint = mix(vec3(1.015, 1.0, 0.98), vec3(0.98, 1.0, 1.025), r2.y);
    // Oil-canning: a soft bow across each sheet, and a slow drift along the span.
    vec2 bow = (f - 0.5) * 2.0;
    float can = dot(bow, (r.yz - 0.5) * 2.0) * 0.05 + bow.y * 0.035;
    float broad = pbrNoise(mm * vec2(0.22, 0.6) + 5.0);
    // Rain runs down from the coping and from each joint.
    float col = pbrNoise(vec2(mm.x * 5.0, 1.7)) * 0.65 + broad * 0.35;
    float run = smoothstep(0.5, 0.85, col) * (0.35 + 0.65 * pbrNoise(vec2(mm.x * 3.0, mm.y * 0.9)));
    float fromTop = smoothstep(0.25, 1.0, up), fromJoint = smoothstep(0.35, 1.0, f.y);
    float streak = run * (0.55 * fromTop + 0.6 * fromJoint) * (0.5 + r2.z);
    // Road grime gathers along the foot.
    float grime = (1.0 - smoothstep(0.0, 0.4 + 0.15 * broad, up)) * (0.8 + 0.4 * col);
    float edge = 1.0 - smoothstep(0.0, 0.1, min(d.x, d.y));
    cfMod = (tone + can) * (0.97 + 0.07 * broad) * (1.0 - 0.09 * streak) * (1.0 - 0.09 * grime) * (1.0 - 0.02 * edge);
    cfTint *= mix(vec3(1.0), vec3(1.0, 0.98, 0.95), clamp(grime + streak * 0.5, 0.0, 1.0));
    // The folded lip of each sheet catches light above the joint.
    float lip = (1.0 - smoothstep(0.0, max(0.05, px.y * 1.5), f.y * SZ.y - 0.012)) * step(0.012, f.y * SZ.y);
    cfMod *= (1.0 + 0.04 * lip) * (1.0 - 0.45 * joint);
    cfSheen = (r.y - 0.5) * 0.4 + bow.y * (r.z - 0.3) * 0.3;
    cbTilt = (r.yz - 0.5) * 0.12 + bow * 0.04;
    rough = 0.3 + 0.22 * r.y + 0.15 * grime;
    cbAO = mix(0.78, 1.0, smoothstep(0.0, 0.8, up));
  } else {
    vec2 SZ = vec2(0.9, 0.6);
    vec2 g = cbM / SZ; g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 cell = floor(g), f = fract(g), fw = max(abs(cbDx) + abs(cbDy), vec2(1e-4));
    vec2 d = min(f, 1.0 - f) * SZ, wd = max(vec2(0.008), fw * 0.6);
    vec2 jn = (1.0 - smoothstep(wd - fw * 0.5, wd + fw * 0.5, d)) * (0.008 / wd);
    vec3 r = pbrHash3(mod(cell, 400.0) + 3.0);
    PbrSample s = pbrSample(int(vCbMat.x + 0.5), cbM + r.xy * 2.0, cbDx, cbDy);
    pbrApply(s, 1.0, 1.0, alb, rough, metal);
    alb *= (0.84 + 0.3 * r.x) * (1.0 - 0.6 * max(jn.x, jn.y)) * pbrBroad(cbM * 6.0, cbDx * 6.0, cbDy * 6.0);
    rough = 0.5 + 0.3 * r.y;
    cbTilt = s.normal * 0.8 + (r.yz - 0.5) * 0.06;
  }
  diffuseColor.rgb = alb * cfMod * cfTint;
  roughnessFactor = rough; metalnessFactor = metal;
}
`;

/** After the dusk stage, whose compression of pale walls would flatten the variation. */
export const DUSK = /* glsl */ `
  if (cbKind > 9.5 && cbKind < 10.5) {
    dNew *= pow(max(cfMod, 0.05), cfK) * cfTint * 1.08;
    // Coated aluminium mirrors a little of the sky, each sheet at its own angle.
    dNew += dS * max(0.0, 0.012 + 0.05 * cfSheen) * cbAO * SRD0.z * smoothstep(0.4, 0.8, cfMod);
  }
`;
