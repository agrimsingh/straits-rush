// Binds the hero library of scanned materials and interior images to the shared building shader.
import * as THREE from 'three';
import { gpuHost } from '../../../core/gpuHost';
import { DEFAULT_SCAN, PREFERRED_SCAN, ROOM_FALLBACK, ROOM_SETS, SCANS, SCAN_FALLBACK } from '../core/scans';
import { MATERIALS } from '../core/types';
import { HERO_DIR } from '../hero/format';
import { loadHeroTextures } from '../hero/textures';
import type { MatsManifest } from '../hero/textures';
import { roomsMode } from '../rooms/load';

const blank = () => { const t = new THREE.DataArrayTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, 1); t.needsUpdate = true; return t; };

/** Uniforms of the scan library. `bScanOn` stays 0 until the textures arrive. */
export function scanUniforms() {
  const ph = blank();
  return {
    bScanA: { value: ph as THREE.Texture }, bScanN: { value: ph as THREE.Texture }, bRooms: { value: ph as THREE.Texture },
    /** x scans on, y rooms on, z room projection k, w strength */
    bScanOn: { value: new THREE.Vector4(0, 0, 1, 1) },
    /** per scan: [1/avg.rgb, 1/size], [rough, metal, detile, layer (-1 absent)], [normal, grime, 0, 0] */
    bScanM: { value: new Float32Array(SCANS.length * 12) },
    /** per procedural material: [scan or -1, strength, share of procedural pattern kept, 0] */
    bScanMap: { value: new Float32Array(MATERIALS.length * 4) },
    /** per room set: [first, count, aspect, depth], [gain, 1 when the library has this set, 0, 0] */
    bRoomM: { value: new Float32Array(ROOM_SETS.length * 8) },
  };
}
export type ScanUniforms = ReturnType<typeof scanUniforms>;

/** Resolve every name against a manifest. */
export function fillScanTables(u: ScanUniforms, man: Pick<MatsManifest, 'materials' | 'rooms'>) {
  const layer = (n: string | undefined) => (n ? man.materials.findIndex((m) => m.name === n) : -1);
  const fb = Math.max(0, layer('concrete'));
  SCANS.forEach((name, i) => {
    let l = layer(name);
    if (l < 0) l = i < 24 ? fb : layer(SCAN_FALLBACK[name]);
    if (l < 0) { u.bScanM.value.fill(0, i * 12, i * 12 + 12); u.bScanM.value[i * 12 + 7] = -1; return; }
    const m = man.materials[l];
    // outdoor stone and metal are duller than showroom samples; glazing keeps its polish
    const rough = name === 'spandrel' || name === 'glass-clear' ? m.rough : Math.max(m.rough, (m.metal > 0.5 ? 0.36 : 0.3) + m.rough * 0.4);
    u.bScanM.value.set([...m.avg.map((v) => 1 / Math.max(0.01, v)), 1 / Math.max(0.1, m.size), rough, m.metal, m.detile ?? 0, l, m.normal ?? 1, m.grime ?? 1, 0, 0], i * 12);
  });
  MATERIALS.forEach((m, i) => {
    const p = PREFERRED_SCAN[m], d = p && layer(p[0]) >= 0 ? p : DEFAULT_SCAN[m];
    u.bScanMap.value.set(d ? [SCANS.indexOf(d[0]), d[1], d[2], 0] : [-1, 0, 1, 0], i * 4);
  });
  const rooms = man.rooms ?? [];
  if (!rooms.length) return;
  ROOM_SETS.forEach((name, i) => {
    const own = rooms.find((s) => s.name === name);
    const q = own ?? rooms.find((s) => s.name === ROOM_FALLBACK[name]) ?? rooms[0], avg = Math.max(0.05, (q.avg[0] + q.avg[1] + q.avg[2]) / 3);
    u.bRoomM.value.set([q.first, Math.max(1, q.count), q.aspect ?? 1.5, q.depth ?? 5, (q.gain ?? 1) / avg, own ? 1 : 0, 0, 0], i * 8);
  });
}

/** Compressed formats of this GPU, probed without needing the renderer. */
function probe(): { r: THREE.WebGLRenderer; done: () => void } | null {
  if (gpuHost.renderer) return { r: gpuHost.renderer, done: () => {} };
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return null;
  const ext = gl.getExtension('EXT_texture_filter_anisotropic'), aniso = ext ? gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
  const r = { extensions: { has: (n: string) => !!gl.getExtension(n), get: (n: string) => gl.getExtension(n) }, capabilities: { getMaxAnisotropy: () => aniso } } as unknown as THREE.WebGLRenderer;
  return { r, done: () => gl.getExtension('WEBGL_lose_context')?.loseContext() };
}

/** Fill `u` from the library the hero runtime also uses. Resolves to its folder, or '' when none is available. */
export async function loadScans(u: ScanUniforms, level: number): Promise<string> {
  if (level < 1 || typeof document === 'undefined' || typeof location === 'undefined') return '';
  const flag = new URLSearchParams(location.search).get('bscans');
  if (flag === '0') return '';
  const gpu = probe(); if (!gpu) return '';
  const t = await loadHeroTextures(gpu.r, level).finally(gpu.done);
  if (t.source === 'placeholder' || !t.manifest) { t.dispose(); return ''; }
  fillScanTables(u, t.manifest);
  const rooms = flag !== 'norooms';
  u.bScanA.value = t.albedo; u.bScanN.value = t.normal; if (rooms) u.bRooms.value = t.rooms;
  u.bScanOn.value.set(1, rooms ? roomsMode(t.manifest.rooms) : 0, 1 / t.roomBack - 1, 1);
  return `${HERO_DIR}${t.source}/`;
}
