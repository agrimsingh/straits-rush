import { describe, expect, it } from 'vitest';
import { isIos, isMobileDevice, isWebKit, type NavLike } from '../core/browser';

const WK = 'AppleWebKit/605.1.15 (KHTML, like Gecko)', BL = 'AppleWebKit/537.36 (KHTML, like Gecko)';
const apple = (userAgent: string, maxTouchPoints = 5): NavLike => ({ userAgent, vendor: 'Apple Computer, Inc.', maxTouchPoints });
const chrome = (userAgent: string, platform: string, mobile = false, maxTouchPoints = 5): NavLike =>
  ({ userAgent, vendor: 'Google Inc.', maxTouchPoints, userAgentData: { mobile, platform } });
const gecko = (userAgent: string, maxTouchPoints = 5): NavLike => ({ userAgent, vendor: '', maxTouchPoints });

const MAC_SAFARI = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WK} Version/18.1 Safari/605.1.15`;
const LINUX = `Mozilla/5.0 (X11; Linux x86_64) ${BL} Chrome/131.0.0.0 Safari/537.36`;

const ios: [string, NavLike][] = [
  ['iPhone Safari', apple(`Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) ${WK} Version/18.1 Mobile/15E148 Safari/604.1`)],
  ['iPhone Chrome', apple(`Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) ${WK} CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1`)],
  ['iPhone Firefox', apple(`Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) ${WK} FxiOS/132.0 Mobile/15E148 Safari/605.1.15`)],
  ['iPhone in-app', apple(`Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) ${WK} Mobile/15E148 Instagram 350.0.0.0.0`)],
  ['iPad', apple(`Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) ${WK} Version/16.6 Mobile/15E148 Safari/604.1`)],
  ['iPadOS desktop mode', apple(MAC_SAFARI)],
  ['iPadOS desktop mode Chrome', apple(`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WK} CriOS/131 Version/11.1.1 Safari/605.1.15`)],
];

const android: [string, NavLike][] = [
  ['Android phone', chrome(`Mozilla/5.0 (Linux; Android 10; K) ${BL} Chrome/131.0.0.0 Mobile Safari/537.36`, 'Android', true)],
  ['Android tablet', chrome(`Mozilla/5.0 (Linux; Android 10; K) ${BL} Chrome/131.0.0.0 Safari/537.36`, 'Android')],
  ['Android tablet desktop mode with hints', chrome(LINUX, 'Android')],
  ['Samsung Internet', chrome(`Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) ${BL} SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36`, 'Android', true)],
  ['Android WebView', { userAgent: `Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230805.001; wv) ${BL} Version/4.0 Chrome/116.0.0.0 Mobile Safari/537.36` }],
  ['Firefox Android phone', gecko('Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0')],
  ['Firefox Android tablet', gecko('Mozilla/5.0 (Android 14; Tablet; rv:132.0) Gecko/132.0 Firefox/132.0')],
  ['Fire tablet', { userAgent: `Mozilla/5.0 (Linux; U; Android 4.4.3; KFTHWI Build/KTU84M) ${BL} Silk/44.1.81 like Chrome/44.0.2403.128 Safari/537.36` }],
  ['HarmonyOS tablet', { userAgent: `Mozilla/5.0 (Tablet; OpenHarmony 5.0) ${BL} Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1.6.1` }],
];

const desktop: [string, NavLike][] = [
  ['Windows touch laptop Chrome', chrome(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${BL} Chrome/131.0.0.0 Safari/537.36`, 'Windows', false, 10)],
  ['Windows touch laptop Edge', chrome(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${BL} Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0`, 'Windows', false, 10)],
  ['Windows touch laptop Firefox', gecko('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0', 10)],
  ['Chromebook', chrome(`Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ${BL} Chrome/131.0.0.0 Safari/537.36`, 'Chrome OS', false, 10)],
  ['Chromebook without hints', { userAgent: `Mozilla/5.0 (X11; CrOS aarch64 15359.58.0) ${BL} Chrome/114.0.0.0 Safari/537.36`, maxTouchPoints: 10 }],
  ['Mac Safari', apple(MAC_SAFARI, 0)],
  ['Mac Chrome', chrome(`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${BL} Chrome/131.0.0.0 Safari/537.36`, 'macOS', false, 0)],
  ['Mac Firefox', gecko('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:132.0) Gecko/20100101 Firefox/132.0', 0)],
  ['Linux touch laptop', chrome(LINUX, 'Linux', false, 10)],
  ['headless Chrome', { userAgent: `Mozilla/5.0 (X11; Linux x86_64) ${BL} HeadlessChrome/131.0.0.0 Safari/537.36` }],
  ['Node', { userAgent: 'Node.js/24' }],
  ['empty', {}],
];

describe('isMobileDevice', () => {
  it.each([...ios, ...android])('catches %s', (_, n) => expect(isMobileDevice(n)).toBe(true));
  it.each(desktop)('leaves %s alone', (_, n) => expect(isMobileDevice(n)).toBe(false));
  it('ignores a stray mobile hint on a desktop system', () => {
    expect(isMobileDevice(chrome(desktop[0][1].userAgent!, 'Windows', true))).toBe(false);
    expect(isMobileDevice(chrome(desktop[4][1].userAgent!, 'Chrome OS', true))).toBe(false);
  });
  it('trusts the user agent when emulation keeps desktop hints', () => {
    expect(isMobileDevice({ ...android[0][1], userAgentData: { mobile: false, platform: 'macOS' } })).toBe(true);
  });
});

describe('isIos and isWebKit', () => {
  it.each(ios)('%s is iOS WebKit', (_, n) => { expect(isIos(n)).toBe(true); expect(isWebKit(n)).toBe(true); });
  it.each([...android, ...desktop])('%s is not iOS', (_, n) => expect(isIos(n)).toBe(false));
  it('finds WebKit on the desktop', () => {
    expect(isWebKit(apple(MAC_SAFARI, 0))).toBe(true);
    expect(isWebKit({ userAgent: MAC_SAFARI })).toBe(true);
    expect(isWebKit(desktop[0][1])).toBe(false);
    expect(isWebKit(desktop[6][1])).toBe(false);
    expect(isWebKit(android[0][1])).toBe(false);
  });
});
