import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { parseParams } from '../../core/params';
import { isKnownParam, isTestRoute, KNOWN_PARAMS, MENU_PARAMS, SIDE_PARAMS } from './knownParams';

/** Finds the query keys source code reads. */
interface ParamScan { keys: Map<string, Set<string>>; prefixes: Map<string, string> }

const READS = new Set(['get', 'has', 'getAll']);
const PARAMS_TYPE = /URLSearchParams|\bget\s*\(\s*\w+\s*:\s*string\s*\)\s*:\s*string\s*\|\s*null/;
const CANDIDATE = /URLSearchParams|location\.search|\braw\??\.(get|has)|params\??\.raw|\braw\s*[,}][^;]*=\s*[\w.]*params|searchParams|string\)\s*:\s*string \| null|\bargs\??\.|Query\(\)/;
/** Members and factories that carry the page's query under another name. */
const CARRIERS = new Set(['args', 'query']), FACTORIES = new Set(['bakeQuery']);

const strip = (e: ts.Expression): ts.Expression => {
  while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression(e) || ts.isTypeAssertionExpression(e) || ts.isSatisfiesExpression(e)) e = e.expression;
  return e;
};
const each = (n: ts.Node, fn: (n: ts.Node) => void) => { fn(n); n.forEachChild((c) => each(c, fn)); };
const nameOf = (n: ts.Node | undefined) => (n && (ts.isIdentifier(n) || ts.isStringLiteral(n)) ? n.text : '');

interface Mod { file: string; src: ts.SourceFile; consts: Map<string, ts.Expression>; imports: Map<string, [string, string]> }

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules') sourceFiles(p, out); }
    else if (/\.ts$/.test(e.name) && !/\.(d|test|evaltest)\.ts$/.test(e.name)) out.push(p);
  }
  return out;
}

function scanParams(files: string[], read: (f: string) => string | null = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null)): ParamScan {
  const res: ParamScan = { keys: new Map(), prefixes: new Map() };
  const mods = new Map<string, Mod | null>();
  const load = (file: string, text?: string): Mod | null => {
    if (mods.has(file)) return mods.get(file)!;
    const t = text ?? read(file);
    if (t === null) { mods.set(file, null); return null; }
    const code = file.endsWith('.html') ? [...t.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n') : t;
    const src = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const m: Mod = { file, src, consts: new Map(), imports: new Map() };
    mods.set(file, m);
    each(src, (n) => {
      if (ts.isVariableDeclaration(n) && n.initializer && nameOf(n.name) && !m.consts.has(nameOf(n.name))) m.consts.set(nameOf(n.name), n.initializer);
      if (ts.isImportDeclaration(n) && n.importClause?.namedBindings && ts.isNamedImports(n.importClause.namedBindings)) {
        const spec = (n.moduleSpecifier as ts.StringLiteral).text;
        if (spec.startsWith('.')) for (const el of n.importClause.namedBindings.elements) m.imports.set(el.name.text, [join(dirname(file), spec), (el.propertyName ?? el.name).text]);
      }
    });
    return m;
  };
  const lookup = (m: Mod, name: string, hops = 0): [Mod, ts.Expression] | null => {
    const c = m.consts.get(name);
    if (c) return [m, c];
    const imp = m.imports.get(name);
    if (!imp || hops > 4) return null;
    const [base, orig] = imp;
    const other = [base, `${base}.ts`, join(base, 'index.ts')].filter((f) => f.endsWith('.ts')).map((f) => load(f)).find(Boolean);
    return other ? lookup(other, orig, hops + 1) : null;
  };
  /** Possible string values of an expression; `null` when unknown. */
  const value = (m: Mod, e0: ts.Expression, env: Map<string, string[]> = new Map(), depth = 0): string[] | null => {
    const e = strip(e0);
    if (depth > 8) return null;
    const v = (x: ts.Expression) => value(m, x, env, depth + 1);
    const cat = (a: string[] | null, b: string[] | null) => (a && b ? a.flatMap((x) => b.map((y) => x + y)) : null);
    if (ts.isStringLiteralLike(e)) return [e.text];
    if (ts.isTemplateExpression(e)) return e.templateSpans.reduce<string[] | null>((acc, s) => cat(cat(acc, v(s.expression)), [s.literal.text]), [e.head.text]);
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) return cat(v(e.left), v(e.right));
    if (ts.isIdentifier(e)) {
      if (env.has(e.text)) return env.get(e.text)!;
      const hit = lookup(m, e.text);
      return hit ? value(hit[0], hit[1], new Map(), depth + 1) : null;
    }
    if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression)) {
      const hit = lookup(m, e.expression.text), o = hit && strip(hit[1]);
      if (hit && o && ts.isObjectLiteralExpression(o)) {
        const p = o.properties.find((p) => nameOf(p.name) === e.name.text);
        if (p && ts.isPropertyAssignment(p)) return value(hit[0], p.initializer, new Map(), depth + 1);
      }
    }
    return null;
  };
  const list = (m: Mod, e0: ts.Expression): { m: Mod; items: readonly ts.Expression[] } | null => {
    const e = strip(e0);
    if (ts.isArrayLiteralExpression(e)) return { m, items: e.elements };
    if (ts.isIdentifier(e)) { const hit = lookup(m, e.text), a = hit && strip(hit[1]); if (hit && a && ts.isArrayLiteralExpression(a)) return { m: hit[0], items: a.elements }; }
    return null;
  };

  for (const file of files) {
    const text = read(file);
    if (text === null || !CANDIDATE.test(text)) continue;
    const add = (k: string) => { if (k) res.keys.set(k, (res.keys.get(k) ?? new Set()).add(file)); };
    for (const r of text.matchAll(/\[\?&\](?:\(([^)]*)\)|([\w.-]+)=)/g)) {
      for (const alt of (r[1] ?? r[2]).split('|')) { const k = /^[\w.-]+/.exec(alt)?.[0]; if (k) add(k); }
    }
    const m = load(file, text)!;
    const aliases = new Set<string>(), typeAliases = new Set<string>(), makers = new Set<string>(FACTORIES);
    const isParamsType = (t: ts.TypeNode | undefined) => !!t && (PARAMS_TYPE.test(t.getText(m.src)) || typeAliases.has(t.getText(m.src)));
    const isParams = (e0: ts.Expression): boolean => {
      const e = strip(e0);
      if (ts.isIdentifier(e)) return aliases.has(e.text);
      if (ts.isNewExpression(e)) return nameOf(e.expression) === 'URLSearchParams';
      if (ts.isPropertyAccessExpression(e)) return e.name.text === 'searchParams' || CARRIERS.has(e.name.text) || (e.name.text === 'raw' && /params|\bP$|\bp$/.test(e.expression.getText(m.src))) || aliases.has(e.getText(m.src));
      if (ts.isConditionalExpression(e)) return isParams(e.whenTrue) || isParams(e.whenFalse);
      if (ts.isBinaryExpression(e)) return isParams(e.left) || isParams(e.right);
      if (ts.isCallExpression(e)) return makers.has(nameOf(e.expression));
      return false;
    };
    const fnName = (f: ts.Node) => (ts.isFunctionDeclaration(f) || ts.isMethodDeclaration(f) ? nameOf(f.name) : ts.isVariableDeclaration(f.parent) ? nameOf(f.parent.name) : '');
    for (let pass = 0; pass < 2; pass++) each(m.src, (n) => {
      if (ts.isTypeAliasDeclaration(n) && PARAMS_TYPE.test(n.type.getText(m.src)) && !/=>/.test(n.type.getText(m.src))) typeAliases.add(n.name.text);
      if (ts.isVariableDeclaration(n) || ts.isParameter(n)) {
        const hit = isParamsType(n.type) || (!!n.initializer && isParams(n.initializer));
        if ((hit || (ts.isParameter(n) && !n.type && /^(raw|args)$/.test(nameOf(n.name)))) && nameOf(n.name)) aliases.add(nameOf(n.name));
        if (ts.isObjectBindingPattern(n.name)) for (const el of n.name.elements) if (nameOf(el.propertyName ?? el.name) === 'raw' && /params/.test(n.initializer?.getText(m.src) ?? '')) aliases.add(nameOf(el.name));
      }
      if (ts.isPropertyDeclaration(n) && (isParamsType(n.type) || (!!n.initializer && isParams(n.initializer)))) aliases.add(`this.${nameOf(n.name)}`);
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && isParams(n.right)) aliases.add(strip(n.left).getText(m.src));
      if (ts.isArrowFunction(n) && !ts.isBlock(n.body) && !n.parameters.length && isParams(n.body)) makers.add(fnName(n));
      if ((ts.isFunctionDeclaration(n) || ts.isArrowFunction(n)) && n.body && ts.isBlock(n.body) && !n.parameters.length) {
        if (n.body.statements.some((s) => ts.isReturnStatement(s) && s.expression && isParams(s.expression))) makers.add(fnName(n));
      }
    });
    const wrappers = new Map<string, { i: number; e: ts.Expression; p: string }[]>();
    const note = (e: ts.Expression, env: Map<string, string[]>, depth = 0) => {
      const vals = value(m, e, env);
      if (vals) { vals.forEach(add); return; }
      const used = new Set<string>();
      each(e, (n) => { if (ts.isIdentifier(n)) used.add(n.text); });
      const x = strip(e);
      if (ts.isTemplateExpression(x) && x.head.text) res.prefixes.set(x.head.text, file);
      if (ts.isTemplateExpression(x) && !x.head.text) value(m, x.templateSpans[0].expression, env)?.forEach((p) => res.prefixes.set(p + x.templateSpans[0].literal.text, file));
      if (ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.PlusToken) value(m, x.left, env)?.forEach((p) => res.prefixes.set(p, file));
      for (let n: ts.Node = e; n.parent && depth < 4; n = n.parent) {
        const f = n.parent;
        if (ts.isForOfStatement(f) && ts.isVariableDeclarationList(f.initializer)) {
          const b = f.initializer.declarations[0].name, l = list(m, f.expression);
          const bind = (name: ts.BindingName, idx: number) => {
            if (!l || !used.has(nameOf(name))) return false;
            for (const it of l.items) {
              const el = idx < 0 ? it : (list(l.m, it)?.items[idx]);
              const v = el && value(l.m, el);
              if (v) note(e, new Map(env).set(nameOf(name), v), depth + 1);
            }
            return true;
          };
          if (ts.isArrayBindingPattern(b) ? b.elements.some((el, i) => ts.isBindingElement(el) && bind(el.name, i)) : bind(b, -1)) return;
        }
        if (ts.isFunctionLike(f)) {
          const i = f.parameters.findIndex((p) => used.has(nameOf(p.name)));
          if (i < 0) continue;
          const p = nameOf(f.parameters[i].name), call = f.parent;
          if (ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression)) {
            const l = list(m, call.expression.expression);
            if (l) { for (const it of l.items) { const v = value(l.m, it); if (v) note(e, new Map(env).set(p, v), depth + 1); } return; }
          }
          const name = fnName(f);
          if (name) { wrappers.set(name, [...(wrappers.get(name) ?? []), { i, e, p }]); return; }
          break;
        }
      }
    };
    each(m.src, (n) => {
      if (ts.isCallExpression(n) && n.arguments.length === 1 && ts.isPropertyAccessExpression(n.expression) && READS.has(n.expression.name.text) && isParams(n.expression.expression)) note(n.arguments[0], new Map());
    });
    const done = new Set<string>();
    while ([...wrappers.keys()].some((w) => !done.has(w))) {
      for (const [w, uses] of [...wrappers]) {
        if (done.has(w)) continue;
        done.add(w);
        each(m.src, (n) => {
          if (!ts.isCallExpression(n) || (nameOf(n.expression) || (ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : '')) !== w) return;
          for (const u of uses) {
            const a = n.arguments[u.i];
            if (!a) continue;
            const v = value(m, a);
            if (v) note(u.e, new Map([[u.p, v]]), 4);
            else if (ts.isIdentifier(strip(u.e))) note(a, new Map(), 1);
          }
        });
      }
    }
  }
  return res;
}

const route = (s: string, auto = false) => isTestRoute(new URLSearchParams(s), auto);

it('keeps the menu for tracking tags and other unknown keys', () => {
  for (const s of ['', 'igshid=abc', 'si=1', 'mc_cid=1&mc_eid=2', 'twclid=1', 'fbclid=1', 'utm_source=x', 'ref=x', 's=20&t=abc', 'id=5', 'from=share', 'v=2']) expect(route(s), s).toBe(false);
});

it('skips the menu for known test keys', () => {
  for (const s of ['seed=3', 'karts=4', 'without=traffic', 'perf=bench', 'countdown=0', 'autoq=1', 'it.anything=0', 'sky.x.lod=1', 'igshid=a&streamBudget=4']) expect(route(s), s).toBe(true);
  for (const s of ['track=x', 'mode=freeroam', 'autoplay=1', 'manual=1', 'capture=1', 'sandbox=x']) expect(parseParams(s).menu, s).toBe(false);
});

it('keeps the menu for player and safeguard settings', () => {
  for (const k of ['quality', 'hud', 'debug', 'feel', 'mobile', 'recovery', 'staleBuild', 'loadGuard', 'startHold']) {
    expect(MENU_PARAMS.has(k), k).toBe(true);
    expect(route(`${k}=1`), k).toBe(false);
    expect(route(`${k}=1`, true), k).toBe(false);
  }
  expect([...MENU_PARAMS].filter((k) => KNOWN_PARAMS.has(k))).toEqual([]);
});

it('treats every unrecognised key as a test route under automation', () => {
  expect(route('builtAtRunTime=1', true)).toBe(true);
  expect(route('utm_source=x&fbclid=1&ref=y', true)).toBe(false);
});

it('finds keys read through aliases, constants, helpers and lists', () => {
  const src: Record<string, string> = {
    'a/flag.ts': "export const FLAG = 'imported';",
    'a/b.ts': `import { FLAG } from './flag';
      const q = ctx.params.raw, num = (k: string) => Number(q.get(k));
      ctx.params?.raw?.get('direct'); q.has('alias'); num('helper'); q.get(FLAG); q.get(\`\${FLAG}.lod\`);
      ['listed'].some((k) => q.has(k)); new URLSearchParams(location.search).get('inline');
      /[?&]pattern=1/.test(location.search); cache.get('ignored'); q.get(\`fam.\${name}\`);`,
  };
  const r = scanParams(Object.keys(src), (f) => src[f] ?? null);
  expect([...r.keys.keys()].sort()).toEqual(['alias', 'direct', 'helper', 'imported', 'imported.lod', 'inline', 'listed', 'pattern']);
  expect([...r.prefixes.keys()]).toEqual(['fam.']);
});

it('lists every query key the source reads', () => {
  const r = scanParams([...sourceFiles('src'), 'index.html']);
  expect(r.keys.size).toBeGreaterThan(300);
  const missing = [...r.keys].filter(([k]) => !isKnownParam(k) && !MENU_PARAMS.has(k) && !SIDE_PARAMS.has(k)).map(([k, f]) => `${k} (${[...f][0]})`);
  for (const [p, f] of r.prefixes) if (!isKnownParam(p)) missing.push(`${p}* (${f})`);
  expect(missing, 'Add these to KNOWN_PARAMS (skips the menu) or MENU_PARAMS (keeps it) in src/ui/core/knownParams.ts').toEqual([]);
});
