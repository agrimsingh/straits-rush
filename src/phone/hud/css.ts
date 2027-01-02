/** Tiny expander for the phone stylesheets. */

/** Split on commas outside brackets. */
function parts(sel: string): string[] {
  const out: string[] = []; let depth = 0, from = 0;
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
    else if (c === ',' && !depth) { out.push(sel.slice(from, i)); from = i + 1; }
  }
  out.push(sel.slice(from));
  return out.map((s) => s.trim()).filter(Boolean);
}

/**
 * Scopes every rule under `scope`. `&` stands for the scope itself.
 * `12$` is 12 HUD units, `12~` is 12 menu units. With `grow`, px lengths above 3 scale with `--z`,
 * so a layout drawn for phones also fills a tablet. `@media` blocks nest; `@keyframes` pass through.
 */
export function expand(css: string, scope: string, grow = false): string {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(-?\d*\.?\d+)\$/g, 'calc(var(--k) * $1)')
    .replace(/(-?\d*\.?\d+)~/g, 'calc(var(--m) * $1)');
  let out = '', i = 0;
  while (i < src.length) {
    const open = src.indexOf('{', i);
    if (open < 0) break;
    let depth = 1, j = open + 1;
    for (; j < src.length && depth; j++) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; }
    const head = src.slice(i, open).trim(), body = src.slice(open + 1, j - 1);
    if (head.startsWith('@media') || head.startsWith('@supports')) out += `${head}{${expand(body, scope, grow)}}`;
    else if (head.startsWith('@')) out += `${head}{${body}}`;
    else out += `${parts(head).map((s) => (s.includes('&') ? s.replace(/&/g, scope) : `${scope} ${s}`)).join(',')}{${grow ? scale(body.trim()) : body.trim()}}`;
    i = j;
  }
  return out;
}

const scale = (body: string) => body.replace(/(^|[^\w.#-])(-?\d*\.?\d+)px\b/g, (all, pre, n) => (Math.abs(+n) > 3 ? `${pre}calc(var(--z) * ${n})` : all));
