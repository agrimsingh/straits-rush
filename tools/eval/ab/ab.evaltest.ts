import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createImage, decodePng, encodePng } from '../lib/png';
import { assign, inside, pack, pairFiles, plan, shuffle, type Key } from './pack';
import { choice, formatReveal, parseVerdict, reveal } from './reveal';

let dir: string;
const at = (p: string) => path.join(dir, p);
const put = (p: string, d: string | Buffer) => { fs.mkdirSync(path.dirname(at(p)), { recursive: true }); fs.writeFileSync(at(p), d); };
function png(w: number, h: number, c: number, secret = 'secret-build') {
  const b = encodePng(createImage(w, h, [c, c, c, 255])), body = Buffer.from(`tEXtComment\0${secret}`), ch = Buffer.alloc(body.length + 8);
  ch.writeUInt32BE(body.length - 4); body.copy(ch, 4); ch.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return Buffer.concat([b.subarray(0, 33), ch, b.subarray(33)]);
}
const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));
const opts = () => ({ one: at('baseline'), two: at('candidate'), out: at('out'), key: at('keys/k.json'), names: ['base', 'cand'] as [string, string] });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-test-'));
  for (const n of ['north', 'south', 'east']) { put(`baseline/${n}.png`, png(64, 48, 50)); put(`candidate/${n}.png`, png(64, 48, 200)); }
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('ab pack', () => {
  it('pairs by name and stem', () => {
    const r = pairFiles(['a.png', 'b.jpg', 'c.png', 'd.txt'], ['a.png', 'b.png', 'e.mp4', 'd.md']);
    expect(r.pairs).toEqual([['a.png', 'a.png'], ['b.jpg', 'b.png']]);
    expect(r.onlyOne).toEqual(['c.png', 'd.txt']); expect(r.onlyTwo).toEqual(['e.mp4', 'd.md']);
  });
  it('writes anonymous, metadata-free pairs', () => {
    put('candidate/north.png', png(128, 96, 200));
    put('ref/north.png', png(64, 48, 120));
    let i = 0;
    const r = pack({ ...opts(), keepOrder: true, ref: at('ref'), sheet: true, coin: () => i++ % 2 === 0 });
    expect(r.key.pairs.map((p) => [p.name, p.A])).toEqual([['east.png', 'two'], ['north.png', 'one'], ['south.png', 'two']]);
    expect(JSON.parse(fs.readFileSync(at('keys/k.json'), 'utf8'))).toEqual(r.key);
    for (const f of files(at('out'))) {
      const body = fs.readFileSync(f).toString('latin1');
      for (const s of ['secret-build', 'baseline', 'candidate', 'north', 'cand']) { expect(body).not.toContain(s); expect(path.relative(at('out'), f)).not.toContain(s); }
    }
    const img = (p: string) => decodePng(fs.readFileSync(at(`out/${p}`)));
    expect(img('pair-01/A.png').data[0]).toBe(200); expect(img('pair-02/A.png').data[0]).toBe(50);
    expect(img('pair-02/B.png')).toMatchObject({ width: 64, height: 48 });
    expect(img('pair-02/ref.png').data[0]).toBe(120);
    expect(img('pair-02/sheet.png').width).toBeGreaterThan(192);
    expect(fs.readFileSync(at('out/review.md'), 'utf8')).toContain(r.key.packId);
  });
  it('flips once in consistent mode and uses real randomness by default', () => {
    const items = plan(opts()).pairs;
    let n = 0;
    const k = assign(items, true, () => n++ === 0);
    expect(n).toBe(1); expect(k.every((p) => p.A === 'two' && p.B === 'one')).toBe(true);
    const many = assign(Array(200).fill(items[0]), false), flips = many.filter((p) => p.A === 'two').length;
    expect(flips).toBeGreaterThan(40); expect(flips).toBeLessThan(160);
    expect(shuffle([1, 2, 3], () => 0).sort()).toEqual([1, 2, 3]);
  });
  it('refuses a key inside the output', () => {
    for (const key of [at('out/k.json'), at('out/deep/k.json'), `${at('x')}/../out/k.json`]) expect(() => pack({ ...opts(), key })).toThrow(/inside --out/);
    fs.mkdirSync(at('out')); fs.symlinkSync(at('out'), at('link'));
    expect(() => pack({ ...opts(), key: at('link/k.json') })).toThrow(/inside --out/);
    expect(inside(at('out-key.json'), at('out'))).toBe(false);
    expect(() => pack({ ...opts(), out: at('baseline/sub') })).toThrow(/contain/);
  });
  it('warns about leaks without writing', () => {
    put('baseline/only.png', png(8, 8, 1)); put('candidate/east.png', png(96, 48, 9));
    put('baseline/n.txt', 'from baseline'); put('candidate/n.txt', 'hello');
    const w = plan(opts()).warnings.join('\n');
    expect(w).toMatch(/unpaired .*only\.png/); expect(w).toMatch(/east\.png: mismatched size.*differ/); expect(w).toMatch(/content mentions .*baseline/);
    expect(fs.existsSync(at('out'))).toBe(false);
    expect(() => pack({ ...opts(), strict: true })).toThrow(/--strict/);
  });
  it('protects existing output and redacts text', () => {
    put('baseline/n.txt', `see ${at('baseline')}/x by Zed`); put('candidate/n.txt', 'zed');
    pack({ ...opts(), include: '*.txt', redact: ['zed'] });
    expect(fs.readFileSync(at('out/pair-01/A.txt'), 'utf8') + fs.readFileSync(at('out/pair-01/B.txt'), 'utf8')).not.toMatch(/zed|baseline/i);
    expect(() => pack(opts())).toThrow(/not empty/);
    pack({ ...opts(), force: true });
    expect(fs.existsSync(at('out/pair-04'))).toBe(true);
    expect(() => pack({ ...opts(), out: at('keys'), key: at('k2.json'), force: true })).toThrow(/refusing/);
  });
});

describe('ab reveal', () => {
  const key = (mode: Key['mode'] = 'per-pair'): Key => ({ tool: 'ab', version: 1, packId: 'abc123', created: '', mode, labels: { one: 'base', two: 'cand' }, dirs: { one: '', two: '' }, out: '',
    pairs: [
      { id: '01', name: 'p1', kind: 'image', A: 'one', B: 'two', sources: { one: '', two: '' } },
      { id: '02', name: 'p2', kind: 'image', A: 'two', B: 'one', sources: { one: '', two: '' } },
      { id: '03', name: 'p3', kind: 'image', A: 'two', B: 'one', sources: { one: '', two: '' } },
    ].map((p) => (mode === 'consistent' ? { ...p, A: 'two', B: 'one' } : p)) as Key['pairs'] });

  it('parses verdict formats', () => {
    for (const t of ['1=B,2=A,pair-03=tie', 'B,A,tie', '{"1":"B","02":"A","03":"tie"}', '{"choices":{"1":"B","2":"a","3":"draw"}}', '[{"id":"01","choice":"B"},{"id":"02","choice":"A"},{"id":"03","choice":"tie"}]', '- **Pair 1:** B\n- pair 2: A (cleaner)\n3: tie\n4. A note about something']) {
      const r = reveal(key(), parseVerdict(t));
      expect(r.tally).toEqual({ one: 0, two: 2, tie: 1, missing: 0 });
      expect(r.resultLabel).toBe('cand');
    }
    expect(choice('maybe')).toBeNull();
    expect(() => parseVerdict('1=C')).toThrow();
    expect(() => reveal(key(), parseVerdict('9=A'))).toThrow(/no pair/);
  });
  it('reads back a filled review form', () => {
    const { key: k } = pack(opts());
    const form = fs.readFileSync(at('out/review.md'), 'utf8');
    expect(() => parseVerdict(form)).toThrow(/no choices/);
    const filled = form.split('\n').map((l) => { const p = k.pairs.find((q) => l.startsWith(`| ${q.id} |`)); return p ? l.replace('|  |  |', `| ${p.A === 'two' ? 'A' : 'B'} | nice |`) : l; }).join('\n');
    expect(reveal(k, parseVerdict(filled)).tally.two).toBe(3);
    expect(() => reveal({ ...k, packId: 'other' }, parseVerdict(filled))).toThrow(/belongs/);
  });
  it('maps an overall verdict only when it is meaningful', () => {
    const r = reveal(key('consistent'), parseVerdict('# Verdict\n\n**Winner:** A (clearly sharper)\n\n1. A few fixes remain'));
    expect(r.overall?.winner).toBe('two'); expect(r.basis).toBe('overall');
    expect(formatReveal(r)).toContain('result: cand (two)');
    expect(reveal(key('consistent'), parseVerdict('winner (A/B/tie): B')).result).toBe('one');
    expect(() => reveal(key(), parseVerdict('A'))).toThrow(/per pair/);
    const single = key(); single.pairs = single.pairs.slice(0, 1);
    expect(reveal(single, parseVerdict('B')).result).toBe('two');
  });
});
