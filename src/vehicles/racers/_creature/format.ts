/** Reader for the packed creature files written by tools/vehicles/creatures/ck/pack.py. */
import * as THREE from 'three';
import { MeshoptDecoder } from 'meshoptimizer';
import { SKELETON, type BoneName, type V3 } from '../../core/fit';
import type { ExtraBone } from '../../core/rig';

type Span = [number, number];

interface LodHeader {
  count: number; indices: number; idx: Span;
  pos: Span; nrm: Span; uv: Span; jnt: Span; wgt: Span; surf: Span;
  /** Coat streams written by tools/vehicles/coat. */
  c0?: Span; c1?: Span; c2?: Span; c3?: Span;
}

export interface CreatureMaterialParams {
  sheen: number; sheenColor: string; wrap: number; catchlight: number;
  /** Multiplier on the night fill that keeps the face readable. Defaults to 1. */
  nightFill?: number;
}

export interface CreatureHeader {
  version: number; id: string; origin: V3; scale: number;
  bones: ExtraBone[]; boneCount: number;
  lods: LodHeader[]; tex: [Span, Span]; res: number;
  rig: Record<string, Record<string, unknown>>;
  material: CreatureMaterialParams;
  /** Modestly moved standard joints (kart space). */
  overrides?: Partial<Record<BoneName, V3>>;
  /** Shading of a rebuilt covering; see src/vehicles/coat. */
  coat?: Record<string, unknown>;
}

export interface CreatureFile { header: CreatureHeader; data: Uint8Array }

export function parseCreature(buf: ArrayBuffer): CreatureFile {
  const dv = new DataView(buf);
  if (dv.getUint32(0) !== 0x43525431) throw new Error('not a creature file');
  const n = dv.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))) as CreatureHeader;
  if (header.version !== 1) throw new Error(`creature ${header.id}: unsupported version ${header.version}`);
  return { header, data: new Uint8Array(buf, 8 + n) };
}

export const span = (f: CreatureFile, s: Span) => f.data.subarray(s[0], s[0] + s[1]);

/** Per-bone share of the night fill: full on the head and whatever hangs off it. */
function faceWeights(h: CreatureHeader): Float32Array {
  const w: Record<string, number> = { head: 1, neck: 0.35 };
  for (const b of h.bones) w[b.name] = w[b.parent] === 1 ? 1 : 0;
  return Float32Array.from([...SKELETON, ...h.bones], (b) => w[b.name] ?? 0);
}

export async function decodeLods(f: CreatureFile, skip?: (i: number) => boolean): Promise<THREE.BufferGeometry[]> {
  await MeshoptDecoder.ready;
  const { header: h } = f;
  const face = faceWeights(h);
  return h.lods.map((l, n) => {
    if (skip?.(n)) return undefined!;
    const dec = (s: Span, size: number) => {
      const out = new Uint8Array(l.count * size);
      MeshoptDecoder.decodeVertexBuffer(out, l.count, size, span(f, s));
      return out;
    };
    const q = new Uint16Array(dec(l.pos, 8).buffer);
    const pos = new Float32Array(l.count * 3);
    for (let i = 0; i < l.count; i++) for (let c = 0; c < 3; c++) pos[i * 3 + c] = h.origin[c] + q[i * 4 + c] * h.scale;
    const qn = new Int8Array(dec(l.nrm, 4).buffer);
    const nrm = new Float32Array(l.count * 3);
    for (let i = 0; i < l.count; i++) for (let c = 0; c < 3; c++) nrm[i * 3 + c] = qn[i * 4 + c] / 127;
    const idx = new Uint16Array(l.indices);
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(idx.buffer), l.indices, 2, span(f, l.idx));
    const g = new THREE.BufferGeometry();
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(dec(l.uv, 4).buffer), 2, true));
    const jnt = dec(l.jnt, 4), wgt = dec(l.wgt, 4);
    g.setAttribute('skinIndex', new THREE.BufferAttribute(jnt, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(wgt, 4, true));
    const fw = new Uint8Array(l.count);
    for (let i = 0; i < l.count; i++) {
      let s = 0;
      for (let k = i * 4; k < i * 4 + 4; k++) s += (face[jnt[k]] ?? 0) * wgt[k];
      fw[i] = Math.min(255, Math.round(s));
    }
    g.setAttribute('aFace', new THREE.BufferAttribute(fw, 1, true));
    // metal, gloss, detail (fuzz on cards), card flag
    g.setAttribute('aSurf', new THREE.BufferAttribute(dec(l.surf, 4), 4, true));
    if (l.c0) for (const k of [0, 1, 2, 3] as const) g.setAttribute(`aC${k}`, new THREE.BufferAttribute(dec(l[`c${k}`]!, 4), 4, true));
    g.userData.shared = true;
    return g;
  });
}
