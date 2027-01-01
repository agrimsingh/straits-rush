import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { readPrevious } from './previous';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-prev-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const good = JSON.stringify({ commit: 'abc', routes: [{ id: 'a', est: { p50: 10, p95: 12 } }, { id: 'b', error: 'lost' }] });
function read(body?: string) {
  const f = path.join(dir, 'r.json'), said: string[] = [];
  fs.rmSync(f, { force: true });
  if (body !== undefined) fs.writeFileSync(f, body);
  return { prev: readPrevious(f, (m) => said.push(m)), said };
}

describe('benchmark comparison file', () => {
  it('reads an earlier result', () => {
    const r = read(good);
    expect(r.prev?.commit).toBe('abc');
    expect(r.said).toEqual([]);
  });
  it('stays quiet when none was asked for', () => {
    expect(readPrevious(undefined, () => { throw new Error('warned'); })).toBeNull();
  });
  it.each([['missing', undefined], ['cut short', good.slice(0, 30)], ['without routes', '{}'], ['null', 'null'], ['with a bare route', '{"routes":[{"id":"a"}]}']])('warns and goes on when %s', (_, body) => {
    const r = read(body);
    expect(r.prev).toBeNull();
    expect(r.said).toHaveLength(1);
    expect(r.said[0]).toContain('warning');
  });
});
