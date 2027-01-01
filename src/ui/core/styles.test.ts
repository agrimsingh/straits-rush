import { readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { expect, it } from 'vitest';

const UI = 'src/ui';
/** Loaded with their own chunks when first opened. */
const ON_DEMAND = ['map/map.css', 'map/rewards.css', 'map/roam.css'];

const read = (f: string) => readFileSync(join(UI, f), 'utf8');
const order = [...read('core/styles.ts').matchAll(/^import '([^']+\.css)';/gm)].map((m) => posix.join('core', m[1]));
const sheets = (readdirSync(UI, { recursive: true }) as string[]).map((f) => f.split('\\').join('/')).filter((f) => f.endsWith('.css'));

it('lists every stylesheet the UI loads up front, once', () => {
  const want = sheets.filter((f) => !ON_DEMAND.includes(f)).sort();
  expect([...order].sort(), 'Add new stylesheets to src/ui/core/styles.ts').toEqual(want);
});

it('keeps shared styles ahead of the screens that refine them', () => {
  const before = (a: string, b: string) => { expect(order.indexOf(a)).toBeGreaterThanOrEqual(0); expect(order.indexOf(a), `${a} before ${b}`).toBeLessThan(order.indexOf(b)); };
  before('brand/theme.css', 'redesign/impact.css');
  before('redesign/impact.css', 'redesign/system/system.css');
  before('system/system.css', 'redesign/system/system.css');
  for (const s of ['event', 'driver', 'home', 'loading', 'results/results', 'system/toasts']) before('redesign/impact.css', `redesign/${s}.css`);
  before('redesign/system/system.css', 'menus/menus.css');
});

it('loads the list before any other discovered module', () => {
  const first = /import\.meta\.glob[^(]*\(([^,)]*)/.exec(read('core/content.ts'));
  expect(first?.[1]).toBe("'./styles.ts'");
});
