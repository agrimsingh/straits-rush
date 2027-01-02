import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setMemSave } from '../flags';
import { pretrimKtx } from './trim';

describe('pretrimKtx', () => {
  beforeEach(() => setMemSave(false));
  afterEach(() => setMemSave(false));
  const file = () => {
    const b = new ArrayBuffer(256), d = new DataView(b), u = new Uint8Array(b);
    d.setUint32(0, 0xab4b5458); d.setUint32(20, 16, true); d.setUint32(24, 16, true); d.setUint32(36, 1, true); d.setUint32(40, 3, true);
    d.setUint32(48, 152, true); d.setUint32(52, 8, true);
    [[0, 208, 32], [1, 192, 16], [2, 176, 8]].forEach(([i, o, n]) => { d.setUint32(80 + i * 24, o, true); d.setUint32(88 + i * 24, n, true); u.fill(i + 1, o, o + n); });
    return b;
  };
  it('cuts leading levels', () => {
    const b = file();
    expect(pretrimKtx(b, 8)).toBe(b);
    setMemSave(true);
    const t = pretrimKtx(b, 8), d = new DataView(t);
    expect([d.getUint32(20, true), d.getUint32(40, true)]).toEqual([8, 2]);
    expect(new Uint8Array(t)[d.getUint32(80, true)]).toBe(2);
    expect(pretrimKtx(b, 16)).toBe(b);
  });
});
