/** Finish, light and reflections inside train cars, in car coordinates (origin at the car centre on the floor). */

/** Highest point the cabin lining may reach, just under the roof equipment. */
export const CABIN_TOP = 2.5;

export const carWearPars = /* glsl */ `
#define CW_TOP ${CABIN_TOP.toFixed(2)}
uniform vec4 uCarPose; uniform vec4 uCarState; uniform vec4 uCarLamp; uniform vec4 uCarRows;
// Each train binds its own cabin probe and floor reflection to uProbe and uRefl.
uniform vec4 uCarAt; uniform vec4 uCarTurn;
vec3 carLocal(vec3 w) { float c = cos(uCarPose.w), s = sin(uCarPose.w); return vec3(w.x * c - w.z * s, w.y, w.x * s + w.z * c); }
// Distance along the car from the nearest door centre.
float cwDoor(float z) { return abs(mod(z, 5.7) - 2.85); }
// In the band under the roof, outward-facing surfaces belong to the body and the rest to the lining.
bool cwShell(vec3 p, vec3 n) {
  if (p.y < -0.05 || p.y > CW_TOP) return true;
  if (p.y > 2.3) return dot(n, vec3(p.x, p.y - 1.2, sign(p.z) * max(abs(p.z) - 9.5, 0.0))) > 0.05;
  return abs(p.x) > 1.5 && n.x * p.x > 0.0;
}
bool cwSeat(int pat, float metal, vec3 p, vec3 c) {
  float ax = abs(p.x), sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  return pat == 0 && metal < 0.5 && ax > 0.97 && ax < 1.47 && p.y > 0.34 && p.y < 0.95 && cwDoor(p.z) > 1.0 && abs(p.z) < 8.0 && sat > 0.05;
}
void trCar(int pat, float metal, float r0, vec3 p, vec3 n, vec3 c, inout int id, inout float k, inout float nk) {
  if (pat == 10) { id = TS_FLOOR; k = 0.12; nk = 0.05; }
  else if (pat == 0 && metal < 0.5) { id = TS_ALU; k = n.y < -0.5 && p.y > 1.95 ? 0.4 * (1.0 - step(0.9, uCarTurn.z)) : 0.4; nk = 0.15; }
}
void trCarWear(inout WearIn w, int pat, float metal, vec3 p, vec3 n, vec3 c, inout vec3 alb, inout float r, inout float ao) {
  float ax = abs(p.x), dz = cwDoor(p.z);
#ifdef TR_GLASS
  w.touch = 0.4 * (1.0 - smoothstep(0.6, 1.0, dz));
#else
  if (cwShell(p, n)) {
    // Road film low on the body.
    float film = (1.0 - smoothstep(-0.3, 0.7, p.y)) * uLook.y;
    alb = mix(alb, alb * vec3(0.72, 0.68, 0.63), film * 0.6);
    r += film * 0.2; w.k *= 0.6;
    return;
  }
  float hand = smoothstep(0.8, 1.05, p.y) * (1.0 - smoothstep(1.6, 2.05, p.y));
  if (pat == 10 && n.y > 0.7) {
    // Vinyl whose sheen depends on the stock; polished floors carry the lamp rows down the aisle.
    float aisle = 1.0 - smoothstep(0.2, 0.9, ax);
    float door = (1.0 - smoothstep(0.4, 1.2, dz)) * smoothstep(0.2, 1.0, ax);
    w.walk = max(aisle, door); w.satin = mix(1.1, 0.8, smoothstep(0.0, 0.7, uCarTurn.w)); w.k *= 0.6;
    w.corner = smoothstep(1.25, 1.47, ax) * 0.6;
    r = mix(0.5, 0.2, smoothstep(0.0, 0.8, uCarTurn.w));
    return;
  }
  if (cwSeat(pat, metal, p, c)) {
    // Moulded fibreglass with a soft sheen.
    w.cls = WEAR_PLASTIC; w.panel = vec3(-1.0, 0.0, 0.0); w.cell = vec2(floor(p.z / 0.47), sign(p.x) * 3.0);
    w.above = -1.0; w.touch = 0.3; w.satin = 1.0;
    r = 0.27;
    ao = 1.0 - uLook.z * 0.3 * (1.0 - smoothstep(0.0, 0.16, length(vec2(ax - 1.34, p.y - 0.45))));
    return;
  }
  if (metal > 0.5) { w.touch = 0.6 * hand; r = min(r, 0.2); return; }
  if (pat == 0) {
    w.cls = WEAR_PLASTIC; w.satin = 1.2;
    w.touch = 0.5 * hand * (1.0 - smoothstep(0.8, 1.5, dz));
    r = mix(r, 0.32, 0.5);
    // Some stock has a gloss ceiling.
    if (n.y < -0.5 && p.y > 1.95) { r = mix(r, 0.1, uCarTurn.z); w.satin = mix(1.2, 0.4, uCarTurn.z); w.k *= 1.0 - step(0.9, uCarTurn.z); }
  }
#endif
}

// Lit share of the lamp row at z (car space), blurred over b metres.
float cwRow(float z, float b) {
  float L = uCarRows.x, d = uCarRows.y;
  if (d > 0.97) return 1.0;
  float u = abs(fract((z - uCarRows.z) / L - d * 0.5 + 0.5) - 0.5) * L, h = d * L * 0.5;
  return mix(1.0 - smoothstep(h - b, h + b, u), d, clamp(b / (L * 0.5), 0.0, 1.0));
}

// Direct light from the two lamp rows, as long strips.
float cwDirect(vec3 p, vec3 n) {
  float e = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 d = vec2((i == 0 ? -1.0 : 1.0) * uCarLamp.x, uCarLamp.y - 0.03) - p.xy;
    float d2 = dot(d, d), l = sqrt(d2) + 1e-3;
    float lam = clamp(dot(n.xy, d / l) * 0.8 + 0.2, 0.0, 1.0) + abs(n.z) * 0.35;
    float down = 0.35 + 0.65 * clamp(d.y / l, 0.0, 1.0);
    float row = mix(1.0, cwRow(p.z, 0.1 + l * 0.45) / max(uCarRows.y, 0.4), 0.8);
    e += lam * down * row / (0.25 + d2);
  }
  return e;
}

// Replaces part of the baked light with per-pixel light from the lamp rows, keeping its level, tint and occlusion.
vec3 trCarLight(vec3 irr, vec3 p, vec3 n) {
  float ax = abs(p.x);
  // What the baker gave an open surface here.
  float baked = 0.85 + 0.15 * n.y + 0.1 * abs(n.z) + (n.y < -0.5 ? 0.4 : 0.0);
  for (int i = 0; i < 2; i++) {
    vec2 d = vec2((i == 0 ? -1.0 : 1.0) * uCarLamp.x, uCarLamp.y - 0.05) - p.xy;
    float d2 = dot(d, d);
    baked += (1.2 * (0.25 + 0.75 * clamp(dot(n.xy, d) / (sqrt(d2) + 1e-3), 0.0, 1.0))) / (1.0 + d2 * 0.6);
  }
  float dir = cwDirect(p, n);
  // Bounce: brighter looking up into the lit cabin, dimmer toward the floor.
  float amb = 0.42 + 0.16 * n.y;
  float lit = amb + 2.6 * dir / (1.0 + dir * 0.35);
  // Ceilings catch a wash of light beside the strips.
  if (n.y < -0.3) lit += (0.45 * exp(-abs(ax - uCarLamp.x) * 3.0) + 0.4) * smoothstep(0.3, 0.8, -n.y);
  // The bays darken toward the walls below the windows.
  lit *= mix(1.0, 0.82, smoothstep(0.7, 1.45, ax) * (1.0 - smoothstep(0.2, 1.2, p.y)));
  float k = clamp(lit / baked, 0.6, 1.8);
  vec3 tint = mix(vec3(1.03, 1.0, 0.96), vec3(0.99, 1.0, 1.02), clamp(dir, 0.0, 1.0));
  return irr * mix(1.0, k * 1.08, uCabin.y) * tint;
}

// The captured cabin along a ray from P, projected onto the cross-section of the car.
vec3 cwProbe(vec3 R, vec3 P, float rough) {
  float top = uCarLamp.w;
  vec3 p = clamp(P, vec3(-1.42, 0.02, -1e4), vec3(1.42, top - 0.03, 1e4));
  vec3 r = R + vec3(1e-4);
  float tx = ((r.x > 0.0 ? 1.45 : -1.45) - p.x) / r.x;
  float ty = ((r.y > 0.0 ? top : 0.0) - p.y) / r.y;
  float t = min(min(tx, ty), 30.0);
  vec3 h = p + r * t;
  // Cars repeat every bay, so bring the hit into the bay around the probe.
  // Shift by whole bays, once per frame, so the lookup stays near the probe without seams.
  float shift = floor((carLocal(cameraPosition - uCarPose.xyz).z - uCarAt.z) / 5.7 + 0.5) * 5.7;
  h.z -= shift;
  vec3 q = normalize(h - uCarAt.xyz);
  vec3 w = vec3(q.x * uCarTurn.x + q.z * uCarTurn.y, q.y, -q.x * uCarTurn.y + q.z * uCarTurn.x);
  float g = clamp(rough, 0.0, 1.0);
  return textureLod(uProbe, w, 5.0 * g * (2.0 - g)).rgb;
}

// Analytic highlight of the lamp rows, stretched along the car on rough floors.
float cwGlint(vec3 R, vec3 P, float rough, float stretch) {
  if (R.y <= 0.01) return 0.0;
  float t = (uCarLamp.y - P.y) / R.y;
  vec3 h = P + R * t;
  float w = rough * (0.15 + t * 0.2 * stretch);
  float a = max(abs(abs(h.x) - uCarLamp.x) - uCarLamp.z * 0.6, 0.0) / (w + uCarLamp.z * 0.5);
  float g = exp(-a * a) * (uCarLamp.z * 2.0) / (uCarLamp.z * 2.0 + w * 1.8);
  g *= mix(1.0, cwRow(mod(h.z + uCarState.w, 22.8) - 11.4, 0.03 + rough * (0.5 + t * 0.8)), 0.7);
  return g * step(abs(h.z), uCarState.w);
}
`;
