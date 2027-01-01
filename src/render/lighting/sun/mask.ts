import { LinearFilter, LinearMipmapLinearFilter, RGFormat, UnsignedByteType } from 'three';
import type { DataTexture } from 'three';
import { installSharedShaders, setLiveSunMasks, sharedSlotData, sharedUniforms, sunMasks, sunMaskUv, textureInstallers } from '../shared';
import type { SunMaskDesc, SunMaskEntry } from '../shared';

/** Masks resident at once. */
export const MASK_TILES = 4;
const STRIDE = 4;
/** [0].x number of tiles. Per tile: u row, v row, (groundY, heightRange, strength, feather), atlas rect. */
const U = new Float32Array((1 + MASK_TILES * STRIDE) * 4);

/** Sun visibility 0..1 from the baked masks at world point p. Needs `srCityPools`. */
export const SUN_MASK_GLSL = /* glsl */ `
#ifndef SR_SUN_MASK
#define SR_SUN_MASK
uniform vec4 srMask[${1 + MASK_TILES * STRIDE}];
float srSunMask(vec3 p) {
  float vis = 1.0;
  #ifndef SR_NO_SUN_MASK
  int n = int(srMask[0].x);
  if (n == 0) return vis;
  vec3 dx = dFdx(p), dy = dFdy(p);
  for (int i = 0; i < ${MASK_TILES}; i++) {
    // Guard the body: leaving this loop early alongside the skips below slowed every lit pixel on Metal, even with no mask.
    if (i < n) {
      vec4 A = srMask[1 + i * 4], B = srMask[2 + i * 4], C = srMask[3 + i * 4], R = srMask[4 + i * 4];
      float h = p.y - C.x;
      if (h > C.y) continue;
      vec2 uv = vec2(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w);
      vec2 e = min(uv, 1.0 - uv) / vec2(length(A.xz), length(B.xz));
      float edge = clamp(min(e.x, e.y) / C.w, 0.0, 1.0);
      if (edge <= 0.0) continue;
      vec2 m = textureGrad(srCityPools, R.xy + uv * R.zw, vec2(dot(A.xyz, dx), dot(B.xyz, dx)) * R.zw, vec2(dot(A.xyz, dy), dot(B.xyz, dy)) * R.zw).rg;
      float under = 1.0 - smoothstep(m.g * C.y - 1.0, m.g * C.y, h);
      vis = min(vis, mix(1.0, m.r, C.z * edge * under));
    }
  }
  #endif
  return vis;
}
#endif
`;

/** Interleave a mask as visibility and height bytes. */
function pack(d: SunMaskDesc, out: Uint8Array, stride: number, x0: number, y0: number): void {
  const c = d.channels, range = d.heightRange ?? 64, flat = Math.round(255 * Math.min(1, (d.ceiling ?? 6) / range));
  for (let y = 0; y < d.height; y++) {
    let i = y * d.width * c, o = ((y0 + y) * stride + x0) * 2;
    for (let x = 0; x < d.width; x++, i += c, o += 2) {
      out[o] = d.data[i]!;
      out[o + 1] = c > 1 ? d.data[i + 1]! : flat;
    }
  }
}

const rad = (deg: number) => Math.cos((deg * Math.PI) / 180);

/** Whether the live sun is within 3 degrees of the baked one. */
export function sunMatch(d: SunMaskDesc, l: { x: number; y: number; z: number }): boolean {
  const n = (Math.hypot(d.sun[0], d.sun[1], d.sun[2]) * Math.hypot(l.x, l.y, l.z)) || 1;
  return (d.sun[0] * l.x + d.sun[1] * l.y + d.sun[2] * l.z) / n > rad(3);
}

/** Metres from a point to the mask's rectangle. */
function gap(d: SunMaskDesc, x: number, z: number): number {
  const [u, v] = sunMaskUv(d, x, d.groundY, z);
  return Math.hypot(Math.max(0, -u, u - 1) * Math.hypot(...d.axisU), Math.max(0, -v, v - 1) * Math.hypot(...d.axisV));
}

interface Saved { image: DataTexture['image']; format: DataTexture['format']; type: DataTexture['type']; min: DataTexture['minFilter']; mips: boolean; aniso: number; align: number }

/**
 * Shows registered masks through `srCityPools`. Lit materials have no sampler to spare, and that
 * texture is idle in daylight, so the mask borrows it while no city light reads it.
 */
export class SunMaskReceiver {
  private host: DataTexture | null = null;
  private saved: Saved | null = null;
  private shown: SunMaskEntry[] = [];
  private rects: number[][] = [];

  constructor() {
    installSharedShaders();
    if (!sharedUniforms.srMask) {
      sharedUniforms.srMask = { value: U };
      for (const fn of textureInstallers) fn('srMask', sharedUniforms.srMask);
    }
  }

  /** Call after every system has updated and before drawing. */
  update(cam: { x: number; z: number }, light: { x: number; y: number; z: number }, allowed: boolean): void {
    const host = sharedUniforms.srCityPools?.value as DataTexture | undefined;
    const s = sharedSlotData();
    // Far pools, overflow pools and the night field.
    const idle = s[21 * 4 + 3]! <= 0 && s[22 * 4]! <= 0.5 && s[35 * 4 + 3]! <= 0;
    let want: SunMaskEntry[] = [];
    if (allowed && idle && host && sunMasks.enabled && sunMasks.entries.size) {
      want = [...sunMasks.entries].filter((e) => sunMatch(e.desc, light) && gap(e.desc, cam.x, cam.z) < 400)
        .sort((a, b) => gap(a.desc, cam.x, cam.z) - gap(b.desc, cam.x, cam.z)).slice(0, MASK_TILES);
      // Keep the resident set stable while it holds the same masks.
      if (want.length === this.shown.length && want.every((e) => this.shown.includes(e))) want = this.shown;
    }
    if (!want.length) { this.release(); return; }
    if (want !== this.shown || host !== this.host) this.upload(host!, want);
    U[0] = want.length;
    want.forEach(({ desc: d }, i) => {
      const o = (1 + i * STRIDE) * 4, sx = d.sun[0] / d.sun[1], sz = d.sun[2] / d.sun[1];
      [d.axisU, d.axisV].forEach(([ax, az], k) => {
        const l2 = ax * ax + az * az, a = ax / l2, b = az / l2, c = -(a * sx + b * sz);
        U.set([a, c, b, -(a * d.origin[0] + b * d.origin[1]) - c * d.groundY], o + k * 4);
      });
      U.set([d.groundY, d.heightRange ?? 64, d.strength ?? 1, Math.max(0.01, d.feather ?? 2)], o + 8);
      U.set(this.rects[i]!, o + 12);
    });
  }

  private upload(host: DataTexture, list: SunMaskEntry[]): void {
    if (this.host && this.host !== host) this.release();
    this.saved ??= { image: host.image, format: host.format, type: host.type, min: host.minFilter, mips: host.generateMipmaps, aniso: host.anisotropy, align: host.unpackAlignment };
    this.host = host;
    const cols = list.length > 1 ? 2 : 1, rows = list.length > 2 ? 2 : 1;
    const cw = Math.max(...list.map((e) => e.desc.width)), ch = Math.max(...list.map((e) => e.desc.height));
    const W = cw * cols, H = ch * rows, px = new Uint8Array(W * H * 2).fill(255);
    this.rects = list.map(({ desc }, i) => {
      const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
      pack(desc, px, W, x, y);
      return [x / W, y / H, desc.width / W, desc.height / H];
    });
    host.dispose();
    Object.assign(host, { image: { data: px, width: W, height: H }, format: RGFormat, type: UnsignedByteType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, anisotropy: 8, unpackAlignment: 1 });
    host.needsUpdate = true;
    this.shown = list;
    setLiveSunMasks(list);
  }

  release(): void {
    U[0] = 0;
    if (!this.host || !this.saved) return;
    const v = this.saved;
    this.host.dispose();
    Object.assign(this.host, { image: v.image, format: v.format, type: v.type, minFilter: v.min, generateMipmaps: v.mips, anisotropy: v.aniso, unpackAlignment: v.align });
    this.host.needsUpdate = true;
    this.host = this.saved = null; this.shown = [];
    setLiveSunMasks([]);
  }
}
