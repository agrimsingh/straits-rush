// Combines several extendUber extensions into one shader. A per-material uniform picks the member.

export interface ShareSource {
  id: string;
  pass?: string;
  pars?: string;
  code: string;
  lit?: string;
  vertex?: string;
  vertexPars?: string;
  exposure?: number;
  exposureRef?: number;
  probes?: boolean;
  realism?: false;
  /** Names of the extension's own uniforms. */
  uniforms?: string[];
  /** Light added after the bay light, in this member's own names. Recorded so that editing it makes the member stale. */
  after?: { pars: string; body: string };
  /** Whether the group is for baked or unbaked materials. The other variant keeps its own program. */
  baked?: boolean;
  /** Index of the smaller group this glass member returns to when wide glass sharing is off; -1 keeps it alone. */
  narrow?: number;
}

export interface Merged {
  /** Per member: uniform name in the extension -> name in the shared program. */
  uniforms: Record<string, string>[];
  /** Texture slots the group declares. */ textures: number;
  /** Rewrites extra GLSL for one member with that member's shared names, plus any names declared in `own`. */
  rename: ((code: string, own?: string) => string)[];
  pars: string; code: string; lit: string; vertex: string; vertexPars: string; post: string; keep: string }

const strip = (s = '') => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '');
const TYPES = '(?:sampler2D|void|bool|int|uint|float|[biu]?vec[234]|mat[234](?:x[234])?|[A-Z]\\w*)';

/** Names declared at file scope. Null when the declarations are not understood. */
export function declared(src: string): Set<string> | null {
  const names = new Set<string>();
  let s = strip(src);
  if (/##|\\\n|#\s*(extension|undef|pragma|version)/.test(s)) return null;
  s = s.replace(/^[ \t]*#\s*define\s+(\w+).*$/gm, (_, n) => { names.add(n); return ''; });
  s = s.replace(/^[ \t]*#.*$/gm, '');
  // Drop bodies of functions and initialisers in braces.
  let top = '', depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{') { if (!depth) top += '\u0001'; depth++; }
    else if (c === '}') { if (--depth < 0) return null; }
    else if (!depth) top += c;
  }
  if (depth) return null;
  for (const raw of top.split(/(?<=[;\u0001])/)) {
    let d = raw.trim();
    if (!d || d === ';' || d === '\u0001') continue;
    if (/^precision\b/.test(d)) return null;
    const st = /^struct\s+(\w+)\s*\u0001?$/.exec(d);
    if (st) { names.add(st[1]); continue; }
    d = d.replace(/^(?:(?:const|uniform|varying|attribute|flat|smooth|centroid|highp|mediump|lowp|in|out|invariant)\s+)+/, '');
    const m = new RegExp(`^(${TYPES})\\s+([\\s\\S]+)$`).exec(d);
    if (!m) return null;
    const rest = m[2];
    const fn = /^(\w+)\s*\(/.exec(rest);
    if (fn) { names.add(fn[1]); continue; }
    if (!rest.endsWith(';')) return null;
    // Split declarators on top-level commas.
    let cur = '', lvl = 0;
    const parts: string[] = [];
    for (const c of rest.slice(0, -1)) {
      if (c === '(' || c === '[') lvl++; else if (c === ')' || c === ']') lvl--;
      if (c === ',' && !lvl) { parts.push(cur); cur = ''; } else cur += c;
    }
    parts.push(cur);
    for (const p of parts) {
      const v = /^\s*(\w+)\s*(?:\[[^\]]*\])?\s*(?:=[\s\S]*)?$/.exec(p);
      if (!v) return null;
      names.add(v[1]);
    }
  }
  return names;
}

const rename = (s: string, names: Set<string>, pre: string, alias: Map<string, string>) =>
  strip(s).replace(/(^|[^.\w])([A-Za-z_]\w*)/g, (all, a, n) => (names.has(n) ? a + (alias.get(n) ?? pre + n) : all));

/** Textures one member may bring. Members reuse the same slots, so a group binds no more than its largest member. */
const MAX_SAMPLERS = 2;
const SAMPLER = /uniform\s+(?:(?:highp|mediump|lowp)\s+)?sampler2D\s+(\w+(?:\s*,\s*\w+)*)\s*;/g;
/** Names of the plain sampler2D uniforms an extension declares and supplies. Null for any other use of samplers. */
function samplers(e: ShareSource): string[] | null {
  const names: string[] = [];
  const rest = strip(e.pars).replace(SAMPLER, (_, list: string) => { names.push(...list.split(',').map((n) => n.trim())); return ''; });
  if (/sampler/.test(rest + strip(e.code) + strip(e.lit) + strip(e.vertex) + strip(e.vertexPars))) return null;
  return names.length <= MAX_SAMPLERS && names.every((n) => e.uniforms?.includes(n)) ? names : null;
}

/** Whether an extension can join a shared program. `wide` also admits glass that opts out of the probe boost. */
export function shareable(e: ShareSource, wide = false): boolean {
  const all = [e.pars, e.code, e.lit, e.vertex, e.vertexPars].map((x) => strip(x)).join('\n');
  if (e.realism === false) return false;
  if (!samplers(e) || /#\s*include|\$/.test(all) || (!wide && e.pass === 'glass' && e.probes === false)) return false;
  if (/\breturn\b/.test(strip(e.code) + strip(e.lit) + strip(e.vertex))) return false;
  if (/\battribute\b|\blayout\b/.test(all)) return false;
  const a = declared(e.pars ?? ''), b = declared(e.vertexPars ?? '');
  if (!a || !b) return false;
  for (const u of e.uniforms ?? []) if (!a.has(u) && !b.has(u) && new RegExp(`\\b${u}\\b`).test(all)) return false;
  return true;
}

/** Whether every uniform array an extension declares has as many values as its declaration holds. */
export function uniformsFit(pars: string, uniforms: Record<string, { value: unknown }> | undefined): boolean {
  if (!uniforms) return true;
  for (const m of strip(pars).matchAll(/uniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)\s*\[\s*(\d+)\s*\]\s*;/g)) {
    const v = uniforms[m[2]]?.value, n = +m[3];
    if (Array.isArray(v)) { if (v.length !== n) return false; }
    else if (ArrayBuffer.isView(v)) {
      const w = { float: 1, int: 1, vec2: 2, vec3: 3, vec4: 4, mat3: 9, mat4: 16 }[m[1]];
      if (w && (v as Float32Array).length !== n * w) return false;
    }
  }
  return true;
}

export const memberName = (i: number, n: string) => `lmS${i}_${n}`;

export function mergeSources(list: ShareSource[], probePost: string, glassPost = ''): Merged {
  const out: Merged = { uniforms: [], textures: 0, rename: [], pars: 'uniform int uLmSel;\n', code: '', lit: '', vertex: '', vertexPars: '', post: '', keep: '' };
  const branch = (i: number, body: string) => (body.trim() ? `if (uLmSel == ${i}) {\n${body}\n}\n` : '');
  const keep: number[] = [];
  let vsel = false;
  const decls = new Map<string, string>();
  list.forEach((e, i) => {
    const names = new Set([...declared(e.pars ?? '')!, ...declared(e.vertexPars ?? '')!]);
    const alias = new Map<string, string>();
    // Members built from one template share identically declared uniforms.
    const tex = samplers(e) ?? [];
    tex.forEach((n, k) => alias.set(n, `uLmTex${k}`));
    out.textures = Math.max(out.textures, tex.length);
    const pars = strip(e.pars).replace(SAMPLER, '').replace(/uniform\s+(\w+)\s+(\w+)\s*(\[[^\]]*\])?\s*;/g, (all, t, n, a = '') => {
      if (!e.uniforms?.includes(n)) return all;
      const k = `${t} ${n}${a}`, had = decls.get(k);
      if (had) { alias.set(n, had); return ''; }
      decls.set(k, memberName(i, n));
      return all;
    });
    out.uniforms.push(Object.fromEntries((e.uniforms ?? []).map((n) => [n, alias.get(n) ?? memberName(i, n)])));
    const r = (s = '') => rename(s, names, `lmS${i}_`, alias);
    out.rename.push((s, own) => (own ? rename(s, new Set([...names, ...(declared(own) ?? [])]), `lmS${i}_`, alias) : r(s)));
    out.pars += r(pars) + '\n';
    out.code += branch(i, r(e.code));
    out.lit += branch(i, r(e.lit) || (e.probes === false ? '' : glassPost));
    if (e.vertex || e.vertexPars) { vsel = true; out.vertexPars += r(e.vertexPars) + '\n'; out.vertex += branch(i, r(e.vertex)); }
    if (e.probes === false) keep.push(i);
    out.post += branch(i, (e.probes === false ? '' : probePost) + (e.exposure ? `totalEmissiveRadiance *= lmExposure(${e.exposure.toFixed(3)}, ${(e.exposureRef ?? 4).toFixed(3)});` : ''));
  });
  for (let k = 0; k < out.textures; k++) out.pars = `uniform highp sampler2D uLmTex${k};\n` + out.pars;
  if (!keep.length) out.post = probePost + list.map((e, i) => branch(i, e.exposure ? `totalEmissiveRadiance *= lmExposure(${e.exposure.toFixed(3)}, ${(e.exposureRef ?? 4).toFixed(3)});` : '')).join('');
  else out.keep = keep.map((i) => `uLmSel == ${i}`).join(' || ');
  if (vsel) out.vertexPars = 'uniform int uLmSel;\n' + out.vertexPars;
  return out;
}

/** The groups to use. `wide` false restores the smaller glass groups recorded in `narrow`. */
export function pickGroups(groups: Record<string, ShareSource[]>, wide: boolean): Record<string, ShareSource[]> {
  if (wide) return groups;
  const out: Record<string, ShareSource[]> = {};
  for (const [name, list] of Object.entries(groups)) {
    if (!list.some((e) => e.narrow !== undefined)) { out[name] = list; continue; }
    for (const { narrow, ...e } of list) if (narrow !== undefined && narrow >= 0) (out[`${name.replace(/\d+$/, '')}${narrow}`] ??= []).push(e);
  }
  return out;
}
