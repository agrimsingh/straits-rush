/** Motion of the seated audience, steered per person. Replaces `prMove` in the promenade material. */
export const AUDIENCE_MOTION = /* glsl */ `
uniform float prTime;
attribute vec4 aB0; // head yaw, head nod, trunk twist, gesture
vec3 prRX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 prRY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
vec3 prRZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
float prDrift(float t, float s) { return sin(t * 0.37 + s * 40.0) * 0.6 + sin(t * 0.91 + s * 17.0) * 0.4; }

void prMove(int id, vec4 w, inout vec3 p, inout vec3 n) {
  vec4 neck = texelFetch(prRig, ivec2(0, id), 0), shR = texelFetch(prRig, ivec2(1, id), 0), shL = texelFetch(prRig, ivec2(2, id), 0), hip = texelFetch(prRig, ivec2(3, id), 0);
  float s = aYaw.y, t = prTime + s * 100.0;
  float up = smoothstep(hip.y - 0.05, hip.y + 0.35, p.y);
  if (w.x > 0.0) {
    float yaw = (prDrift(t, s) * 0.22 * neck.w + aB0.x) * w.x;
    float nod = (aB0.y + prDrift(t * 1.7, s + 0.3) * 0.04) * w.x;
    float cock = prDrift(t * 0.7, s + 0.5) * 0.06 * w.x;
    p = neck.xyz + prRY(prRX(prRZ(p - neck.xyz, cock), nod), yaw); n = prRY(prRX(prRZ(n, cock), nod), yaw);
  }
  float aw = w.y + w.z;
  if (aw > 0.0) {
    float sg = w.z > w.y ? 1.0 : -1.0, g = aB0.w; vec3 sh = w.z > w.y ? shL.xyz : shR.xyz;
    float a = ((sin(t * 3.1 + sg * 2.0) * 0.13 + sin(t * 1.9) * 0.08) * g - 0.08 * g) * aw;
    float b = sin(t * 2.3 + sg) * 0.14 * g * aw;
    p = sh + prRY(prRX(p - sh, a), b); n = prRY(prRX(n, a), b);
  }
  // The trunk breathes and turns above the hips.
  if (up > 0.0) {
    vec3 piv = vec3(hip.x, hip.y + 0.05, hip.z);
    float tw = aB0.z * up;
    p = piv + prRY(prRX(p - piv, sin(t * 1.6) * 0.006 * up), tw); n = prRY(n, tw);
  }
}
`;
