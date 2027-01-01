import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { wantsContextGuard, wantsRelease } from '../../src/app/contextLoss';
import { wantsLoadGuard } from '../../src/core/loadGuard';
import { parseParams } from '../../src/core/params';
import { QUALITY_TIERS } from '../../src/core/quality';
import { evaluationGate } from '../../src/perf/adaptive/settings';
import { drive, type DriveResult, type Io, type PageState } from '../../scripts/qa/lib/memory/flow.mjs';
import { gateResult, wantsMemory } from '../../scripts/qa/lib/memory/integrate.mjs';
import { END, ENV, locateExpr, PROBE, SCREENS, SELECTORS, STATE, TEXT } from '../../scripts/qa/lib/memory/page.mjs';
import { header, render } from '../../scripts/qa/lib/memory/report.mjs';
import {
  aggregate, budgetFor, cpuBusy, noiseWarnings, otherBrowsers, buildQuery, chromePids, combine, compare, evaluate, median, MIB, parseCli, parseConfig, parseFootprint,
  largest, parseSummaryFootprint, procField, readProc, readProcAll, resolveOptions, samplingProblem, schedule, scrubber, showPath, stats, summarize, TIERS, type Role, type Run,
} from '../../scripts/qa/lib/memory/rules.mjs';

const read = (f: string) => readFileSync(f, 'utf8');
const config = parseConfig({ budgetMiB: { low: 5000, medium: 8000, default: 9000 } });
const opts = (...argv: string[]) => resolveOptions(parseCli(argv), config);
const run = (peak: number | null, n = 1, side: Role = 'candidate', more: Partial<Run> = {}): Run => ({ side, n, peak, tier: 'medium', track: 'marina-night', ...more });
const one = [{ role: 'candidate' as Role, label: 'build' }];
const two = [{ role: 'baseline' as Role, label: 'base' }, { role: 'candidate' as Role, label: 'new' }];

describe('memory config', () => {
  it('accepts the checked-in budget for every tier', () => {
    const c = parseConfig(JSON.parse(read('scripts/qa/memory-budget.json')));
    for (const t of QUALITY_TIERS) expect(budgetFor(c.budgetMiB, t)).toBeGreaterThan(0);
    expect(TIERS).toEqual(QUALITY_TIERS);
  });
  it('takes one number or per-tier numbers', () => {
    expect(budgetFor(parseConfig({ budgetMiB: 7000 }).budgetMiB, 'high')).toBe(7000);
    expect(budgetFor(config.budgetMiB, 'low')).toBe(5000);
    expect(budgetFor(config.budgetMiB, 'ultra')).toBe(9000);
    expect(budgetFor({ low: 1 }, 'high')).toBeNull();
  });
  it('rejects nonsense', () => {
    for (const c of [null, [], { budget: 5 }, { budgetMiB: -1 }, { budgetMiB: {} }, { budgetMiB: { low: 'x' } }, { judge: 'mean' }, { runs: 0 }, { window: [1] }, { warmup: 'yes' }, { sampleMs: 2000 }]) expect(() => parseConfig(c)).toThrow();
  });
});

describe('memory options', () => {
  it('defaults to dist and the plain URL', () => {
    const o = opts();
    expect(o.sides).toEqual([{ role: 'candidate', label: 'build', kind: 'dist', target: 'dist', query: '', pinned: null }]);
    expect(o).toMatchObject({ runs: 1, warmup: true, raceSeconds: 20, budget: null, comparing: false });
  });
  it('reads both flag styles', () => {
    const o = opts('--runs', '4', '--quality=medium', '--json', 'r.json', '--warmup', '--budget=6000', '--size', '1600x900');
    expect(o).toMatchObject({ runs: 4, json: 'r.json', warmup: true, budget: 6000, window: [1600, 900] });
    expect(o.sides[0]).toMatchObject({ query: 'menu=1&loadGuard=1&quality=medium', pinned: 'medium' });
    expect(opts('--budget', 'off').budget).toBe('off');
    expect(opts('--no-warmup').warmup).toBe(false);
  });
  it('treats --compare as the baseline', () => {
    const o = opts('--dist', 'new', '--compare', 'old', '--labels', 'base,new');
    expect(o.sides.map((s) => [s.role, s.label, s.target])).toEqual([['baseline', 'base', 'old'], ['candidate', 'new', 'new']]);
    expect(o.runs).toBe(3);
    const q = opts('--compare-query', 'memsave=0');
    expect(q.sides.map((s) => [s.target, s.query])).toEqual([['dist', 'menu=1&loadGuard=1&memsave=0'], ['dist', '']]);
  });
  it('keeps params already in a URL', () => {
    expect(opts('--url', 'http://localhost:4173/?quality=low').sides[0]).toMatchObject({ kind: 'url', target: 'http://localhost:4173/', pinned: 'low' });
  });
  it('rejects bad input', () => {
    for (const a of [['--runs'], ['--runs', '0'], ['--runs', '1.5'], ['--nope'], ['dist'], ['--dist', 'a', '--url', 'http://x'], ['--url', 'x'], ['--budget', 'lots'], ['--size', 'big'], ['--warmup=1'], ['--compare', 'a', '--labels', 'x']]) expect(() => opts(...a)).toThrow();
  });
  it('alternates builds after the warm-ups', () => {
    expect(schedule(two, 2, true).map((s) => `${s.side[0]}${s.n}`)).toEqual(['b0', 'c0', 'b1', 'c1', 'b2', 'c2']);
    expect(schedule(one, 2, false).map((s) => s.n)).toEqual([1, 2]);
    expect(schedule(opts('--compare-query', 'a=1').sides, 1, true).map((s) => s.n)).toEqual([0, 1, 1]);
  });
});

describe('memory query', () => {
  it('stays empty unless something is asked for', () => {
    expect(buildQuery()).toBe('');
    expect(buildQuery({ quality: 'auto' })).toBe('');
  });
  it('keeps the menu and live-play loading', () => {
    for (const q of ['', buildQuery({ quality: 'medium' }), buildQuery({ extra: '?without=a,b&memsave=-x' }), buildQuery({ extra: 'track=river-run' })]) {
      const p = parseParams(q);
      expect(p.menu).toBe(true);
      expect(wantsLoadGuard(p)).toBe(true);
      expect(wantsContextGuard(p, false)).toBe(true);
      expect(wantsRelease(p)).toBe(true);
      expect(evaluationGate(p)).toBeNull();
    }
    expect(parseParams(buildQuery({ quality: 'high' })).quality).toBe('high');
    expect(buildQuery({ extra: 'without=a,b' })).toContain('without=a,b');
  });
  it('lets later values win and refuses params that skip play', () => {
    expect(buildQuery({ quality: 'low', extra: 'quality=high&loadGuard=0' })).toBe('menu=1&loadGuard=0&quality=low');
    for (const extra of ['manual=1', 'autoplay=1', 'menu=0', 'screen=home']) expect(() => buildQuery({ extra })).toThrow();
  });
});

describe('memory readings', () => {
  const fp = `======
Google Chrome Helper (Renderer) [4591]: 64-bit    Footprint: 5870503104 B (16384 bytes per page)
======
Shared with sleep [4267]:
Auxiliary data:
    phys_footprint: 2114432 B
Google Chrome Helper [4584]: 64-bit    Footprint: 2663702400 B (16384 bytes per page)
Summary Footprint: 8338344448 B`;
  it('parses footprint output', () => {
    expect([...parseFootprint(fp)]).toEqual([[4591, 5870503104], [4584, 2663702400]]);
    expect(parseFootprint('zsh [12]: 64-bit    Footprint: 2049 KB (16384 bytes per page)').get(12)).toBe(2049 * 1024);
    expect(parseFootprint('x [7]: 64-bit    Footprint: 1.5 GB').get(7)).toBe(1536 * MIB);
    expect(parseSummaryFootprint(fp)).toBe(8338344448);
    expect(parseSummaryFootprint('Summary Footprint: 7385 MB')).toBe(7385 * MIB);
    expect(parseSummaryFootprint('zsh [12]: 64-bit    Footprint: 2049 KB')).toBeNull();
    expect(parseFootprint("footprint: Unable to find pid for process matching '9'").size).toBe(0);
  });
  const rollup = '55d0-7ffd ---p 00000000 00:00 0  [rollup]\nRss:  2048 kB\nPss:  1024 kB\nPss_Anon:  900 kB\n';
  const status = 'Name:\tchrome\nVmRSS:\t    4096 kB\n';
  const proc = (files: Record<string, string>) => (f: string) => { if (f in files) return files[f]; throw new Error('ENOENT'); };
  it('prefers PSS and falls back to RSS', () => {
    expect(procField(rollup, 'Pss')).toBe(MIB);
    expect(procField('Pss_Anon: 5 kB', 'Pss')).toBeNull();
    const r = proc({ '/proc/1/smaps_rollup': rollup, '/proc/1/status': status, '/proc/2/status': status });
    expect(readProc(1, r)).toEqual({ bytes: MIB, method: 'pss' });
    expect(readProc(2, r)).toEqual({ bytes: 4 * MIB, method: 'rss' });
    expect(readProc(3, r)).toBeNull();
    expect(readProcAll([1, 3], r)).toEqual({ method: 'pss', bytes: new Map([[1, MIB]]) });
    expect(readProcAll([1, 2], r)).toEqual({ method: 'rss', bytes: new Map([[1, 4 * MIB], [2, 4 * MIB]]) });
  });
  it('combines the largest renderer with the GPU process', () => {
    const p = chromePids([{ id: 1, type: 'browser' }, { id: 2, type: 'GPU' }, { id: 3, type: 'renderer' }, { id: 4, type: 'renderer' }]);
    expect(p).toEqual({ gpu: 2, renderers: [3, 4] });
    expect(combine(p, new Map([[2, 300 * MIB], [3, 20 * MIB], [4, 500 * MIB]]))).toEqual({ renderer: 500, gpu: 300, total: 800, rendererPid: 4, gpuPid: 2 });
    expect(largest([3, 4, 5], new Map([[3, 1], [4, 2]]))).toBe(4);
    expect(combine(p, new Map([[2, 300 * MIB], [4, 500 * MIB]]), 750 * MIB)).toMatchObject({ renderer: 500, gpu: 300, total: 750 });
    expect(combine(p, new Map([[4, MIB]]))).toBeNull();
    expect(combine(p, new Map([[2, MIB]]))).toBeNull();
  });
});

describe('memory statistics', () => {
  const s = (t: number, phase: string, renderer: number, gpu: number) => ({ t, phase, renderer, gpu, total: renderer + gpu });
  it('takes the peak of the sum at one moment', () => {
    const r = summarize([s(0, 'menu', 100, 50), s(1, 'loading', 600, 100), s(2, 'race', 400, 400), s(4, 'race', 300, 300)]);
    expect(r).toMatchObject({ peak: 800, peakPhase: 'race', peakAt: 2, peakRenderer: 400, peakGpu: 400, maxRenderer: 600, raceAvg: 700, menu: 150, samples: 4, raceSamples: 2, maxGap: 2 });
    expect(summarize([])).toEqual({ peak: null, samples: 0 });
  });
  it('refuses too few readings', () => {
    expect(samplingProblem({ samples: 0 }, 20, 1000)).toMatch(/no memory/);
    expect(samplingProblem({ samples: 50, raceSamples: 2 }, 20, 1000)).toMatch(/only 2/);
    expect(samplingProblem({ samples: 50, raceSamples: 18 }, 20, 1000)).toBeNull();
  });
  it('computes medians, ranges and differences', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(stats([5, 1, 3])).toEqual({ n: 3, median: 3, min: 1, max: 5, range: 4 });
    const runs = [run(8000, 1, 'baseline'), run(8200, 2, 'baseline'), run(8100, 3, 'baseline'), run(9999, 0, 'baseline', { warmup: true }), run(6000, 1), run(6100, 2), run(100, 3, 'candidate', { error: 'x' })];
    const a = aggregate(runs, 'baseline'), b = aggregate(runs, 'candidate');
    expect(a).toMatchObject({ runs: 3, ok: 3 });
    expect(b).toMatchObject({ runs: 3, ok: 2 });
    expect(compare(a, b).peak).toEqual({ diff: -2050, pct: -25.3, withinNoise: false });
    expect(compare(a, aggregate([run(8000, 1), run(8100, 2)], 'candidate')).peak.withinNoise).toBe(true);
  });
});

describe('memory verdict', () => {
  const judge = (runs: Run[], more = {}) => evaluate(runs, { sides: one, budgetMiB: config.budgetMiB, ...more });
  it('passes at the budget and fails above it', () => {
    expect(judge([run(8000)]).status).toBe('pass');
    const v = judge([run(8800)]);
    expect(v.status).toBe('fail');
    expect(v.failures[0]).toEqual({ rule: 'over-budget', message: 'peak 8,800 MiB exceeds the 8,000 MiB budget for medium by 800 MiB (10%)' });
    expect(judge([run(6000, 1, 'candidate', { tier: 'low' })]).status).toBe('fail');
  });
  it('honours overrides and the choice of peak', () => {
    expect(judge([run(6000)], { budget: 1000 }).status).toBe('fail');
    expect(judge([run(60000)], { budget: 'off' }).status).toBe('pass');
    const runs = [run(7900, 1), run(7950, 2), run(8300, 3)];
    expect(judge(runs).status).toBe('pass');
    expect(judge(runs, { judge: 'max' }).status).toBe('fail');
    expect(judge([run(1)], { budgetMiB: { low: 5 } }).failures[0].rule).toBe('no-budget');
  });
  it('fails on failed runs and ignores warm-ups', () => {
    expect(judge([run(100, 1, 'candidate', { error: 'the tab crashed', kind: 'crashed' })]).failures).toEqual([{ rule: 'crashed', message: 'run 1: the tab crashed' }]);
    expect(judge([]).failures[0].rule).toBe('no-runs');
    expect(judge([run(null, 0, 'candidate', { warmup: true, error: 'down', kind: 'unreachable' })]).failures).toEqual([{ rule: 'unreachable', message: 'down' }]);
    const v = judge([run(20000, 0, 'candidate', { warmup: true }), run(100)]);
    expect(v.status).toBe('pass');
    expect(judge([run(null, 0, 'candidate', { warmup: true, error: 'x' }), run(100)]).warnings).toHaveLength(1);
  });
  it('holds only the candidate to the budget', () => {
    const v = judge([run(9000, 1, 'baseline'), run(6000)], { sides: two });
    expect(v.status).toBe('pass');
    expect(judge([run(null, 1, 'baseline', { error: 'x' }), run(6000)], { sides: two }).status).toBe('fail');
    expect(judge([run(5000, 1, 'baseline', { tier: 'low' }), run(6000)], { sides: two }).warnings[0]).toMatch(/tiers differ/);
  });
  it('prints runs, medians, ranges and the difference', () => {
    const runs = [run(8000, 1, 'baseline'), run(8200, 2, 'baseline'), run(6000, 1), run(6200, 2)];
    const summary = { baseline: aggregate(runs, 'baseline'), candidate: aggregate(runs, 'candidate') };
    const rep = { sides: two.map((s) => ({ ...s, name: s.label, query: '' })), method: 'footprint', machine: { memoryMiB: 16000 }, options: { runs: 2, sampleMs: 1000, raceSeconds: 20, window: [1280, 800], quality: 'auto' },
      runs, summary, diff: compare(summary.baseline, summary.candidate), verdict: judge(runs, { sides: two }) };
    expect(header(rep)).toContain('plain URL');
    const text = render(rep);
    for (const want of ['base run 2', '8,100', '8,000 to 8,200', '6,100', '-2,000', '-24.7%', 'new peaks 2,000 MiB (24.7%) lower than base', 'MEMORY PASS']) expect(text).toContain(want);
  });
});

describe('memory steadiness', () => {
  it('notices a busy machine', () => {
    const cpu = (user: number, idle: number) => [{ times: { user, idle } }];
    expect(cpuBusy(cpu(0, 0), cpu(25, 75))).toBe(0.25);
    expect(cpuBusy(cpu(5, 5), cpu(5, 5))).toBe(0);
    expect(otherBrowsers(' 2048 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome\n 4096 /usr/bin/node\n 1024 chrome\n')).toBe(3);
    expect(noiseWarnings({ busy: 0.1, browsersMiB: 300 })).toEqual([]);
    expect(noiseWarnings({ busy: 0.9, browsersMiB: 4000 })).toHaveLength(2);
  });
});

describe('memory output paths', () => {
  const scrub = scrubber({ root: '/Users/someone/code/game', home: '/Users/someone', tmp: '/var/folders/ab/T', extra: [['/Users/someone/builds/old', 'old']] });
  it('removes home folders', () => {
    expect(scrub('open /Users/someone/code/game/dist/a.js')).toBe('open dist/a.js');
    expect(scrub('at file:///Users/someone/x.mjs:1')).toBe('at ~/x.mjs:1');
    expect(scrub('/Users/someone/builds/old and /var/folders/ab/T/p')).toBe('old and <tmp>/p');
    expect(scrub("ENOENT '/home/other/a' C:\\Users\\other\\a /root/a")).toBe("ENOENT '~/a' ~\\a ~/a");
    expect(scrub('/__cursor/assets/home/a.bin')).toBe('/__cursor/assets/home/a.bin');
  });
  it('shortens paths', () => {
    expect(showPath('/r/game/dist', '/r/game')).toBe('dist');
    expect(showPath('/elsewhere/old', '/r/game')).toBe('old');
    expect(showPath('/elsewhere/base/dist', '/r/game')).toBe('base/dist');
  });
});

describe('memory gate stage', () => {
  it('is opt-in', () => {
    expect(wantsMemory({})).toBe(false);
    expect(wantsMemory({ asked: true, quick: true })).toBe(true);
    expect(wantsMemory({ only: ['memory'] })).toBe(true);
    expect(wantsMemory({ inGate: true })).toBe(true);
    expect(wantsMemory({ inGate: true, quick: true })).toBe(false);
    expect(wantsMemory({ inGate: true, only: ['sim'] })).toBe(false);
    expect(wantsMemory({ asked: true, skip: ['memory'] })).toBe(false);
  });
  it('maps results to findings', () => {
    const runs = [run(9000)];
    const rep = { runs, summary: { candidate: aggregate(runs, 'candidate') }, verdict: evaluate(runs, { sides: one, budgetMiB: config.budgetMiB }) };
    const r = gateResult({ code: 1, out: '' }, rep, true);
    expect(r.findings[0]).toMatchObject({ stage: 'memory', severity: 'fail', rule: 'over-budget', owner: 'perf' });
    expect(r.summary).toContain('9,000 MiB of 8,000 MiB');
    expect(gateResult({ code: 2, out: 'memory check: Chrome not found' }, null, false)).toMatchObject({ skipped: true, findings: [{ severity: 'info' }] });
    expect(gateResult({ code: 2, out: 'x' }, null, true).findings[0].severity).toBe('fail');
  });
});

/** A scripted stand-in for the game on a fake clock. */
function fakeGame(o: { screens?: string[]; notice?: string; noticeOnEnter?: boolean; preboot?: string; stuck?: string; after?: Partial<PageState>; race?: (t: number) => Partial<PageState> } = {}) {
  const screens = o.screens ?? SCREENS.path;
  let t = 0, i = 0, launched = -1, notice = o.notice, preboot = o.preboot;
  const keys: string[] = [], phases: string[] = [];
  const next = () => { if (screens[i] === o.stuck) return; if (++i >= screens.length) launched = t; };
  const io: Io = {
    now: () => t, sleep: async (ms) => { t += ms; }, log: () => {}, phase: (p) => { phases.push(p); }, record: async () => {},
    state: async () => {
      if (preboot) return { page: 1, engine: false, ready: false, notice: preboot };
      const base: PageState = { page: 1, engine: true, ready: t > 1000, menus: true, tier: 'medium', notice };
      if (launched < 0) return { ...base, screen: screens[i] };
      const d = (t - launched) / 1000;
      if (d < 5) return { ...base, screen: 'loading' };
      if (o.after) return { ...base, ...o.after };
      const sim = Math.max(0, d - 8);
      return { ...base, screen: null, track: 'marina-night', phase: d < 8 ? 'countdown' : 'racing', simT: sim, dist: sim * 20, ...o.race?.(sim) };
    },
    key: async (k, type) => {
      keys.push(type ? `${k}:${type}` : k);
      if (k !== 'Enter') return;
      if (preboot) preboot = undefined;
      else if (notice && o.noticeOnEnter !== false) notice = undefined;
      else if (launched < 0) next();
    },
    click: async (w) => { if (!w.selector) return false; keys.push(`click ${w.selector}`); next(); return true; },
  };
  const go = (menuSeconds = 0, out?: Partial<DriveResult>) => drive(io, { timeouts: { boot: 30, menu: 60, load: 30, countdown: 20 }, raceSeconds: 10, menuSeconds }, out);
  return { go, keys, phases };
}

describe('memory player path', () => {
  it('walks every screen and drives', async () => {
    const g = fakeGame();
    const r = await g.go();
    expect(r).toMatchObject({ path: SCREENS.path, extra: [], warnings: [], track: 'marina-night', tier: 'medium' });
    expect(g.phases).toEqual(['boot', 'menu', 'loading', 'countdown', 'race']);
    expect(g.keys).toContain(`click ${SELECTORS.click.event}`);
    expect(g.keys.at(-1)).toBe('ArrowUp:up');
    expect((await fakeGame().go(20)).menuS).toBeGreaterThanOrEqual(20);
  });
  it('presses Enter through unexpected screens and notices', async () => {
    const screens = ['title', 'lowmem', 'home', 'driver', 'kart', 'event', 'assist'];
    expect(await fakeGame({ screens }).go()).toMatchObject({ path: screens, extra: ['lowmem'] });
    expect((await fakeGame({ notice: 'Heads up' }).go()).extra).toEqual(['Heads up']);
    expect((await fakeGame({ preboot: 'Continue anyway' }).go()).extra).toEqual(['Continue anyway']);
    expect((await fakeGame({ notice: 'Banner', noticeOnEnter: false }).go()).warnings).toEqual(["notice 'Banner' stayed open"]);
  });
  it('fails when the race is not reached', async () => {
    await expect(fakeGame({ stuck: 'kart' }).go()).rejects.toMatchObject({ kind: 'menu-stuck' });
    await expect(fakeGame({ after: { screen: 'home' } }).go()).rejects.toMatchObject({ kind: 'no-race' });
    await expect(fakeGame({ after: { screen: 'loading' } }).go()).rejects.toMatchObject({ kind: 'no-race' });
    await expect(fakeGame({ after: { track: 'x', phase: 'countdown' } }).go()).rejects.toMatchObject({ kind: 'no-race' });
  });
  it('fails when the race breaks', async () => {
    const broken = (s: Partial<PageState>) => fakeGame({ race: (t) => (t > 3 ? s : {}) }).go();
    await expect(broken({ lost: 1 })).rejects.toMatchObject({ kind: 'context-lost', message: 'WebGL context lost' });
    const out: Partial<DriveResult> = { path: [], extra: [], warnings: [] };
    await expect(fakeGame({ after: { lost: 1, lostWhy: 'reset' } }).go(0, out)).rejects.toThrow('WebGL context lost: reset');
    expect(out).toMatchObject({ tier: 'medium', contextLost: 'reset', path: SCREENS.path });
    await expect(broken({ page: 2 })).rejects.toMatchObject({ kind: 'reloaded' });
    await expect(broken({ loadError: 'gone' })).rejects.toMatchObject({ kind: 'load-error' });
    await expect(broken({ track: null, screen: 'home' })).rejects.toMatchObject({ kind: 'left-race' });
    await expect(fakeGame({ race: () => ({ simT: 0 }) }).go()).rejects.toMatchObject({ kind: 'no-race' });
  });
  it('matches the game and leaves WebGL alone', () => {
    // If one of these fails, update scripts/qa/lib/memory/page.mjs.
    const defs = read('src/ui/redesign/impact.screen.ts') + read('src/ui/redesign/event-assist.screen.ts');
    for (const id of [...SCREENS.path, SCREENS.loading]) expect(defs).toContain(`'${id}'`);
    expect(read('src/ui/redesign/driver.ts')).toContain('dataset.zone');
    expect(read('src/ui/redesign/event.ts')).toContain(SELECTORS.click.event.slice(1));
    expect(read('src/app/loadError.ts')).toContain(TEXT.passingError);
    expect(read('src/app/loadError.ts')).toContain(SELECTORS.loadError.slice(1, -1));
    expect(read('src/ui/core/flow.ts')).toContain(TEXT.launchFailed);
    for (const src of [PROBE, STATE, ENV, END, locateExpr({})]) expect(() => new Function(src)).not.toThrow();
    expect(PROBE).not.toMatch(/WebGL|getContext/);
  });
});
