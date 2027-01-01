import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './node.mjs';

export { ROOT };

/** Default export of tools/eval/<name>/command.ts. A returned number is the exit code. */
export interface EvalCommand { summary: string; usage: string; run(argv: string[]): Promise<number | void> }

export interface Args {
  _: string[];
  [key: string]: any;
}

/**
 * --k v, --k=v, --flag, --no-flag, and short aliases. Negative numbers count as values.
 * If `known` is given, unknown flags throw.
 */
export function parseArgs(argv: string[], o: { bools?: string[]; alias?: Record<string, string>; known?: string[] } = {}): Args {
  const out: Args = { _: [] };
  const bools = new Set(['help', ...(o.bools ?? [])]);
  const known = o.known && new Set([...o.known, ...bools]);
  for (let i = 0; i < argv.length; i++) {
    const m = /^--?([a-zA-Z][\w-]*)(?:=([\s\S]*))?$/.exec(argv[i]);
    if (!m) { out._.push(argv[i]); continue; }
    const k = o.alias?.[m[1]] ?? (m[1] === 'o' ? 'out' : m[1]);
    if (m[2] === undefined && k.startsWith('no-') && bools.has(k.slice(3))) { out[k.slice(3)] = false; continue; }
    if (known && !known.has(k)) throw new Error(`unknown option --${k} (see --help)`);
    if (bools.has(k)) { out[k] = m[2] === undefined || !['0', 'false', 'no'].includes(m[2]); continue; }
    if (m[2] !== undefined) { out[k] = m[2]; continue; }
    const next = argv[i + 1];
    if (next === undefined || /^--[a-zA-Z]/.test(next)) throw new Error(`--${k} needs a value`);
    out[k] = next; i++;
  }
  return out;
}

export function num(v: unknown, def: number): number {
  if (v === undefined) return def;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`'${v}' is not a number`);
  return n;
}

export const list = (v: unknown): string[] => (v === undefined ? [] : String(v).split(',').map((s) => s.trim()).filter(Boolean));

export function parseSize(s: string | undefined, def = '1600x900') {
  const m = /^(\d+)x(\d+)$/i.exec(s ?? def);
  if (!m) throw new Error(`bad size '${s}', expected WxH`);
  return { width: Number(m[1]), height: Number(m[2]) };
}

/** Output directory of a command (default out/eval/<name>), created. */
export function outDir(name: string, given?: string): string {
  const d = path.resolve(ROOT, given ?? `out/eval/${name}`);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** Strings and bytes are written as is; anything else as JSON. */
export function writeOut(file: string, data: unknown): string {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' || data instanceof Uint8Array ? data : JSON.stringify(data, null, 2) + '\n');
  return file;
}

export const readJson = <T = any>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8'));
export const log = (...a: unknown[]) => console.error('[eval]', ...a);
