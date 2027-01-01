// Cheap structural checks for GLSL. Catches the usual damage from string patching; it is not a compiler.

const DIRECTIVE = '(?:if|ifdef|ifndef|elif|else|endif|define|undef|include|extension|version)';
const MIDLINE = new RegExp(`[;{})\\]][ \\t]*#${DIRECTIVE}\\b`);

/**
 * @param {string} src
 * @param {{ fragment?: boolean }} o fragment: skip balance checks (for partial snippets).
 * @returns {string[]}
 */
export function lintGlsl(src, { fragment = false } = {}) {
  const out = [];
  const text = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, '');
  const lines = text.split('\n');
  const err = (i, m) => out.length < 8 && out.push(`line ${i + 1}: ${m}: ${lines[i].trim().slice(0, 100)}`);
  const conds = [];
  let depth = { b: 0, p: 0 }, ambiguous = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (MIDLINE.test(line)) { err(i, 'preprocessor directive must start the line'); continue; }
    const d = line.match(/^[ \t]*#[ \t]*(\w+)(.*)$/);
    if (d) {
      const [, k, rest] = d;
      if (k === 'define') while (lines[i].endsWith('\\') && i < lines.length - 1) i++;
      if (fragment) continue;
      if (k === 'if' || k === 'ifdef' || k === 'ifndef') conds.push({ at: i, start: { ...depth }, first: null });
      else if (k === 'else' || k === 'elif') {
        const c = conds.at(-1);
        if (!c) { err(i, `#${k} without #if`); continue; }
        c.first ??= { ...depth };
        depth = { ...c.start };
      } else if (k === 'endif') {
        const c = conds.pop();
        if (!c) { err(i, '#endif without #if'); continue; }
        if (c.first) { if (c.first.b !== depth.b || c.first.p !== depth.p) ambiguous = true; depth = c.first; }
        else if (depth.b !== c.start.b || depth.p !== c.start.p) ambiguous = true;
      } else if (k === 'include' && !/^\s*<\w+>\s*$/.test(rest)) err(i, 'malformed #include');
      continue;
    }
    if (fragment) continue;
    if (/\bundefined\b|\[object Object\]|\bNaN\b/.test(line)) err(i, 'JavaScript value leaked into GLSL');
    for (const ch of line) {
      if (ch === '{') depth.b++;
      else if (ch === '}') { if (--depth.b < 0 && !ambiguous) { err(i, 'unmatched }'); depth.b = 0; } }
      else if (ch === '(') depth.p++;
      else if (ch === ')') { if (--depth.p < 0 && !ambiguous) { err(i, 'unmatched )'); depth.p = 0; } }
    }
  }
  if (conds.length) err(conds.at(-1).at, 'unterminated #if');
  if (!fragment && !ambiguous && (depth.b || depth.p)) out.push(`unbalanced ${depth.b ? 'braces' : 'parentheses'} (${depth.b || depth.p} open)`);
  return out;
}

/** Mid-line directives inside template literals of a TypeScript source. */
export function lintSource(ts) {
  const out = [];
  ts.split('\n').forEach((l, i) => {
    if (l.includes('#') && /[;})][ \t]*#(?:if|ifdef|ifndef|endif|else|define|include)\b/.test(l.replace(/\$\{[^}]*\}/g, 'X')) && !/^\s*(\/\/|\*)/.test(l)) out.push(`${i + 1}: ${l.trim().slice(0, 100)}`);
  });
  return out;
}
