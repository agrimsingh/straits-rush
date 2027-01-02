export const MIB: number;
export const TIERS: string[];
export const EXIT: { pass: number; fail: number; error: number };
export class UsageError extends Error {}

export interface Config {
  provisional: boolean; budgetMiB: Record<string, number>; judge: 'median' | 'max'; quality: string; runs: number; compareRuns: number; warmup: boolean; warmupSeconds: number;
  menuSeconds: number; raceSeconds: number; window: number[]; sampleMs: number; cooldownSeconds: number; timeouts: Record<'boot' | 'menu' | 'load' | 'countdown', number>; inGate: boolean;
}
export type Role = 'baseline' | 'candidate';
export interface Side { role: Role; label: string; kind: 'url' | 'dist'; target: string; query: string; pinned: string | null }
export interface Options {
  sides: Side[]; comparing: boolean; quality: string; judge: 'median' | 'max'; window: number[]; budget: number | 'off' | null; runs: number; warmup: boolean; warmupSeconds: number;
  menuSeconds: number; raceSeconds: number; skip: number; headless: boolean | null; allowSoftware: boolean; gc: boolean; quiet: boolean; build: boolean; json: string | null;
  chrome: string | null; chromeArgs: string[]; sampleMs: number; cooldownSeconds: number; timeouts: Config['timeouts'];
}
export interface Sample { t: number; phase: string; renderer: number; gpu: number; total: number }
export interface Run { side: Role; n: number; warmup?: boolean; peak?: number | null; tier?: string; track?: string; error?: string; kind?: string; warnings?: string[]; method?: string; [k: string]: unknown }
export interface Stats { n: number; median: number; min: number; max: number; range: number }
export interface Aggregate { runs: number; ok: number; tiers: string[]; tracks: string[]; metrics: Record<string, Stats> }
export interface Verdict { status: 'pass' | 'fail'; failures: { rule: string; message: string }[]; warnings: string[]; judged: { tier: string; what: string; value: number; budget: number; pass: boolean }[] }
type Reader = (path: string) => string;

export function parseConfig(raw: unknown): Config;
export function budgetFor(b: Record<string, number>, tier: string): number | null;
export function parseCli(argv: string[]): Record<string, string | true>;
export function buildQuery(o?: { quality?: string; extra?: string; inherited?: string }): string;
export function pinnedTier(q: string): string | null;
export function resolveOptions(cli: Record<string, string | true>, c: Config, defaultDist?: string): Options;
export function schedule(sides: { role: Role; target?: string }[], runs: number, warmup: boolean): { side: Role; n: number; warmup: boolean }[];
export function parseFootprint(text: string): Map<number, number>;
export function procField(text: string, key: string): number | null;
export function readProc(pid: number, read: Reader, method?: string): { bytes: number; method: string } | null;
export function readProcAll(pids: number[], read: Reader, method?: string): { method: string; bytes: Map<number, number> };
export function chromePids(info: { id: number; type: string }[]): { gpu: number | null; renderers: number[] };
export function parseSummaryFootprint(text: string): number | null;
export function largest(pids: number[], bytes: Map<number, number>): number | null;
export function combine(p: { gpu: number | null; renderers: number[] }, bytes: Map<number, number>, shared?: number | null): { renderer: number; gpu: number; total: number; rendererPid: number; gpuPid: number } | null;
export function median(xs: number[]): number | null;
export function stats(xs: number[]): Stats | null;
export function summarize(s: Sample[]): { peak: number | null; peakPhase?: string; peakAt?: number; peakRenderer?: number; peakGpu?: number; maxRenderer?: number; maxGpu?: number; raceAvg?: number | null; menu?: number | null; phases?: Record<string, number>; samples: number; raceSamples?: number; maxGap?: number; sampleEvery?: number | null };
export function samplingProblem(s: { samples: number; raceSamples?: number }, raceSeconds: number, sampleMs: number): string | null;
export function aggregate(runs: Run[], role: Role): Aggregate;
export function compare(a: Aggregate, b: Aggregate): Record<string, { diff: number; pct: number | null; withinNoise: boolean }>;
export function evaluate(runs: Run[], o: { sides: { role: Role; label: string }[]; budgetMiB: Record<string, number>; budget?: number | 'off' | null; judge?: string }): Verdict;
export function fmt(n: number | null): string;
export function scrubber(o?: { root?: string; home?: string; tmp?: string; extra?: [string, string][] }): (s: string) => string;
export function showPath(p: string, root?: string): string;
type Cpu = { times: Record<string, number> };
export const BUSY: number;
export function cpuBusy(a: Cpu[], b: Cpu[]): number;
export function otherBrowsers(ps: string): number;
export function noiseWarnings(o: { busy: number; browsersMiB: number }): string[];
