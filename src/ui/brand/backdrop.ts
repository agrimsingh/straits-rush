/** Animated waterfront backdrop for the front end. Painted once on a canvas; a small shader moves sky and water. */
import { h } from '../core/dom';
import { seeded } from './paint';

const W = 2048, H = 1152, HZ = 800, MX = 1400, MH = 230, GAP = 112;

function paint(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!, r = seeded(1312);
  const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  const vgrad = (y0: number, y1: number, st: [number, string][]) => { const g = x.createLinearGradient(0, y0, 0, y1); for (const [o, col] of st) g.addColorStop(o, col); return g; };
  const glow = (cx: number, cy: number, rad: number, col: string, a: number, sy = 1) => {
    x.save(); x.translate(cx, cy); x.scale(1, sy);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, rad); g.addColorStop(0, rgba(col, a)); g.addColorStop(0.4, rgba(col, a * 0.35)); g.addColorStop(1, rgba(col, 0));
    x.fillStyle = g; x.fillRect(-rad, -rad, rad * 2, rad * 2); x.restore();
  };
  const poly = (pts: number[], fill: string | CanvasGradient) => { x.beginPath(); x.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]); x.closePath(); x.fillStyle = fill; x.fill(); };

  // Sky: last light after sunset.
  x.fillStyle = vgrad(0, HZ, [[0, '#08172A'], [0.38, '#163A58'], [0.66, '#4A5A78'], [0.84, '#B9706A'], [0.95, '#F0A066'], [1, '#FFC784']]);
  x.fillRect(0, 0, W, HZ);
  glow(760, HZ, 1100, '#FF9A5A', 0.45, 0.45);
  glow(760, HZ - 10, 260, '#FFE0A8', 0.7, 0.6);
  
  // Clouds: banks of soft puffs, lit from below.
  const cloud = (cx: number, cy: number, cw: number, ch: number, lit: number) => {
    for (let layer = 0; layer < 2; layer++) for (let i = 0; i < 46; i++) {
      const t = r() * 2 - 1, env = 1 - t * t, u = r();
      const px = cx + t * cw / 2, py = cy - u * ch * env + (layer ? ch * 0.18 : 0);
      const rad = ch * (0.25 + r() * 0.4) * (0.5 + env * 0.7);
      if (layer === 0) glow(px, py, rad * 1.6, lit > 0.5 ? '#6A5A78' : '#3A4A6C', 0.3, 0.7);
      else glow(px, Math.min(cy + 6, py + ch * 0.12), rad * 1.2, lit > 0.5 ? '#F7A47A' : '#C98A8A', 0.16 * (1 - u * 0.7), 0.55);
    }
  };
  cloud(300, 250, 700, 60, 0.2); cloud(1150, 180, 900, 50, 0.1); cloud(1800, 300, 800, 40, 0.3);
  cloud(420, 520, 520, 150, 0.7); cloud(1250, 570, 700, 90, 0.8); cloud(1750, 620, 500, 60, 0.9); cloud(800, 660, 900, 24, 1); cloud(100, 690, 500, 20, 1);

  // Towers.
  const LIGHTS = ['#FFD596', '#FFE7C2', '#FFC27A', '#BFE3F5', '#F4F1E6'];
  const tower = (tx: number, tw: number, th: number, depth: number, crown = 0) => {
    const top = HZ - th, body = depth < 0.5 ? '#5B5470' : depth < 0.8 ? '#353C58' : '#18233A';
    x.fillStyle = vgrad(top, HZ, [[0, body], [1, depth < 0.5 ? '#9A7480' : '#4A4660']]);
    const cap = crown === 1 ? [tx, HZ, tx, top + tw * 0.6, tx + tw, top, tx + tw, HZ] : crown === 2 ? [tx, HZ, tx, top + 26, tx + tw * 0.18, top + 26, tx + tw * 0.18, top + 12, tx + tw * 0.36, top + 12, tx + tw * 0.36, top, tx + tw * 0.64, top, tx + tw * 0.64, top + 12, tx + tw * 0.82, top + 12, tx + tw * 0.82, top + 26, tx + tw, top + 26, tx + tw, HZ] : crown === 4 ? [tx, HZ, tx, top + 16, tx + tw * 0.25, top, tx + tw * 0.75, top, tx + tw, top + 16, tx + tw, HZ] : crown === 3 ? [tx, HZ, tx, top + 20, tx + 8, top + 20, tx + 8, top, tx + tw - 8, top, tx + tw - 8, top + 20, tx + tw, top + 20, tx + tw, HZ] : [tx, HZ, tx, top, tx + tw, top, tx + tw, HZ];
    poly(cap, x.fillStyle);
    x.save(); x.clip();
    x.fillStyle = 'rgba(255,170,120,0.10)'; x.fillRect(tx, top - 40, tw * 0.3, th + 40);
    const col = LIGHTS[Math.floor(r() * LIGHTS.length)], dens = 0.2 + r() * 0.45;
    for (let y = top + 8; y < HZ - 6; y += 6) {
      const floor = r() < 0.25; x.fillStyle = rgba(col, (0.35 + r() * 0.5) * (0.5 + depth * 0.6));
      for (let i = tx + 3; i < tx + tw - 4; i += 5) if (floor ? r() < 0.8 : r() < dens * 0.7) x.fillRect(i, y, 3, 2.5);
    }
    x.restore();
    if (depth > 0.6 && r() < 0.5) { const lampC = r() < 0.5 ? '#7FD0FF' : '#FFD08A'; x.fillStyle = lampC; x.fillRect(tx + 2, crown === 1 || crown === 2 ? top + 24 : top, tw - 4, 2); glow(tx + tw / 2, top + 2, tw, lampC, 0.25, 0.5); }
    if (crown === 5) { x.fillStyle = 'rgba(10,16,30,0.85)'; x.fillRect(tx + tw * 0.3, top + th * 0.3, tw * 0.4, th * 0.22); x.fillStyle = '#4F8F5E'; x.fillRect(tx + tw * 0.3, top + th * 0.52 - 6, tw * 0.4, 6); }
  };
  const band = (a: number, b: number, h0: number, h1: number, depth: number, peak = 0) => {
    for (let tx = a; tx < b;) { const tw = 26 + r() * 34, m = peak ? Math.max(0, 1 - Math.abs(tx - peak) / 420) : 0.5; tower(tx, tw, h0 + (h1 - h0) * (m * 0.7 + r() * 0.4), depth, [0, 0, 1, 3, 4][Math.floor(r() * 5)]); tx += tw * (0.7 + r() * 0.6); }
  };
  band(-20, 1300, 50, 230, 0.3, 760);
  // Stepped, chamfered and sky-garden crowns after the downtown towers.
  tower(640, 50, 290, 0.7, 4); tower(712, 56, 280, 0.7, 1); tower(560, 52, 270, 0.7, 2); tower(800, 58, 250, 0.7, 5); tower(380, 48, 240, 0.6, 3);
  band(-20, 1250, 40, 190, 0.7, 700);
  glow(700, HZ, 1200, '#FFB080', 0.22, 0.16);
  band(-20, 1200, 25, 100, 1);

  // Three towers under the deck on the right.
  const mx = MX, mh = MH, q = GAP / 150;
  for (let i = 0; i < 3; i++) {
    const bx = mx + i * GAP;
    poly([bx - 18 * q, HZ, bx + 22 * q, HZ - mh, bx + 84 * q, HZ - mh, bx + 84 * q, HZ], vgrad(HZ - mh, HZ, [[0, '#2A3350'], [1, '#3C3A52']]));
    poly([bx + 84 * q, HZ, bx + 84 * q, HZ - mh, bx + 98 * q, HZ - mh + 4, bx + 98 * q, HZ], '#151D30');
    for (let y = HZ - mh + 8; y < HZ - 4; y += 5) {
      const left = bx + (22 - 40 * ((y - (HZ - mh)) / mh)) * q;
      x.fillStyle = `rgba(255,214,160,${0.3 + r() * 0.4})`;
      for (let i2 = left + 3; i2 < bx + 82 * q; i2 += 6) if (r() < 0.75) x.fillRect(i2, y, 4, 2.4);
    }
    x.fillStyle = 'rgba(255,190,140,0.12)'; poly([bx - 18 * q, HZ, bx + 22 * q, HZ - mh, bx + 36 * q, HZ - mh, bx + 10 * q, HZ], x.fillStyle);
  }
  const dy = HZ - mh;
  glow(mx + 170 * q, dy, 340, '#9FC8FF', 0.35, 0.18);
  poly([mx - 120 * q, dy - 16, mx + 420 * q, dy - 18, mx + 420 * q, dy + 4, mx - 40 * q, dy + 2, mx - 110 * q, dy - 8], '#2C3552');
  x.fillStyle = '#EAF4FF'; x.fillRect(mx - 110 * q, dy - 17, 530 * q, 3);
  x.fillStyle = '#1B2A32'; for (let i = 0; i < 50; i++) { x.beginPath(); x.arc(mx - 80 * q + r() * 490 * q, dy - 19, 3 + r() * 4, 0, 7); x.fill(); }
  poly([mx - 50 * q, HZ, mx + 10 * q, HZ - 44, mx + 420 * q, HZ - 44, mx + 470 * q, HZ], '#1A2438');
  for (let i = 0; i < 80; i++) { x.fillStyle = rgba('#FFC987', 0.3 + r() * 0.5); x.fillRect(mx + 10 * q + r() * 410 * q, HZ - 40 + r() * 34, 6, 3); }

  // Lotus halls and a lit footbridge.
  const lx = 1260;
  glow(lx, HZ - 30, 120, '#FFC8A0', 0.25, 0.6);
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.3, len = 70 - Math.abs(i) * 7;
    x.save(); x.translate(lx + i * 9, HZ); x.rotate(a);
    x.beginPath(); x.moveTo(-16, 0); x.quadraticCurveTo(-26, -len * 0.6, 6, -len); x.quadraticCurveTo(18, -len * 0.5, 16, 0); x.closePath();
    x.fillStyle = vgrad(-len, 0, [[0, '#C9B8B8'], [1, '#4A4560']]); x.fill(); x.restore();
  }
  x.strokeStyle = 'rgba(255,220,170,0.9)'; x.lineWidth = 3; x.beginPath(); x.moveTo(1080, HZ - 14);
  for (let i = 0; i <= 200; i += 4) x.lineTo(1080 + i, HZ - 18 - Math.sin(i / 14) * 5 - Math.sin(i / 200 * Math.PI) * 10); x.stroke();

  // Shore line.
  x.fillStyle = '#10192A'; x.fillRect(0, HZ - 10, W, 12);
  for (let i = 0; i < 260; i++) { x.beginPath(); x.arc(r() * W, HZ - 8, 5 + r() * 9, 0, 7); x.fill(); }
  for (let i = 0; i < 300; i++) { const px = r() * W; x.fillStyle = rgba(LIGHTS[i % 5], 0.6 + r() * 0.4); x.fillRect(px, HZ - 7, 2.5, 2.5); if (i % 9 === 0) glow(px, HZ - 6, 22, '#FFB870', 0.4); }
  x.fillStyle = '#0A1622'; x.fillRect(0, HZ, W, H - HZ);
  return c;
}

/** Static reflection used directly when WebGL is unavailable. */
function reflect(c: HTMLCanvasElement) {
  const x = c.getContext('2d')!, r = seeded(7);
  x.fillStyle = '#0E2234'; x.fillRect(0, HZ, W, H - HZ);
  for (let y = 0; y < H - HZ; y += 3) {
    const t = y / (H - HZ), src = HZ - 2 - y * 1.4, dx = (r() - 0.5) * (6 + t * 60);
    x.globalAlpha = 0.75 - t * 0.5; x.drawImage(c, 0, Math.max(0, src), W, 4, dx, HZ + y, W, 3);
  }
  x.globalAlpha = 1;
  const g = x.createLinearGradient(0, HZ, 0, H); g.addColorStop(0, 'rgba(8,20,30,0.15)'); g.addColorStop(1, 'rgba(6,14,20,0.85)');
  x.fillStyle = g; x.fillRect(0, HZ, W, H - HZ);
}

const FRAG = `precision highp float;
uniform sampler2D T; uniform float t; uniform vec4 V; varying vec2 uv;
const float HZ = ${(HZ / H).toFixed(5)};
float hs(vec2 p){ vec3 a = fract(mod(p, 256.).xyx * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.); return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 q = V.xy + vec2(uv.x, 1.-uv.y) * V.zw;
  vec3 c;
  if (q.y < HZ) {
    c = texture2D(T, q).rgb;
    float sky = smoothstep(HZ - .16, HZ - .4, q.y);
    float m = ns(vec2(q.x*3. - t*.012, q.y*7.)) * .6 + ns(vec2(q.x*8. - t*.02, q.y*16.)) * .4;
    c += sky * (m - .5) * vec3(.09, .07, .08);
    // beacon sweep from the deck
    vec2 o = vec2(${((MX + 130) / 2048).toFixed(3)}, HZ - ${(230 / 1152).toFixed(3)}); vec2 d = (q - o) * vec2(1.78, 1.);
    for (int i = 0; i < 3; i++) {
      float a = -1.9 + .45*sin(t*.21 + float(i)*2.1) + float(i)*.35;
      vec2 dir = vec2(cos(a), sin(a)); float along = dot(d, dir), off = abs(d.x*dir.y - d.y*dir.x);
      c += vec3(.35,.6,.9) * .022 * exp(-off*off/(along*along*.0012+1e-5)) * step(0., along) * exp(-along*3.);
    }
  } else {
    float d = (q.y - HZ) / (1. - HZ);
    float z = 1. / (d + .12);
    vec2 w = vec2((q.x - .5) * z * 1.6 + 8., z * 4.);
    float n1 = ns(w * vec2(1.4, 5.) + vec2(t*.12, t*.6));
    float n2 = ns(w * vec2(3.5, 11.) - vec2(t*.2, -t*.8));
    float amp = .0015 + d*.022;
    vec2 o = vec2((n1-.5)*amp*1.4, (n2-.5)*amp*1.6);
    vec2 s = vec2(q.x + o.x, HZ - (q.y-HZ)*1.35 + o.y);
    vec3 r = vec3(0.);
    for (int i = -2; i <= 2; i++) r += texture2D(T, vec2(s.x, min(HZ-.002, s.y - float(i)*amp*.7))).rgb;
    r *= .2;
    vec3 base = mix(vec3(.16,.2,.27), vec3(.02,.06,.09), pow(d, .55));
    c = mix(base, r * .95, mix(.8, .42, d));
    c += smoothstep(.6, 1.2, n1*n2*1.7) * r * .35;
  }
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 4375.85) - .5) / 255.;
  gl_FragColor = vec4(c, 1.);
}`;

export interface Backdrop { el: HTMLElement; update(dt: number): void; setActive(on: boolean): void; dispose(): void }

export function createBackdrop(still: () => boolean): Backdrop {
  const el = h('div.sr-backdrop', { 'aria-hidden': 'true' });
  const stage = h('div.sr-backdrop-stage');
  el.append(stage, h('div.sr-backdrop-grade'));
  let built = false, active = false, gl: WebGLRenderingContext | null = null, cv: HTMLCanvasElement | null = null, x;
  let uT: WebGLUniformLocation | null = null, uV: WebGLUniformLocation | null = null, time = 20, acc = 1, dirty = true;
  const onResize = () => { dirty = true; };

  const fallback = () => {
    gl = null;
    const c = paint(); reflect(c); c.className = 'sr-backdrop-img'; stage.replaceChildren(c); cv = null;
  };
  const build = () => {
    built = true;
    try {
      const tex = paint();
      cv = document.createElement('canvas');
      const g = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
      if (!g) return fallback();
      const sh = (type: number, src: string) => { const s = g.createShader(type)!; g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) ?? ''); return s; };
      const pr = g.createProgram()!;
      g.attachShader(pr, sh(g.VERTEX_SHADER, 'attribute vec2 p; varying vec2 uv; void main(){ uv = p*.5+.5; gl_Position = vec4(p,0.,1.); }'));
      g.attachShader(pr, sh(g.FRAGMENT_SHADER, FRAG.replace('precision highp float', 'precision highp float')));
      g.linkProgram(pr); if (!g.getProgramParameter(pr, g.LINK_STATUS)) throw new Error('link');
      g.useProgram(pr);
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      const loc = g.getAttribLocation(pr, 'p'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
      g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, tex);
      for (const [k, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k, v);
      uT = g.getUniformLocation(pr, 't'); uV = g.getUniformLocation(pr, 'V');
      cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fallback(); });
      addEventListener('resize', onResize);
      stage.appendChild(cv); gl = g; draw();
    } catch (e) { console.warn('[backdrop] static fallback', e); fallback(); }
  };
  const draw = () => {
    if (!gl || !cv) return;
    const w = innerWidth, hh = innerHeight, k = Math.min(1, 1440 / w);
    if (dirty) { cv.width = Math.max(2, Math.round(w * k)); cv.height = Math.max(2, Math.round(hh * k)); gl.viewport(0, 0, cv.width, cv.height); }
    const A = w / hh, B = W / H, zoom = 0.93;
    const sw = (A > B ? 1 : A / B) * zoom, sh = (A > B ? B / A : 1) * zoom;
    const cx = 0.5 + (A < 1 ? 0.12 : 0) + Math.sin(time * 0.03) * 0.03;
    gl.uniform1f(uT, time); gl.uniform4f(uV, Math.max(0, Math.min(1 - sw, cx - sw / 2)), Math.min(1 - sh, Math.max(0, 0.5 - sh / 2)), sw, sh);
    gl.drawArrays(gl.TRIANGLES, 0, 3); dirty = false;
  };
  return {
    el,
    setActive(on) {
      if (on === active) return;
      active = on; el.style.display = on ? '' : 'none';
      if (on && !built) { try { build(); } catch { /* CSS gradient remains */ } }
      if (on) acc = 1;
    },
    update(dt) {
      if (!active || !gl) return;
      const s = still();
      if (!s) time = (time + dt) % 2000;
      acc += dt;
      if (acc < (s && !dirty ? 1e9 : 1 / 30)) return;
      acc = 0; draw();
    },
    dispose() { removeEventListener('resize', onResize); gl?.getExtension('WEBGL_lose_context')?.loseContext(); gl = null; },
  };
}
