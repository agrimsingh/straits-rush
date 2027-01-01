// Turns the compile-time switches of the body shader into branches on a uniform, so several kinds share one program.

export const FLAGS = ['FL_CAR', 'FL_NEAR', 'FL_LET', 'FL_BUS', 'FL_FAR'] as const;
export const flagBits = (defs: readonly string[]) => defs.reduce((n, d) => n | (1 << FLAGS.indexOf(d as (typeof FLAGS)[number])), 0);

const test = (f: string) => {
  const i = FLAGS.indexOf(f as (typeof FLAGS)[number]);
  return i >= 0 ? `((uFlKind & ${1 << i}) != 0)` : f === 'FL_DETAIL' ? `((uFlKind & ${flagBits(['FL_NEAR', 'FL_BUS'])}) != 0)` : null;
};
const isFlag = (f: string) => test(f) !== null;

type Node = string | { arms: { cond: string | null; raw: string; body: Node[] }[] };

const bare = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

function parse(src: string): Node[] {
  const root: Node[] = [], stack: { node: Exclude<Node, string>; into: Node[] }[] = [];
  let cur = root;
  for (const line of src.split('\n')) {
    const m = /^\s*#\s*(ifdef|ifndef|if|elif|else|endif)\b\s*(.*)$/.exec(line);
    if (!m) { cur.push(line); continue; }
    const [, k, arg] = m, a = arg.trim();
    if (k === 'ifdef' || k === 'ifndef' || k === 'if') {
      const node = { arms: [{ cond: k === 'if' ? a : `${k === 'ifndef' ? '!' : ''}defined(${a})`, raw: line, body: [] as Node[] }] };
      cur.push(node); stack.push({ node, into: cur }); cur = node.arms[0].body;
    } else if (k === 'endif') cur = stack.pop()!.into;
    else { const n = stack[stack.length - 1].node; n.arms.push({ cond: k === 'else' ? null : a, raw: line, body: [] }); cur = n.arms[n.arms.length - 1].body; }
  }
  return root;
}

const names = (c: string) => [...c.matchAll(/defined\s*\(\s*(\w+)\s*\)/g)].map((m) => m[1]);

/**
 * @param fixed flags with a known value in this program; the others are read from `uFlKind`.
 * @param top whether `src` starts at file scope.
 */
export function unify(src: string, fixed: Record<string, boolean>, top: boolean): string {
  const known = (f: string): boolean | undefined => {
    if (f !== 'FL_DETAIL') return fixed[f];
    const a = fixed.FL_NEAR, b = fixed.FL_BUS;
    return a || b ? true : a === false && b === false ? false : undefined;
  };
  const expr = (c: string) => c.replace(/defined\s*\(\s*(\w+)\s*\)/g, (all, f) => { if (!isFlag(f)) return all; const v = known(f); return v === undefined ? test(f)! : String(v); });
  const value = (c: string): boolean | undefined => {
    const e = expr(c);
    if (/uFlKind|defined/.test(e)) return undefined;
    return e.split('||').some((or) => or.split('&&').every((t) => (t.trim().startsWith('!') ? t.trim() === '!false' : t.trim() === 'true')));
  };

  const emit = (nodes: Node[], depth0: number): string => {
    let depth = depth0;
    const out: string[] = [];
    const net = (s: string) => { let n = 0; for (const ch of s) { if (ch === '{') n++; else if (ch === '}') n--; } return n; };
    const add = (s: string) => { out.push(s); depth += net(s); };
    for (const n of nodes) {
      if (typeof n === 'string') { add(n); continue; }
      const used = n.arms.flatMap((a) => (a.cond ? names(a.cond) : []));
      if (!used.some(isFlag)) {
        // Other switches pass through; their arms are taken to balance.
        const d = depth;
        let end = d;
        for (const a of n.arms) { out.push(a.raw); const s = emit(a.body, d); out.push(s); end = d + net(s); }
        out.push('#endif'); depth = end;
        continue;
      }
      const other = used.filter((f) => !isFlag(f));
      if (other.length) {
        // `defined(X) && !defined(FL_FAR)`: keep X outside and branch inside.
        const a = n.arms[0], terms = a.cond!.split('&&').map((t) => t.trim());
        const stat = terms.filter((t) => !names(t).some(isFlag)).join(' && '), dyn = terms.filter((t) => names(t).some(isFlag)).join(' && ');
        const alt = n.arms[1] ? emit(n.arms[1].body, depth) : '';
        if (value(dyn) === false) { add(alt); continue; }
        out.push(`#if ${stat}`, emit([{ arms: [{ cond: dyn, raw: '', body: a.body }, ...(alt ? [{ cond: null, raw: '', body: n.arms[1].body }] : [])] }], depth));
        if (alt) out.push('#else', alt);
        out.push('#endif');
        continue;
      }
      const live: { c: string | null; body: Node[] }[] = [];
      for (const a of n.arms) {
        const v = a.cond === null ? true : value(a.cond);
        if (v === false) continue;
        live.push({ c: v ? null : expr(a.cond!), body: a.body });
        if (v) break;
      }
      if (!live.length) continue;
      if (live[0].c === null) { add(emit(live[0].body, depth)); continue; }
      if (depth === 0) { for (const l of live) out.push(emit(l.body, 0)); continue; }
      out.push(live.map((l, i) => `${i ? 'else ' : ''}${l.c ? `if (${l.c}) ` : ''}{\n${emit(l.body, depth + 1)}\n}`).join(' '));
    }
    return out.join('\n');
  };
  return emit(parse(bare(src)), top ? 0 : 1);
}
