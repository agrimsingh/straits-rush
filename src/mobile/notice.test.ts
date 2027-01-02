import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { shareLink, wantsMobileNotice, type NoticeEnv } from './notice';

const phone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', maxTouchPoints: 5, webdriver: false };
const desk = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', maxTouchPoints: 10, webdriver: false };
const wants = (search = '', env: NoticeEnv = {}) => wantsMobileNotice({ search, pathname: '/', nav: phone, capture: false, ...env });

describe('wantsMobileNotice', () => {
  it('shows on phones in normal play only', () => {
    for (const q of ['', '?menu=1', '?track=marina', '?quality=low', '?utm_source=x', '?mobile=other']) expect(wants(q), q).toBe(true);
    expect(wants('', { nav: desk })).toBe(false);
  });
  it('honours ?mobile=play and ?mobile=notice', () => {
    expect(wants('?mobile=play')).toBe(false);
    expect(wants('?menu=1&mobile=PLAY')).toBe(false);
    expect(wants('?mobile=notice', { nav: desk })).toBe(true);
    expect(wants('?mobile=notice&capture=1', { nav: { ...desk, webdriver: true }, capture: true })).toBe(true);
  });
  it('stays off in automated runs', () => {
    expect(wants('', { nav: { ...phone, webdriver: true } })).toBe(false);
    expect(wants('', { nav: { userAgent: 'Mozilla/5.0 (Linux; Android 10; K) HeadlessChrome/131.0 Mobile Safari/537.36' } })).toBe(false);
    expect(wants('', { capture: true })).toBe(false);
  });
  it('stays off in capture, benchmark and tool sessions', () => {
    const qs = ['manual=1', 'capture=1', 'cam=0,1,2,3,4,5', 'lat=1.28&lon=103.86', 'view=x', 'sandbox=x', 'scene=x', 'mode=sandbox', 'mode=spectate',
      'perf=bench', 'perf=1', 'standalone=x', 'hud=0', 'quality=cinematic', 'cinematic=1', 'only=ui', 'without=ui'];
    for (const q of qs) {
      expect(wants(q), q).toBe(false);
    }
    expect(wants('', { pathname: '/sandbox/x' })).toBe(false);
  });
});

it('copies the link without the mobile flag', () => {
  expect(shareLink('https://example.com/')).toBe('https://example.com/');
  expect(shareLink('https://example.com/?mobile=notice')).toBe('https://example.com/');
  expect(shareLink('https://example.com/?track=a&mobile=notice')).toBe('https://example.com/?track=a');
});

it('keeps the engine behind the entry', () => {
  const html = readFileSync('index.html', 'utf8'), entry = readFileSync('src/app/entry.ts', 'utf8');
  expect(html).toContain('src="/src/app/entry.ts"');
  expect(html).not.toContain('/src/app/main.ts');
  expect(entry).toMatch(/if \(!showMobileNotice\(\)\)/);
  expect(entry).not.toMatch(/^import .*['"]\.\/main['"]/m);
});
