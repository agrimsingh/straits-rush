// node tools/lookdev/stretch/bake-atlas.mjs  -> public/__cursor/assets/lookdev/dress/atlas.{webp,json}
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '../../..');
const out = path.join(root, 'public/__cursor/assets/lookdev/dress');
const dishes = path.join(root, 'public/__cursor/assets/interiors/maxwell/dishes.webp');
const exe = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const b = await chromium.launch({ executablePath: exe });
const p = await b.newPage();
await p.goto('file://' + path.join(import.meta.dirname, 'atlas.html'));
const url = fs.existsSync(dishes) ? 'data:image/webp;base64,' + fs.readFileSync(dishes).toString('base64') : null;
const tenants = JSON.parse(fs.readFileSync(path.join(root, 'src/world/lookdev/stretch/dress/tenants.json'), 'utf8'));
const { rects, used } = await p.evaluate(([u, t]) => window.paint(u, t), [url, tenants]);
const data = await p.evaluate(() => window.encode());
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'atlas.webp'), Buffer.from(data.split(',')[1], 'base64'));
fs.writeFileSync(path.join(out, 'atlas.json'), JSON.stringify(rects, (_, v) => (typeof v === 'number' ? +v.toFixed(5) : v)));
console.log('atlas rows used', used);
await b.close();
