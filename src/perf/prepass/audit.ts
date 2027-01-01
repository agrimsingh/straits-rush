// Decides from linked shader source whether a plain depth-only draw covers the same pixels as the shaded draw.

/** 'plain': depth equals the stock placement. 'shrub': the same, except that shrub triangles (pattern 16) cut holes. */
export type DepthKind = 'plain' | 'shrub';

const FEATURES = 'USE_ALPHATEST|USE_ALPHAHASH|USE_DISPLACEMENTMAP|USE_MORPHTARGETS|USE_SKINNING|USE_BATCHING|USE_INSTANCING|USE_LOGARITHMIC_DEPTH_BUFFER|USE_LOGDEPTHBUF';
const ON = new RegExp(`#define\\s+(${FEATURES})\\b|#define\\s+NUM_CLIPPING_PLANES\\s+[1-9]`);
const STOCK = ['vec3 transformed = vec3( position );', 'vec4 mvPosition = vec4( transformed, 1.0 );', 'mvPosition = modelViewMatrix * mvPosition;', 'gl_Position = projectionMatrix * mvPosition;'];

/**
 * Displacements that only pull vertices toward the eye or widen thin strips. The undisplaced surface then lies
 * behind or inside the shaded one, so its depth hides nothing the shaded draw would show.
 */
const INWARD = [
  'vec3 toEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - transformed; float dist = length(toEye); transformed += toEye / max(dist, 1e-3) * min(dist * 0.002, 2.5);',
  'float grow = max(0.0, dist * 0.00055 - abs(hw)) * smoothstep(0.1, 0.5, uLmNight);\n  transformed.y += sign(hw) * grow;\n  transformed += toEye / dist * min(grow * 2.0, 1.0);',
];

const SHRUB_ID = /float\s+code\s*=\s*floor\(\s*vMat\.z\s*\+\s*0\.5\s*\)\s*;\s*int\s+pid\s*=\s*int\(\s*mod\(\s*code\s*,\s*32\.0\s*\)\s*\)\s*;/g;
const SHRUB_VERT = /\bvMat\s*=\s*aMat\s*;/;
const SHRUB_OPEN = /\}\s*else\s+if\s*\(\s*pid\s*==\s*16\s*\)\s*\{/g;
const SHRUB_CUT = /if\s*\(\s*dist\s*<\s*120\.0\s*&&\s*ndv0\s*\+\s*\(\s*clump\s*-\s*0\.5\s*\)\s*\*\s*1\.1\s*<\s*0\.42\s*\)\s*discard\s*;/;

type Tri = boolean | null;
/** Value of a preprocessor condition, or null when it can't be told. */
function cond(e: string, defs: Map<string, string>): Tri {
  let x = e.replace(/defined\s*\(\s*(\w+)\s*\)|defined\s+(\w+)/g, (_, a, b) => (defs.has(a ?? b) ? '1' : '0'));
  for (let i = 0; i < 4; i++) x = x.replace(/[A-Za-z_]\w*/g, (w) => { const d = defs.get(w); return d === undefined || d === '' || d === '?' ? w : `(${d})`; });
  if (!/^[\d\s()!<>=&|+\-*/.]+$/.test(x)) return null;
  try { return !!Function(`return (${x})`)(); } catch { return null; }
}

/** Source without comments and without branches known to be off. Branches that can't be decided are all kept. */
export function liveSource(src: string): string {
  const defs = new Map<string, string>(), out: string[] = [];
  // on: this branch may be live. taken: some branch was surely taken. open: an earlier branch was undecided.
  const stack: { parent: boolean; psure: boolean; on: boolean; sure: boolean; taken: boolean; open: boolean }[] = [];
  let on = true, sure = true;
  for (const l of src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').split('\n')) {
    const m = l.includes('#') ? /^\s*#\s*(\w+)\s*(.*)$/.exec(l) : null;
    if (!m) { if (on) out.push(l); continue; }
    const d = m[1], arg = m[2].trim(), top = stack[stack.length - 1];
    if (d === 'if' || d === 'ifdef' || d === 'ifndef') {
      const c: Tri = !on ? false : d === 'if' ? cond(arg, defs) : defs.has(arg) === (d === 'ifdef');
      stack.push({ parent: on, psure: sure, on: c !== false, sure: sure && c === true, taken: c === true, open: c === null });
    } else if (top && (d === 'elif' || d === 'else')) {
      const c: Tri = !top.parent || top.taken ? false : d === 'else' ? true : cond(arg, defs);
      top.on = c !== false; top.sure = top.psure && c === true && !top.open;
      top.taken ||= c === true; top.open ||= c === null;
    } else if (d === 'endif') {
      stack.pop();
    } else if (on) {
      const f = /^(\w+)(\(?)\s*(.*)$/.exec(arg);
      if (d === 'define' && f) defs.set(f[1], f[2] || !sure ? '?' : f[3]);
      else if (d === 'undef' && sure) defs.delete(arg);
      out.push(l);
      continue;
    } else continue;
    const t = stack[stack.length - 1]; on = t ? t.on : true; sure = t ? t.sure : true;
  }
  return out.join('\n');
}

const moves = (v: string) => /\b(transformed|mvPosition|gl_Position)(\.\w+)?(\[[^\]]*\])?\s*([-+*/]?=(?!=)|\+\+|--)/.exec(v) ?? /(\+\+|--)\s*(transformed|mvPosition|gl_Position)\b/.exec(v) ?? /#define\s+(position|transformed|mvPosition|modelViewMatrix|projectionMatrix|gl_Position)\b/.exec(v);

const ASSIGN = String.raw`\s*(?:<<|>>|[-+*/%&|^])?=(?!=)`;
const writes = (name: string) => new RegExp(String.raw`(?<![\w.])${name}(?:\s*\.\s*\w+|\s*\[[^\]]*\])*${ASSIGN}|(?:\+\+|--)\s*${name}\b|(?<![\w.])${name}\s*(?:\+\+|--)`, 'g');

/** Whether an int expression can only give `pid` itself or fixed patterns other than the shrub's. */
function keepsOffShrub(e: string): boolean {
  e = e.trim();
  if (/[^<>=!]=[^=]|,/.test(e.replace(/\w+\s*\([^()]*\)/g, (m) => (/^int\s*\(\s*\d/.test(m) ? m : 'f')))) return false;
  while (e.startsWith('(') && close(e, 0, '()') === e.length - 1) e = e.slice(1, -1).trim();
  if (e === 'pid') return true;
  const n = /^(?:int\s*\(\s*)?(\d+)(?:\.0*)?\s*\)?$/.exec(e);
  if (n) return +n[1]! !== 16 && e.startsWith('int') === e.endsWith(')');
  const q = e.indexOf('?');
  if (q < 0) return false;
  let depth = 0;
  for (let i = q + 1; i < e.length; i++) {
    const c = e[i];
    if (c === '(' || c === '?') depth++;
    else if (c === ')' || (c === ':' && depth)) depth--;
    else if (c === ':') return keepsOffShrub(e.slice(q + 1, i)) && keepsOffShrub(e.slice(i + 1));
  }
  return false;
}

/** Index of the bracket closing the one at `i`, or -1. */
function close(s: string, i: number, [o, c]: string) {
  let d = 0;
  for (; i < s.length; i++) { if (s[i] === o) d++; else if (s[i] === c && --d === 0) return i; }
  return -1;
}

/** Whether `name` may be passed to a function that writes through a parameter of type `type`. */
function passedOut(src: string, name: string, type: string) {
  for (const m of src.matchAll(/(\w+)\s*\(([^()]*\b(?:in)?out\b[^()]*)\)\s*\{/g)) {
    if (!new RegExp(String.raw`\b(?:in)?out\s+(?:\w+\s+)?${type}\b`).test(m[2]!)) continue;
    const call = new RegExp(String.raw`\b${m[1]}\s*\(`, 'g');
    for (let k; (k = call.exec(src));) {
      const o = k.index + k[0].length - 1, args = src.slice(o + 1, close(src, o, '()'));
      if (new RegExp(String.raw`(?:^|,)\s*${name}\s*(?:[.\[][^,]*)?(?:,|$)`).test(args)) return true;
    }
  }
  return false;
}

/** Whether a loop may enclose position `at`. */
function inLoop(s: string, at: number) {
  const loop = /\b(?:for|while)\s*\(|\bdo\b/g;
  loop.lastIndex = Math.max(0, s.search(/void\s+main\s*\(/));
  for (let m; (m = loop.exec(s)) && m.index < at;) {
    let i = m.index + m[0].length;
    if (m[0].endsWith('(')) { i = close(s, i - 1, '()') + 1; if (!i) return true; }
    while (/\s/.test(s[i] ?? '')) i++;
    if (s[i] !== '{') { if (!/^[^;{}]*;/.test(s.slice(i, i + 400))) return true; continue; }
    const end = close(s, i, '{}');
    if (end < 0 || end > at) return true;
  }
  return false;
}

/**
 * The fragment source without the shrub cut, when only triangles of pattern 16 can reach that cut.
 * `pid` is taken from `code` once, so later edits of `code` don't matter, and neither does anything done to `pid`
 * after the shrub branch. Before it, `pid` may only be set to other fixed patterns.
 */
function withoutShrub(v: string, f: string, why: { text: string } = { text: '' }): string | null {
  const no = (text: string) => { why.text = text; return null; };
  const cut = SHRUB_CUT.exec(f);
  if (!cut) return f;
  const at = cut.index;
  let open = -1;
  for (const m of f.slice(0, at).matchAll(SHRUB_OPEN)) open = m.index + m[0].length;
  if (open < 0 || /[{}]/.test(f.slice(open, at))) return no('the shrub cut left its `pid == 16` branch');
  if (!SHRUB_VERT.test(v) || (v.match(writes('vMat')) ?? []).length !== 1 || passedOut(v, 'vMat', 'vec4')) return no('vMat is not a plain copy of aMat');
  if (/#define[^\n]*(?<![\w.])(pid|vMat)\b/.test(f) || /#define[^\n]*(?<![\w.])(vMat|aMat)\b/.test(v)) return no('a macro names pid or vMat');
  const ids = [...f.matchAll(SHRUB_ID)].filter((m) => m.index < open);
  if (!ids.length) return no('pid is not declared straight from vMat.z');
  const from = ids[0]!.index;
  // Inside a loop, what follows the branch runs before it again.
  const span = f.slice(from, inLoop(f, open) ? f.length : open).replace(SHRUB_ID, '');
  const rest = span.replace(/(?<![\w.])pid\s*=(?!=)([^;{}]*);/g, (m, e: string) => (keepsOffShrub(e) ? '' : m));
  const w = writes('pid').exec(rest);
  if (w) return no(`\`${around(rest, w.index)}\` may lead into the shrub cut`);
  if (passedOut(f, 'pid', 'int')) return no('pid is passed to an out parameter');
  return f.slice(0, at) + f.slice(at + cut[0].length);
}

const around = (s: string, i: number) => {
  const from = Math.max(s.lastIndexOf('\n', i), s.lastIndexOf(';', i - 1), s.lastIndexOf('{', i), i - 80) + 1, to = s.indexOf(';', i);
  return s.slice(from, Math.min(to < 0 ? s.length : to + 1, i + 100)).trim();
};

/** Reads the linked source of a program. Null when its depth may differ from the plain one; `why` then says what differs. */
export function auditDepth(vert: string, frag: string, why: { text: string } = { text: '' }): DepthKind | null {
  const no = (text: string) => { why.text = text; return null; };
  const on = ON.exec(vert) ?? ON.exec(frag);
  if (on) return no(on[0]);
  let v = liveSource(vert), f = liveSource(frag), kind: DepthKind = 'plain';
  const lost = STOCK.find((s) => !v.includes(s));
  if (lost) return no(`missing \`${lost}\``);
  if (/gl_FragDepth(EXT)?\s*[-+*/]?=(?!=)|gl_SampleMask/.test(f)) return no('writes depth');
  const g = withoutShrub(v, f, why);
  if (g === null) return null;
  if (g !== f) { f = g; kind = 'shrub'; }
  const cut = /\bdiscard\b/.exec(f);
  if (cut) return no(`\`${around(f, cut.index)}\``);
  for (const s of [...STOCK, ...INWARD]) v = v.split(s).join('');
  const m = moves(v);
  return m ? no(`\`${around(v, m.index)}\``) : kind;
}
