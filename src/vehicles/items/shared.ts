/**
 * Lets the generated items and the baked pickups share one program. Both bodies sit in the same
 * shader behind a uniform; their varyings and spare vertex channels overlap to stay within
 * WebGL2's limits.
 */

export const PICK = 'uItemBaked > 0.5';

/** Baked varyings ride in the generated items' slots. */
export const ALIASES = '#define bC vIC\n#define bU vIU\n#define bI vIG\n#define bT vIP\n#define bY vIL.xy\n';

/** Split `a = 1, b = f(2, 3)` at top-level commas. */
function parts(s: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') depth++; else if (c === ')') depth--;
    else if (c === ',' && !depth) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  out.push(s.slice(from).trim());
  return out;
}

/**
 * Lift the declarations at the top level of a block out of it, so the block can sit inside a
 * branch while later stages still read its values.
 */
export function hoist(code: string): { decl: string; body: string } {
  const seen = new Set<string>(), decl: string[] = [];
  let depth = 0;
  const body = code.split('\n').map((line) => {
    let out = line;
    if (depth === 0 && !/[{}]/.test(line)) out = line.replace(/(^|(?<=;))\s*(float|int|vec[234]|mat[34])\s+([^;]+);/g, (_all, _lead: string, type: string, list: string, at: number) => {
      return (at ? ' ' : '') + parts(list).map((p) => {
        const name = /^\w+/.exec(p)![0];
        if (!seen.has(name)) { seen.add(name); decl.push(`${type} ${name};`); }
        return `${p};`;
      }).join(' ');
    });
    for (const c of line) depth += c === '{' ? 1 : c === '}' ? -1 : 0;
    return out;
  }).join('\n');
  return { decl: decl.join(' '), body };
}

/** One stage of both bodies. `baked` and `made` are GLSL; declarations move ahead of the branch. */
export function either(baked: string, made: string, lift = false): string {
  const a = lift ? hoist(baked) : { decl: '', body: baked }, b = lift ? hoist(made) : { decl: '', body: made };
  const other = made.trim() ? ` else {\n${b.body}\n}` : '';
  return `${a.decl}\n${b.decl}\nif (${PICK}) {\n${a.body}\n}${other}\n`;
}
