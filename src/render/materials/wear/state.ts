import * as THREE from 'three';
import { env, QUALITY_TIERS, type QualityTier } from '../../lighting/shared/state';
import { WEAR_TABLE, WEAR_ZONES } from './glsl';

type P3 = readonly [number, number, number];
export type WearZoneKind = 'walk' | 'touch' | 'grime' | 'dust';
const KINDS: WearZoneKind[] = ['walk', 'touch', 'grime', 'dust'];

/** A placed patch of wear in world space: a segment `from`–`to`, or a spot `at`. */
export interface WearZone {
  kind: WearZoneKind;
  from?: P3; to?: P3; at?: P3;
  /** Full width of a walking line or band. */
  width?: number;
  radius?: number;
  /** 0..1.9, default 1. */
  strength?: number;
}

/** Shared uniforms. Assign these same objects to any shader that includes `wearGlsl`. */
export const wearUniforms = {
  wearState: { value: new THREE.Vector4(1, Math.max(0, QUALITY_TIERS.indexOf(env.quality)), 0, 0) },
  WEAR_T: { value: new Float32Array(WEAR_TABLE) },
  wearZones: { value: new Float32Array(WEAR_ZONES * 8) },
};

interface Zone { a: P3; b: P3; r: number; code: number }
const zones = new Set<Zone>();
let dirty = false;
const last = new THREE.Vector3(Infinity, 0, 0);

export function setWearStrength(k: number | boolean) { wearUniforms.wearState.value.x = Math.max(0, Number(k)); }
export function setWearQuality(t: QualityTier) { wearUniforms.wearState.value.y = Math.max(0, QUALITY_TIERS.indexOf(t)); }

/** Place wear. Returns a function that removes it. */
export function addWearZone(z: WearZone): () => void {
  const a = z.from ?? z.at, b = z.to ?? a, kind = KINDS.indexOf(z.kind);
  if (!a || !b || kind < 0) return () => {};
  const r = Math.max(0.02, z.radius ?? (z.width ?? (z.kind === 'walk' ? 1.4 : 0.6)) / 2);
  const zone = { a, b, r, code: kind + Math.min(1.9, Math.max(0, z.strength ?? 1)) / 2 };
  zones.add(zone); dirty = true;
  return () => { if (zones.delete(zone)) dirty = true; };
}
export const wearZoneCount = () => zones.size;

function dist(z: Zone, p: THREE.Vector3Like) {
  const bx = z.b[0] - z.a[0], by = z.b[1] - z.a[1], bz = z.b[2] - z.a[2];
  const px = p.x - z.a[0], py = p.y - z.a[1], pz = p.z - z.a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / Math.max(bx * bx + by * by + bz * bz, 1e-6)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - z.r;
}

/** Upload the zones nearest the camera. */
export function updateWearZones(p: THREE.Vector3Like) {
  if (!dirty && (!zones.size || Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) < 2)) return;
  dirty = false; last.set(p.x, p.y, p.z);
  const near = [...zones].map((z) => ({ z, d: dist(z, p) })).filter((e) => e.d < 60).sort((x, y) => x.d - y.d).slice(0, WEAR_ZONES);
  const out = wearUniforms.wearZones.value;
  near.forEach(({ z }, i) => out.set([...z.a, z.r, ...z.b, z.code], i * 8));
  wearUniforms.wearState.value.z = near.length;
}

/** Low and medium compile only the lean path. */
export const wearLite = () => wearUniforms.wearState.value.y < 1.5;
