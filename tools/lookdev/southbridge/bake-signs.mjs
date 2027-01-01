// node tools/lookdev/southbridge/bake-signs.mjs  -> public/__cursor/assets/lookdev/southbridge/signs.{webp,json}
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '../../..');
const out = path.join(root, 'public/__cursor/assets/lookdev/southbridge');
const exe = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const tenants = JSON.parse(fs.readFileSync(path.join(root, 'src/world/lookdev/stretches/southbridge/tenants.json'), 'utf8'));

function paint(tenants) {
  const W = 2048, H = 2048, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d'), rects = {};
  let seed = 7; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ZH = '"Songti SC","STSong","Kaiti SC","PingFang SC",serif', ZHS = '"PingFang SC","Heiti SC",sans-serif';
  const SERIF = 'Georgia,"Times New Roman",serif', SANS = '"Avenir Next","Helvetica Neue",Arial,sans-serif', COND = '"DIN Condensed","Avenir Next Condensed",Impact,sans-serif';
  let cx = 0, cy = 0, rowH = 0; const PAD = 8;
  const cell = (group, w, h, draw) => {
    if (cx + w + PAD > W) { cx = 0; cy += rowH + PAD; rowH = 0; }
    if (cy + h > H) throw new Error('atlas full at ' + group);
    x.save(); x.translate(cx, cy); x.beginPath(); x.rect(0, 0, w, h); x.clip(); draw(w, h); x.restore();
    (rects[group] ||= []).push([(cx + 2) / W, 1 - (cy + h - 2) / H, (cx + w - 2) / W, 1 - (cy + 2) / H]);
    cx += w + PAD; rowH = Math.max(rowH, h);
  };
  const text = (t, px, py, size, font, col, maxW, weight = 700, sp = 0) => {
    x.font = `${weight} ${size}px ${font}`; x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle';
    if ('letterSpacing' in x) x.letterSpacing = sp + 'px';
    x.fillText(t, px, py, maxW);
  };
  const fill = (w, h, c) => { x.fillStyle = c; x.fillRect(0, 0, w, h); };
  const grain = (w, h) => { for (let i = 0; i < (w * h) / 500; i++) { x.fillStyle = R() < 0.5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.03)'; x.fillRect(R() * w, R() * h, 2 + R() * 20, 1 + R() * 2); } };
  const latin = (t) => /^[\x00-\xff·]+$/.test(t);
  for (const t of tenants) if (t.sign) cell('sign-' + t.a, 400, 88, (w, h) => {
    const [zh, en, bg, fg] = t.sign; fill(w, h, bg);
    if (!zh) text(en, w / 2, h / 2 + 3, 50, en.length > 16 ? COND : /[a-z]/.test(en) ? SERIF : SANS, fg, w - 36, 800, 1);
    else if (zh.length <= 3) { text(zh, 100, h / 2 + 2, 62, ZHS, fg, 160, 800); x.fillStyle = fg; x.fillRect(192, 18, 3, h - 36); text(en, 296, h / 2 + 3, 40, latin(en) ? COND : ZHS, fg, 180); }
    else { text(zh, w / 2, h * 0.38, 46, ZH, fg, w - 40, 900, 6); text(en, w / 2, h * 0.81, 20, SANS, fg, w - 40, 700, 2); }
    grain(w, h);
  });
  cell('mosque', 800, 100, (w, h) => { fill(w, h, '#e8ece4'); x.strokeStyle = '#5a7a5a'; x.lineWidth = 6; x.strokeRect(6, 6, w - 12, h - 12); text('JAMAE (CHULIA) MOSQUE', w / 2, h / 2 + 3, 54, SERIF, '#1e2a20', w - 60); });
  for (const t of tenants) if (t.blade) cell('blade-' + t.a, 96, 288, (w, h) => {
    const [s, bg, fg] = t.blade; fill(w, h, bg);
    if (latin(s)) { x.save(); x.translate(w / 2, h / 2); x.rotate(Math.PI / 2); text(s, 0, 3, 52, SANS, fg, h - 30, 800, 3); x.restore(); }
    else { const cs = [...s], st = Math.min((h - 20) / cs.length, 90), y0 = (h - st * cs.length) / 2 + st / 2; cs.forEach((c, i) => text(c, w / 2, y0 + i * st, Math.min(st * 0.86, 72), ZH, fg, 80, 900)); }
    grain(w, h);
  });
  for (const t of tenants) if (t.round) cell('round-' + t.a, 128, 128, (w, h) => {
    const [s, bg, fg] = t.round; fill(w, h, bg); x.strokeStyle = fg; x.lineWidth = 6; x.beginPath(); x.arc(64, 64, 54, 0, 7); x.stroke();
    text(s || 'W', 64, 67, 60, s ? ZH : SANS, fg, 90, 900);
  });
  for (const t of ['South Bridge Rd', 'Cross St', 'Mosque St', 'Pagoda St', 'Temple St', 'Smith St', 'Mohamed Ali Ln']) cell('street', 240, 64, (w, h) => {
    fill(w, h, '#0f6a3c'); x.strokeStyle = '#fff'; x.lineWidth = 3; x.strokeRect(5, 5, w - 10, h - 10); text(t, w / 2, h / 2 + 2, 30, SANS, '#fff', w - 28, 600);
  });
  cell('bus', 96, 288, (w, h) => {
    fill(w, h, '#1c2a44'); x.fillStyle = '#c8302a'; x.fillRect(0, 0, w, 60); text('05189', w / 2, 32, 28, SANS, '#fff', 84, 800);
    ['61', '166', '197'].forEach((n, i) => { x.fillStyle = '#f0f0f0'; x.fillRect(10, 80 + i * 64, w - 20, 52); text(n, w / 2, 108 + i * 64, 36, SANS, '#1c2a44', 70, 800); });
  });
  cell('noentry', 128, 128, (w, h) => { fill(w, h, '#c8202a'); x.fillStyle = '#fff'; x.fillRect(22, 52, 84, 24); });
  cell('oneway', 128, 128, (w, h) => { fill(w, h, '#1a5ab0'); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(104, 64); x.lineTo(64, 28); x.lineTo(64, 52); x.lineTo(26, 52); x.lineTo(26, 76); x.lineTo(64, 76); x.lineTo(64, 100); x.fill(); });
  cell('chev', 64, 192, (w, h) => { fill(w, h, '#e8b818'); x.fillStyle = '#141414'; for (let i = 0; i < 3; i++) { const y = 20 + i * 60; x.beginPath(); x.moveTo(14, y); x.lineTo(30, y); x.lineTo(52, y + 20); x.lineTo(30, y + 40); x.lineTo(14, y + 40); x.lineTo(36, y + 20); x.fill(); } });
  return { rects, used: cy + rowH, data: cv.toDataURL('image/webp', 0.9) };
}

const b = await chromium.launch({ executablePath: exe });
const p = await b.newPage();
const { rects, used, data } = await p.evaluate(paint, tenants);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'signs.webp'), Buffer.from(data.split(',')[1], 'base64'));
fs.writeFileSync(path.join(out, 'signs.json'), JSON.stringify(rects, (_, v) => (typeof v === 'number' ? +v.toFixed(5) : v)));
console.log('rows used', used);
await b.close();
