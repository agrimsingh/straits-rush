import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { controlGroups, driveRows, extraRow, keyLabel } from './bindings';
import { cleanTitle, creditGroups, inline, linkLabel, parseMarkdown, plain, safeHref } from './markdown';
import { declares } from './support';

describe('credits markdown', () => {
  it('parses the supported blocks', () => {
    const b = parseMarkdown('# T\n\nHello **there** `x`\n\n- a\n  - b\n- c\n\n3. d\n\n| A | B |\n|---|--:|\n| 1 | 2 |\n\n```\ncode\n```');
    expect(b.map((x) => x.t)).toEqual(['h', 'p', 'list', 'list', 'table', 'pre']);
    const l = b[2] as any;
    expect(l.items).toHaveLength(2);
    expect(l.items[0].kids[0].t).toBe('list');
    expect((b[3] as any).start).toBe(3);
    expect((b[4] as any).align).toEqual(['', 'right']);
  });
  it('keeps only safe links', () => {
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('data:text/html,x')).toBeNull();
    expect(safeHref('//evil.test')).toBeNull();
    expect(inline('[x](javascript:alert(1))').some((n) => n.t === 'a')).toBe(false);
    expect(plain(inline('<img src=x onerror=1>'))).toBe('<img src=x onerror=1>');
    const [a] = inline('[Wiki](https://en.wikipedia.org/wiki/A_(b))') as any[];
    expect(a.href).toBe('https://en.wikipedia.org/wiki/A_(b)');
  });
  it('labels bare links briefly', () => {
    expect(linkLabel('https://data.gov.sg/datasets/d_17f5382f26140b1fdae0ba2ef6239d2f/view')).toBe('data.gov.sg');
    expect(linkLabel('https://example.org/' + 'a'.repeat(300)).length).toBeLessThan(60);
    expect(plain(inline('Licence: CC0 1.0 (https://github.com/a/b/blob/main/LICENSE).'))).toBe('Licence: CC0 1.0.');
    expect(plain(inline('snake_case_name and 2 * 3 * 4'))).toBe('snake_case_name and 2 * 3 * 4');
  });
  it('tolerates empty, odd and huge input', () => {
    expect(creditGroups([])).toEqual([]);
    expect(creditGroups([{ path: '/attribution/a.md', text: '' }, { path: '/attribution/b.md', text: '# Only title\n<!-- c -->' }])).toEqual([]);
    const t = performance.now();
    parseMarkdown('['.repeat(20000) + '*a '.repeat(5000) + '`'.repeat(50));
    const g = creditGroups([{ path: 'big.md', text: Array.from({ length: 20000 }, (_, i) => `- item ${i} https://example.org/${i}`).join('\n') }]);
    expect(g[0].blocks.length).toBe(500);
    expect(performance.now() - t).toBeLessThan(5000);
  });
  it('reads every attribution file in the repo', () => {
    const files = readdirSync('attribution').filter((f) => f.endsWith('.md')).map((f) => ({ path: f, text: readFileSync(`attribution/${f}`, 'utf8') }));
    for (const g of creditGroups(files)) expect(g.title).toBeTruthy();
    expect(cleanTitle('Attribution: buildings')).toBe('Buildings');
  });
});

describe('controls reference', () => {
  it('merges live, fallback and contributed controls', () => {
    expect(keyLabel('KeyQ')).toBe('Q');
    const rows = driveRows({ actions: [{ action: 'drift', keys: ['KeyJ'], pad: [0] }, { action: 'drift', keys: ['KeyK'], pad: [], when: 'drive' }, { action: 'toggleDebug', keys: ['F1'], pad: [] }] }, 'playstation');
    expect(rows.map((r) => r.id)).toEqual(['drift', 'pause']);
    expect(rows[0].keys.flat().map((c) => c.label)).toEqual(['J', 'K']);
    expect(rows[0].pad[0][0].label).toBe('✕');
    const g = controlGroups({ explore: true, map: true, extra: [{ action: 'drift', label: 'Slide', keys: ['Space'] }, { action: 'bell', label: 'Ring bell', keys: ['KeyB'], pad: 'Y', group: 'Boat' }] });
    expect(g.map((x) => x.name)).toEqual(['Driving', 'Free roam', 'On foot', 'Aerial camera', 'Boat']);
    expect(g[0].rows.find((r) => r.id === 'drift')!.label).toBe('Slide');
    expect(extraRow({ action: 'x', label: 'X', keys: [], pad: 'Hold LB / LT' })).toMatchObject({ padHold: 'Hold', pad: [[{ pad: 4 }], [{ pad: 6 }]] });
  });
  it('accepts declared support', () => {
    expect(declares(['autoItems'], 'autoItems')).toBe(true);
    expect(declares({ a: true }, 'b')).toBe(false);
    expect(declares(undefined, 'a')).toBe(false);
  });
});
