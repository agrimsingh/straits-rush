// Gilt-framed name plaques, read right to left. One canvas atlas for all lettering.
import * as THREE from 'three';
import { canvasTexture, patchStandard } from '../_kit/kit';
import type { G } from './g';
import { M } from './mats';

/** Characters in reading order. */
const TEXT = ['佛牙寺', '正法永住', '丕振宗風', '百龍寶殿'];
const ROW = 128, CW = 512;
let pos: number[] = [], uv: number[] = [], nrm: number[] = [];

export function plaque(g: G, i: number, x: number, y: number, z: number, rot: number, w: number) {
  if (g.lod === 2) return;
  const h = w / 2.7;
  g.at(x, y, z, rot, () => {
    g.ao = 0.95; g.li = 1.0;
    g.box(M.frame, -w / 2 - 0.2, w / 2 + 0.2, -h / 2 - 0.2, h / 2 + 0.2, -0.12, 0.06, '');
    if (g.lod === 0) {
      // scalloped carved border with flared corners
      const W = w / 2 + 0.18, H = h / 2 + 0.18;
      const edge = (len: number, ox: number, oy: number, dx: number, dy: number) => {
        const n = Math.max(3, Math.round(len / 0.16)) * 2;
        const P = (i: number, inner: boolean): [number, number, number] => {
          const t = i / n, o = inner ? 0 : 0.06 + 0.05 * Math.sin(t * Math.PI * (n / 2)) ** 2 + 0.16 * Math.max(0, 1 - Math.min(t, 1 - t) * len / 0.35);
          return [ox + dx * len * t + dy * o, oy + dy * len * t - dx * o, inner ? 0.1 : 0.02];
        };
        for (let i = 0; i < n; i++) g.quad(M.frame, P(i, false), P(i + 1, false), P(i + 1, true), P(i, true));
      };
      edge(2 * W, -W, -H, 1, 0); edge(2 * H, W, -H, 0, 1); edge(2 * W, W, H, -1, 0); edge(2 * H, -W, H, 0, -1);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) g.blob(M.frame, sx * W, sy * H, 0.04, 0.2, 0.2, 0.1, 8, 4);
      g.bar(M.gold, -w / 2 - 0.04, w / 2 + 0.04, h / 2, h / 2 + 0.04, 0.06, 0.11);
      g.bar(M.gold, -w / 2 - 0.04, w / 2 + 0.04, -h / 2 - 0.04, -h / 2, 0.06, 0.11);
    }
    g.front(M.plaque, -w / 2, w / 2, -h / 2, h / 2, 0.08);
    const th = h * 0.8, tw = Math.min(w * 0.94, th * 4 * 0.9);
    const v1 = 1 - i / 4, v0 = 1 - (i + 1) / 4;
    const n: [number, number, number] = [g.s, 0, g.c];
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      pos.push(...g.world((a - 0.5) * tw, (b - 0.5) * th, 0.12)); uv.push(a, b ? v1 : v0); nrm.push(...n);
    }
  });
}

export function signMesh(): THREE.Mesh | null {
  const P = pos, U = uv, N = nrm; pos = []; uv = []; nrm = [];
  if (!P.length) return null;
  const tex = canvasTexture(CW, ROW * 4, (c) => {
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#e8b850';
    c.font = `700 ${ROW * 0.86}px "Kaiti TC", "STKaiti", "Songti TC", "Noto Serif CJK TC", "MingLiU", serif`;
    TEXT.forEach((t, i) => {
      const ch = [...t].reverse(), step = CW / 4.1;
      ch.forEach((k, j) => c.fillText(k, CW / 2 + (j - (ch.length - 1) / 2) * step, i * ROW + ROW * 0.52));
    });
  });
  if (!tex) return null;
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.4, emissive: 0xffc070, emissiveMap: tex, emissiveIntensity: 0.9, roughness: 0.5, side: THREE.DoubleSide });
  patchStandard(m, { wet: false });
  m.userData.owned = true;
  m.addEventListener('dispose', () => tex.dispose());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  const mesh = new THREE.Mesh(geo, m); mesh.name = 'signs';
  return mesh;
}
