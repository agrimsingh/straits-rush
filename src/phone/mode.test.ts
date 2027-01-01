import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isPhone, wantsPhone } from './mode';

const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1', maxTouchPoints: 5 };
const android = { userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36', maxTouchPoints: 5 };
const mac = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15', maxTouchPoints: 0 };

describe('wantsPhone', () => {
  it('picks the phone version on phones only', () => {
    expect(wantsPhone({ nav: iphone })).toBe(true);
    expect(wantsPhone({ nav: android, search: '?utm_source=x' })).toBe(true);
    expect(wantsPhone({ nav: mac })).toBe(false);
  });
  it('obeys the flag', () => {
    expect(wantsPhone({ nav: mac, search: '?mobile=1' })).toBe(true);
    expect(wantsPhone({ nav: iphone, search: '?mobile=0' })).toBe(false);
    expect(wantsPhone({ nav: iphone, search: '?mobile=play' })).toBe(false);
  });
  it('leaves tool routes alone', () => {
    expect(wantsPhone({ nav: iphone, search: '?capture=1' })).toBe(false);
    expect(wantsPhone({ nav: iphone, search: '?capture=1&mobile=1' })).toBe(true);
    expect(isPhone()).toBe(false);
  });
});

it('keeps the engine behind the entry', () => {
  const html = readFileSync('index.html', 'utf8'), entry = readFileSync('src/app/entry.ts', 'utf8');
  expect(html).toContain('src="/src/app/entry.ts"');
  expect(entry).not.toMatch(/^import .*['"]\.\/main['"]/m);
});
