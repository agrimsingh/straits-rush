// Contact sheets of baked motion clips on a baked character set. Needs the character runtime's preview stage.
// node tools/characters/motion/cast.mjs --url http://127.0.0.1:5175 --set cast --out out/cast [--chars a,b] [--clips walk@0.1,eat@0.25] [--cam x,y,z,tx,ty,tz,fov]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser } from '../../../scripts/qa/lib/browser.mjs';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), set = arg('set', 'cast'), out = arg('out', 'out/cast');
const clips = arg('clips', 'stand1@0.2,stand3@0.2,stand5@0.2,stand7@0.2,standHip@0.2,phone@0.3,talk@0.3,walk@0.05,run@0.1,cheer@0.3,sit3@0.3,sit4@0.3,eat@0.24,eat4@0.4,eat5@0.3,eat6@0.3,eat7@0.3,work@0.2,work2@0.3,hold@0.3').split(',');
const turn = Number(arg('turn', '0.6')), name = arg('name', 'cast'), cam = arg('cam') ? arg('cam').split(',').map(Number) : null;
mkdirSync(out, { recursive: true });

const browser = await launchBrowser(process.cwd(), { args: ['--disable-gpu-watchdog'] });
try {
  const p = await browser.newPage({ viewport: { width: 640, height: 800 }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  await p.goto(`${base}/?sandbox=characters&set=${set}&manual=1&hud=0&water=0&view=body&time=15.5&weather=clear`);
  await p.waitForFunction(() => (window.ready && window.__charPreview) || window.__game?.getState().errors.length, null, { timeout: 180000 });
  const all = await p.evaluate(() => { window.__game.setHud(false); for (let i = 0; i < 10; i++) window.__game.step(1 / 30); return window.__charPreview.chars; });
  for (const c of arg('chars') ? arg('chars').split(',') : all) {
    const url = await p.evaluate(({ c, clips, turn, cam }) => {
      const cols = Math.min(5, clips.length), w = 320, h = 400, s = document.createElement('canvas');
      s.width = cols * w; s.height = Math.ceil(clips.length / cols) * h;
      const x = s.getContext('2d'), g = window.__game, pv = window.__charPreview, orig = pv.hook.adjust;
      clips.forEach((spec, i) => {
        const [clip, u = '0.3'] = spec.split('@'), gait = ['walk', 'run', 'stairsUp', 'stairsDown'].includes(clip);
        pv.hook.adjust = (f, bank) => {
          orig(f, bank);
          const k = bank.clips[clip];
          if (gait || !k) return;
          f.inst[f.at + 8] = Number(u) * (k.once ? k.frames - 1 : k.frames);
          f.inst[f.at + 9] = k.start + (k.seat ? ((0.45 / f.look.scale - 0.3) / 0.48) * (k.levels - 1) : 0);
          f.inst[f.at + 10] = k.levels; f.inst[f.at + 11] = 1; f.prop = k.prop;
          for (let j = 30; j < 36; j++) f.inst[f.at + j] = 0;
        };
        const seated = /^(sit|eat|drink\d?$)/.test(clip);
        pv.show({ char: c, view: 'body', clip: gait ? clip : seated ? 'sit' : 'stand', turn, cam: cam ?? [0, seated ? 1.2 : 1.15, 4.4, 0, seated ? 0.75 : 0.95, 0, 30] });
        if (gait) { pv.buffer.travel[0] += Number(u); g.step(1 / 30); }
        g.render(2);
        const X = (i % cols) * w, Y = Math.floor(i / cols) * h;
        x.drawImage(g.renderer.domElement, X, Y, w - 1, h - 1);
        x.fillStyle = '#000a'; x.fillRect(X, Y + h - 24, w - 1, 23); x.fillStyle = '#fff'; x.font = '15px sans-serif'; x.fillText(`${c} ${spec}`, X + 6, Y + h - 7);
      });
      pv.hook.adjust = orig;
      return s.toDataURL('image/jpeg', 0.9);
    }, { c, clips, turn, cam });
    const f = join(out, `${name}-${c}.jpg`);
    writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'));
    console.log(f);
  }
} finally { await browser.close(); }
