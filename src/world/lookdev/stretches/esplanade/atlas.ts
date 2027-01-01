import * as THREE from 'three';
import { paintedOnce } from '../../../../perf/mem/gputex/once';
import { GAME_TITLE } from '../../../../core/brand';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import { Rng, type Rect } from '../../stretch/dress/geo';
import type { Kit } from '../../stretch/dress/material';

type C = CanvasRenderingContext2D;
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

// Invented sponsors: name, ground, ink, accent.
const BOARDS: [string, string, string, string][] = [
  [GAME_TITLE.toUpperCase(), '#14243f', '#f2f2ee', '#e8a21c'],
  ['HARBOUR TELECOM', '#e9e9e4', '#1d4f8a', '#1d4f8a'],
  ['KEPPELINE', '#9c1f24', '#f4f1ea', '#f4f1ea'],
  ['LION CITY AIR', '#14243f', '#e8b23a', '#e8b23a'],
  ['MERLION MOTORS', '#e9e9e4', '#a3202a', '#222222'],
  ['PANDAN ENERGY', '#1f5a3c', '#f2f2ee', '#c9d64a'],
];

function fit(g: C, text: string, x: number, y: number, w: number, size: number, style = 'italic 900') {
  g.font = `${style} ${size}px ${FONT}`;
  const m = g.measureText(text).width;
  g.save(); g.translate(x, y); g.scale(Math.min(1, w / m), 1); g.fillText(text, 0, 0); g.restore();
}

/** Printed boards, banners and signs for this stretch, drawn once into a small atlas. */
export async function makeKit(renderer: THREE.WebGLRenderer, level: number): Promise<Kit> {
  const tex = await loadHeroTextures(renderer, level);
  const N = 1024, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d')!, r = new Rng(11), rects: Record<string, Rect[]> = {};
  const cell = (name: string, x: number, y: number, w: number, h: number, draw: (w: number, h: number) => void, grime = true) => {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    draw(w, h);
    if (grime) {
      const gr = g.createLinearGradient(0, h * 0.6, 0, h); gr.addColorStop(0, 'rgba(40,36,30,0)'); gr.addColorStop(1, 'rgba(40,36,30,0.28)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(30,28,25,${r.r(0.02, 0.07)})`; g.fillRect(r.r(0, w), r.r(h * 0.5, h), r.r(4, 40), r.r(1, 3)); }
    }
    g.restore();
    (rects[name] ??= []).push([(x + 1.5) / N, 1 - (y + h - 1.5) / N, (x + w - 1.5) / N, 1 - (y + 1.5) / N]);
  };
  BOARDS.forEach(([t, bg, ink, acc], i) => cell('race', (i % 2) * 512, Math.floor(i / 2) * 96, 512, 96, (w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = acc; g.fillRect(0, h - 9, w, 9);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(46, 0); g.lineTo(22, h); g.lineTo(0, h); g.fill();
    g.fillStyle = ink; fit(g, t, w / 2 + 12, h / 2 - 2, w - 110, 54);
  }));
  for (const [i, dir] of [[0, -1], [1, 1]] as const) cell(dir < 0 ? 'chevL' : 'chevR', i * 384, 290, 384, 128, (w, h) => {
    g.fillStyle = '#b3262a'; g.fillRect(0, 0, w, h); g.fillStyle = '#f1f0ea';
    for (let k = 0; k < 3; k++) {
      g.save(); g.translate(64 + k * 128, h / 2); g.scale(dir, 1);
      g.beginPath(); g.moveTo(-34, -52); g.lineTo(4, -52); g.lineTo(40, 0); g.lineTo(4, 52); g.lineTo(-34, 52); g.lineTo(2, 0); g.fill(); g.restore();
    }
  });
  cell('stop', 770, 290, 128, 128, (w, h) => {
    g.fillStyle = '#1d4f9a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c0262c'; g.lineWidth = 14;
    g.beginPath(); g.arc(64, 64, 56, 0, 7); g.moveTo(24, 24); g.lineTo(104, 104); g.moveTo(104, 24); g.lineTo(24, 104); g.stroke();
  }, false);
  cell('buslane', 900, 290, 120, 200, (w, h) => {
    g.fillStyle = '#e0b21c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#111'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#111'; ['BUS', 'LANE', '7.30am -', '11.00pm', 'MON - SAT'].forEach((t, i) => fit(g, t, w / 2, 34 + i * 33, w - 20, i < 2 ? 34 : 20, '800'));
  }, false);
  // Lamp-post banners.
  [['#14243f', '#e8a21c', 'NIGHT RACE'], ['#9c1f24', '#f4f1ea', 'MARINA BAY'], ['#e8a21c', '#14243f', 'ESPLANADE']].forEach(([bg, ink, t], i) => cell('flag', i * 128, 420, 128, 340, (w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = ink;
    for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(24, 70 + k * 26); g.lineTo(64, 40 + k * 26); g.lineTo(104, 70 + k * 26); g.lineTo(104, 84 + k * 26); g.lineTo(64, 54 + k * 26); g.lineTo(24, 84 + k * 26); g.fill(); }
    g.save(); g.translate(w / 2, 240); g.rotate(-Math.PI / 2); fit(g, t, 0, 0, 170, 44); g.restore();
  }, false));
  // Direction sign at the head of the bridge.
  cell('sign', 388, 420, 500, 300, (w, h) => {
    g.fillStyle = '#1d6b45'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f0f0ea'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#f0f0ea'; g.fillRect(10, 110, w - 20, 5); g.textAlign = 'left';
    fit(g, "St Andrew's Rd", 40, 62, 340, 46, '700'); fit(g, 'Collyer Quay', 40, 165, 340, 46, '700'); fit(g, 'Robinson Rd', 40, 235, 340, 46, '700');
    g.lineWidth = 10; g.lineCap = 'round';
    g.beginPath(); g.moveTo(410, 70); g.lineTo(460, 70); g.moveTo(440, 50); g.lineTo(460, 70); g.lineTo(440, 90); g.stroke();
    g.beginPath(); g.moveTo(435, 235); g.lineTo(435, 170); g.moveTo(415, 190); g.lineTo(435, 170); g.lineTo(455, 190); g.stroke();
  }, false);
  cell('gantry', 0, 764, 1024, 128, (w, h) => {
    g.fillStyle = '#14243f'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8a21c'; g.fillRect(0, h - 14, w, 14);
    g.fillStyle = '#f2f2ee'; fit(g, GAME_TITLE.toUpperCase(), w / 2, h / 2 - 6, 560, 84);
    g.fillStyle = '#e8a21c'; fit(g, 'ESPLANADE', 130, h / 2 - 6, 200, 34); fit(g, 'DRIVE', 894, h / 2 - 6, 200, 34);
  }, false);
  const atlas = paintedOnce(new THREE.CanvasTexture(cv)); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8;
  const noise = noiseTexture();
  return {
    tex, atlas, rects, noise, grain: noise,
    env: { value: new THREE.Vector4(1, 1, 0, 0) }, tune: { value: new THREE.Vector4(1, 1, 1, 0) },
    bytes: N * N * 5.33, dispose() { tex.dispose(); atlas.dispose(); noise.dispose(); },
  };
}
