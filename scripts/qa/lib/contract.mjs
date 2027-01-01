// Static checks of discovery-contract usage. Mirrors the globs in src/core/registry.ts, src/sim/registry.ts and src/sim/world.ts.
import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import tsDefault from 'typescript';
import { finding, ownerOf } from './common.mjs';

const BUILTIN_SYSTEM_SLOTS = ['materials', 'weather', 'sky', 'lighting', 'water', 'vehicles', 'camera', 'post', 'ui'];
const SYSTEM_SLOTS = [...BUILTIN_SYSTEM_SLOTS, 'entities', 'fx', 'audio'];
const SINGLE = new Set(['controller', 'runtime', 'track', 'builder', 'meta', 'view']);

/** Discovery kind of a repo-relative path, or null. */
export function discoveryKind(f) {
  if (!f.startsWith('src/') || !f.endsWith('.ts')) return null;
  if (f === 'src/sim/kart/controller.ts') return 'controller';
  if (f === 'src/sim/track/runtime.ts') return 'runtime';
  if (/^src\/tracks\/[^/]+\/track\.ts$/.test(f)) return 'track';
  if (/^src\/tracks\/[^/]+\/view\.ts$/.test(f)) return 'view';
  if (/^src\/world\/landmarks\/[^_/][^/]*\/(index|landmark)\.ts$/.test(f)) return 'landmark';
  if (/^src\/world\/landmarks\/[^_/][^/]*\/meta\.ts$/.test(f)) return 'meta';
  const m = f.match(/\.([a-z]+)\.ts$/);
  switch (m?.[1]) {
    case 'hook': return /^(src\/(sim|world)\/.+|src\/tracks\/[^/]+\/[^/]+)$/.test(f) ? 'hook' : 'stray-hook';
    case 'system': case 'module': return 'system';
    case 'sandbox': case 'scene': return 'sandbox';
    case 'layer': case 'builder': case 'entity': case 'world': case 'standalone': return m[1];
    default: return null;
  }
}

const DOM = new Set(['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'requestAnimationFrame', 'HTMLElement', 'HTMLCanvasElement', 'XMLHttpRequest', 'location', 'getComputedStyle', 'devicePixelRatio', 'innerWidth', 'innerHeight']);
const SCENE = new Set(['WebGLRenderer', 'Mesh', 'InstancedMesh', 'Scene', 'Group', 'MeshStandardMaterial', 'MeshBasicMaterial', 'PerspectiveCamera', 'BufferGeometry']);

function declaredNames(sf, ts) {
  const names = new Set();
  const bind = (n) => { if (!n) return; if (ts.isIdentifier(n)) names.add(n.text); else for (const e of n.elements ?? []) bind(e.name); };
  const visit = (n) => {
    if (ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isImportSpecifier(n) || ts.isNamespaceImport(n) || ts.isImportClause(n)) bind(n.name);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return names;
}
const isRef = (n, ts) => {
  const p = n.parent;
  if (ts.isPropertyAccessExpression(p) && p.name === n) return false;
  if ((ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p) || ts.isPropertySignature(p) || ts.isMethodDeclaration(p) || ts.isMethodSignature(p) || ts.isEnumMember(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p)) && p.name === n) return false;
  if (ts.isBindingElement(p) && p.propertyName === n) return false;
  if (ts.isQualifiedName(p) && p.right === n) return false;
  return true;
};

export function scanUsage(file, text, ts = tsDefault) {
  const res = { dom: [], random: [], scene: [], imports: [] };
  if (!/window|document|navigator|Storage|requestAnimationFrame|HTML|XMLHttp|location|getComputedStyle|devicePixelRatio|inner(Width|Height)|randomUUID|getRandomValues|Math\.random|three/.test(text)) return res;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const own = declaredNames(sf, ts);
  let three = false;
  for (const s of sf.statements) {
    if ((ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) && s.moduleSpecifier) {
      const spec = s.moduleSpecifier.text;
      const typeOnly = ts.isImportDeclaration(s) ? !!s.importClause?.isTypeOnly || onlyTypes(s.importClause, ts) : s.isTypeOnly;
      res.imports.push({ spec, typeOnly });
      if (spec.startsWith('three') && !typeOnly) three = true;
    }
  }
  const line = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (n) => {
    if (ts.isImportDeclaration(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n) || (ts.isModuleDeclaration(n))) return;
    if (ts.isTypeQueryNode(n) || (ts.isTypeOfExpression(n))) return;
    if (n.kind >= ts.SyntaxKind.FirstTypeNode && n.kind <= ts.SyntaxKind.LastTypeNode && !ts.isExpressionWithTypeArguments(n)) return;
    if (ts.isIdentifier(n) && DOM.has(n.text) && !own.has(n.text) && isRef(n, ts)) {
      const p = n.parent;
      // `location` is a likely free identifier only when dereferenced.
      if (n.text !== 'location' || (ts.isPropertyAccessExpression(p) && p.expression === n)) res.dom.push({ name: n.text, line: line(n) });
    }
    if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression)) {
      const k = `${n.expression.text}.${n.name.text}`;
      if (['Math.random', 'crypto.randomUUID', 'crypto.getRandomValues'].includes(k) && !own.has(n.expression.text)) res.random.push({ name: k, line: line(n) });
      if (['globalThis', 'self'].includes(n.expression.text) && DOM.has(n.name.text) && n.name.text !== 'location') res.dom.push({ name: k, line: line(n) });
    }
    if (ts.isNewExpression(n)) {
      const e = n.expression, nm = ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : '';
      if (three && SCENE.has(nm)) res.scene.push({ name: nm, line: line(n) });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return res;
}
function onlyTypes(c, ts) {
  const b = c?.namedBindings;
  return !!b && !c.name && ts.isNamedImports(b) && b.elements.length > 0 && b.elements.every((e) => e.isTypeOnly);
}

// ---------- module parsing ----------
function parse(file, text, ts) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const locals = new Map(), imports = new Map(), exports = new Map(), stars = [];
  for (const s of sf.statements) {
    const exported = (s.modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    const isDef = (s.modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
    if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) { locals.set(d.name.text, d.initializer ?? d); if (exported) exports.set(d.name.text, { local: d.name.text }); }
    if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s))) {
      if (s.name) locals.set(s.name.text, s);
      if (exported && isDef) exports.set('default', { node: s });
      else if (exported && s.name) exports.set(s.name.text, { local: s.name.text });
    }
    if (ts.isExportAssignment(s)) exports.set('default', { node: s.expression });
    if (ts.isImportDeclaration(s) && s.importClause && !s.importClause.isTypeOnly) {
      const spec = s.moduleSpecifier.text, c = s.importClause;
      if (c.name) imports.set(c.name.text, { spec, name: 'default' });
      if (c.namedBindings && ts.isNamedImports(c.namedBindings)) for (const e of c.namedBindings.elements) imports.set(e.name.text, { spec, name: (e.propertyName ?? e.name).text });
    }
    if (ts.isExportDeclaration(s) && !s.isTypeOnly) {
      const spec = s.moduleSpecifier?.text;
      if (!s.exportClause) { if (spec) stars.push(spec); }
      else if (ts.isNamedExports(s.exportClause)) for (const e of s.exportClause.elements) { const from = (e.propertyName ?? e.name).text; exports.set(e.name.text, spec ? { spec, name: from } : { local: from }); }
    }
  }
  return { file, sf, locals, imports, exports, stars, text, ts };
}

function resolver(read, has, ts) {
  const cache = new Map();
  const mod = (f) => { if (!cache.has(f)) cache.set(f, parse(f, read(f), ts)); return cache.get(f); };
  const resolveSpec = (from, spec) => {
    if (!spec.startsWith('.') && !spec.startsWith('/src/')) return null;
    const b = spec.startsWith('/') ? spec.slice(1) : posix.join(posix.dirname(from), spec);
    return [b, `${b}.ts`, b.replace(/\.js$/, '.ts'), `${b}/index.ts`].find((c) => c.endsWith('.ts') && has(c)) ?? null;
  };
  const unwrap = (n) => { while (n && (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression?.(n) || ts.isTypeAssertionExpression(n) || ts.isNonNullExpression(n))) n = n.expression; return n; };
  /** -> { m, node, via } */
  function exp(m, name, d = 0) {
    if (d > 8) return null;
    const e = m.exports.get(name);
    if (e?.node) return val(m, e.node, d + 1);
    if (e?.local) return local(m, e.local, d + 1);
    if (e?.spec) { const f = resolveSpec(m.file, e.spec); return f ? exp(mod(f), e.name, d + 1) ?? { opaque: f } : { opaque: e.spec }; }
    return null;
  }
  function local(m, name, d) {
    if (m.locals.has(name)) { const n = m.locals.get(name); return val(m, n, d + 1); }
    const i = m.imports.get(name), f = i && resolveSpec(m.file, i.spec);
    return f ? exp(mod(f), i.name, d + 1) : null;
  }
  function val(m, n, d) {
    n = unwrap(n);
    if (!n || d > 12) return null;
    if (ts.isIdentifier(n) && (m.locals.has(n.text) || m.imports.has(n.text))) return local(m, n.text, d + 1) ?? { m, node: n };
    return { m, node: n };
  }
  return { mod, resolveSpec, unwrap, exp, val };
}

function returned(fn, ts) {
  const b = fn.body;
  if (!b) return null;
  if (!ts.isBlock(b)) return b;
  for (const s of [...b.statements].reverse()) if (ts.isReturnStatement(s)) return s.expression ?? null;
  return null;
}

/** Extract descriptor(s) from a resolved default export. */
function describe(r, R, depth = 0) {
  if (!r || !r.node || depth > 4) return [{ opaque: true }];
  const { m, node } = r, ts = m.ts;
  if (ts.isArrayLiteralExpression(node)) return node.elements.flatMap((e) => describe(R.val(m, e, 0), R, depth + 1).map((x) => ({ ...x, inArray: true })));
  const isFn = ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node);
  if (isFn) {
    const body = returned(node, ts);
    const inner = body ? describe(R.val(m, body, 0), R, depth + 1) : [{ opaque: true }];
    return inner.map((x) => ({ ...x, factory: true }));
  }
  if (ts.isCallExpression(node)) {
    const callee = ts.isIdentifier(node.expression) ? node.expression.text : '';
    if (callee === 'stub' && /fallback/.test(m.file) && ts.isStringLiteralLike(node.arguments[0])) {
      const slot = node.arguments[0].text;
      return [{ stub: true, id: slot, slot, from: m.file, call: true }];
    }
    if (/Stub$/.test(callee)) {
      const arg = node.arguments[0] && ts.isStringLiteralLike(node.arguments[0]) ? node.arguments[0].text : undefined;
      return [{ stub: true, id: arg, slot: arg ?? callee.replace(/Stub$/, ''), from: m.file, call: true }];
    }
    // defineX({...}) style wrappers.
    const arg = node.arguments.map((a) => R.unwrap(a)).find((a) => ts.isObjectLiteralExpression(a));
    if (arg) return describe({ m, node: arg }, R, depth + 1).map((x) => ({ ...x, call: true }));
    // adapt(meta) style wrappers usually keep the wrapped id.
    const first = node.arguments[0] && R.val(m, node.arguments[0], 0);
    if (first?.node && (ts.isObjectLiteralExpression(first.node) || ts.isCallExpression(first.node))) {
      const [w] = describe(first, R, depth + 1);
      if (typeof w.id === 'string') return [{ id: w.id, views: w.views, call: true, partial: true, from: m.file }];
    }
    const c = R.val(m, node.expression, 0);
    if (c?.node && (ts.isArrowFunction(c.node) || ts.isFunctionDeclaration(c.node) || ts.isFunctionExpression(c.node))) {
      const body = returned(c.node, ts);
      if (body) return describe(R.val(c.m, body, 0), R, depth + 1).map((x) => ({ ...x, call: true, partial: true, factory: x.factory }));
    }
    return [{ opaque: true, call: true }];
  }
  if (!ts.isObjectLiteralExpression(node)) return [{ opaque: true }];
  return [{ ...props({ m, node }, R, depth), from: m.file, size: node.getWidth(m.sf) }];
}

function literal(m, n, R) {
  const ts = m.ts, r = R.val(m, n, 0);
  if (!r?.node) return undefined;
  const v = r.node;
  if (ts.isStringLiteralLike(v)) return v.text;
  if (ts.isNumericLiteral(v)) return Number(v.text);
  if (ts.isPrefixUnaryExpression(v) && v.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(v.operand)) return -Number(v.operand.text);
  if (v.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (v.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isArrayLiteralExpression(v)) return v.elements.map((e) => literal(r.m, e, R));
  if (ts.isObjectLiteralExpression(v)) return { __obj: r };
  return undefined;
}

function props({ m, node }, R, depth) {
  const ts = m.ts;
  let o = { keys: [] };
  const opaqueKeys = [];
  for (const p of node.properties) {
    if (ts.isSpreadAssignment(p)) {
      const [s] = describe(R.val(m, p.expression, 0), R, depth + 1);
      if (s.opaque || s.partial) o.partial = true;
      const keys = [...o.keys, ...(s.keys ?? [])];
      o = { ...o, ...Object.fromEntries(Object.entries(s).filter(([k]) => ['id', 'slot', 'stub', 'priority', 'replaces', 'types', 'views', 'builder', 'layout', 'fallbackDefault'].includes(k))), keys };
      continue;
    }
    const k = p.name && (ts.isIdentifier(p.name) || ts.isStringLiteralLike(p.name)) ? p.name.text : null;
    if (!k) continue;
    o.keys.push(k);
    const init = ts.isPropertyAssignment(p) ? p.initializer : ts.isShorthandPropertyAssignment(p) ? p.name : null;
    if (!init) continue;
    if (k === 'worker') {
      const w = literal(m, init, R)?.__obj; const b = w && w.node.properties.find((q) => q.name?.text === 'builder');
      if (b?.initializer) o.builder = literal(w.m, b.initializer, R);
      continue;
    }
    if (k === 'views') {
      const w = literal(m, init, R)?.__obj;
      if (w) o.views = w.node.properties.map((q) => q.name?.text).filter(Boolean);
      continue;
    }
    if (!['id', 'slot', 'stub', 'priority', 'replaces', 'types', 'layout', 'fallbackDefault'].includes(k)) continue;
    const v = literal(m, init, R);
    if (v === undefined || v?.__obj) { opaqueKeys.push(k); delete o[k]; } else o[k] = v;
  }
  if (opaqueKeys.length) o.opaqueKeys = opaqueKeys;
  return o;
}

const REQUIRED = { controller: [], runtime: [], hook: ['id'], track: ['id'], system: ['id'], layer: ['id', 'lodDistances'], builder: ['build'], world: ['id'], entity: ['types', 'create'], sandbox: ['id', 'build'], standalone: ['id', 'mount'] };

/**
 * Check contract usage. `files` is a list of repo paths, `read(path)` returns source text.
 * Runtime-resolved descriptors may be supplied in `resolved` (Map file -> descriptors) for modules static analysis cannot read.
 */
export function checkContract(files, read, { ts = tsDefault, resolved } = {}) {
  const set = new Set(files.filter((f) => f.startsWith('src/') && f.endsWith('.ts')));
  const R = resolver(read, (f) => set.has(f), ts);
  const out = [], mods = [];
  const add = (sev, rule, file, msg) => out.push(finding('contract', sev, rule, msg, { file }));

  for (const file of [...set].sort()) {
    const kind = discoveryKind(file);
    if (!kind) continue;
    if (kind === 'stray-hook') { add('fail', 'misplaced-hook', file, '*.hook.ts is only discovered under src/sim/**, src/world/** or directly in src/tracks/<id>/'); continue; }
    let m;
    try { m = R.mod(file); } catch (e) { add('warn', 'unparsed', file, e.message); continue; }
    const lenient = kind === 'landmark' || kind === 'meta';
    if (!m.exports.has('default')) {
      add(lenient ? 'warn' : 'fail', 'no-default-export', file, `${kind} entry has no default export, so the engine ignores it`);
      mods.push({ file, kind, missing: true });
      continue;
    }
    let r = null;
    try { r = R.exp(m, 'default'); } catch {}
    let ds = r?.opaque ? [{ opaque: true, from: r.opaque }] : describe(r, R);
    if (ds.some((d) => d.inArray) && SINGLE.has(kind)) add(kind === 'view' ? 'warn' : 'fail', 'array-export', file, `${kind} expects a single default export${kind === 'view' ? '; only the first entry is used' : ''}`);
    if (resolved?.get(file)?.length) ds = resolved.get(file).map((x, i) => { const d = ds[i] ?? {}; return d.opaque || d.partial || d.opaqueKeys || !ds[i] ? { ...d, ...x, opaque: false, partial: false, call: true, opaqueKeys: undefined } : d; });
    for (const d of ds) {
      mods.push({ file, kind, ...d });
      if (d.opaque || d.partial || d.call) continue;
      if ((kind === 'controller' || kind === 'runtime') && !d.factory) { add('fail', 'wrong-shape', file, `${kind} must default-export a factory function`); continue; }
      if (kind === 'controller' || kind === 'runtime') continue;
      if (d.factory && kind !== 'system') { add('fail', 'wrong-shape', file, `${kind} must default-export an object${kind === 'layer' || kind === 'hook' ? ' (or array)' : ''}; only systems may be factories`); continue; }
      const miss = (REQUIRED[kind] ?? []).filter((k) => !d.keys.includes(k));
      if (miss.length) add('fail', 'wrong-shape', file, `${kind} default export lacks ${miss.join(', ')}`);
      if (kind === 'track' && !d.keys.includes('main') && !d.keys.includes('createRuntime')) add('fail', 'wrong-shape', file, 'TrackDef needs `main` or `createRuntime`');
      if (kind === 'layer' && !d.keys.includes('build') && !d.keys.includes('worker')) add('fail', 'wrong-shape', file, 'layer has neither build() nor worker');
      if (kind === 'landmark' && ['id', 'origin', 'build'].some((k) => !d.keys.includes(k)) && (file.endsWith('/landmark.ts') || d.keys.includes('origin'))) add('warn', 'wrong-shape', file, 'landmark export lacks id, origin or build and is ignored');
    }
  }

  const live = mods.filter((d) => !d.missing && !d.opaque);
  const scope = (d) => (d.kind === 'hook' && d.file.startsWith('src/tracks/') ? d.file.split('/')[2] : '');
  const byKind = (k) => live.filter((d) => d.kind === k);
  const group = (xs, key) => { const g = new Map(); for (const x of xs) for (const k of [key(x)].flat()) if (typeof k === 'string' && k) g.set(k, [...(g.get(k) ?? []), x]); return g; };
  const names = (xs) => [...new Set(xs.map((x) => x.file))].join(', ');

  // Duplicates among real modules.
  for (const kind of ['hook', 'track', 'system', 'layer', 'landmark', 'meta', 'world', 'sandbox', 'standalone', 'entity']) {
    const real = byKind(kind).filter((d) => !d.stub && !d.partial);
    for (const [id, xs] of group(real, (d) => (kind === 'entity' ? d.types ?? [] : d.id))) {
      if (xs.length < 2) continue;
      const clash = kind === 'hook' ? xs.filter((x, i) => xs.some((y, j) => i !== j && (!scope(x) || !scope(y) || scope(x) === scope(y)))) : xs;
      if (clash.length > 1) add('fail', 'duplicate-id', clash.at(-1).file, `duplicate ${kind} id '${id}': ${names(clash)}`);
    }
  }
  for (const [slot, xs] of group(byKind('system').filter((d) => !d.stub && !d.partial), (d) => d.slot)) {
    if (xs.length < 2) continue;
    const ranked = [...xs].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    const tie = (ranked[0].priority ?? 0) === (ranked[1].priority ?? 0);
    const [win, lose] = ranked;
    add(tie ? 'fail' : 'warn', 'duplicate-slot', lose.file, `system slot '${slot}' is claimed ${xs.length} times (${names(xs)}); only ${win.file} runs${tie ? ' (equal priority, first path wins)' : ` (priority ${win.priority})`}`);
  }
  const fb = byKind('standalone').filter((d) => d.fallbackDefault);
  if (fb.length > 1) add('warn', 'duplicate-slot', fb[1].file, `several standalone modules set fallbackDefault: ${names(fb)}`);
  for (const [dir, xs] of group(byKind('landmark'), (d) => posix.dirname(d.file))) if (new Set(xs.map((x) => x.file)).size > 1) add('warn', 'duplicate-entry', `${dir}/landmark.ts`, 'both index.ts and landmark.ts exist; keep one');

  // Stub replacement.
  const systems = byKind('system');
  const realSys = systems.filter((d) => !d.stub);
  const known = new Set([...SYSTEM_SLOTS, 'ground']);
  for (const d of live) if (d.stub && (d.kind === 'system' || d.kind === 'layer')) { if (d.slot) known.add(d.slot); if (d.id) known.add(d.id); }
  const unsure = mods.some((d) => ['system', 'layer'].includes(d.kind) && (d.opaque || d.partial || d.opaqueKeys));
  const claimed = new Set(realSys.flatMap((d) => [d.slot, ...(Array.isArray(d.replaces) ? d.replaces : [])]).filter(Boolean));
  const stubSlots = new Map(BUILTIN_SYSTEM_SLOTS.map((s) => [s, s]));
  for (const d of systems) if (d.stub && d.slot) stubSlots.set(d.id ?? d.slot, d.slot);
  for (const d of realSys) {
    const slot = stubSlots.get(d.id) ?? ([...stubSlots.values()].includes(d.id) ? d.id : undefined);
    if (!d.slot && !d.partial && !d.opaqueKeys?.includes('slot') && slot && !claimed.has(slot) && !claimed.has(d.id)) add('fail', 'stub-not-replaced', d.file, `system '${d.id}' has no slot, so the '${slot}' placeholder keeps running beside it; set slot: '${slot}' or replaces: ['${slot}']`);
    if (!d.stub && Array.isArray(d.replaces) && !unsure) for (const t of d.replaces) {
      if (typeof t !== 'string' || known.has(t)) continue;
      const target = live.find((x) => (x.kind === 'system' || x.kind === 'layer') && !x.stub && (x.slot === t || x.id === t));
      add('warn', 'replaces-noop', d.file, target ? `replaces '${t}' targets a non-stub (${target.file}); replaces only removes stubs` : `replaces '${t}' matches no placeholder slot or id`);
    }
  }
  // A filled-in placeholder that still carries the stub flag.
  for (const d of live) {
    if (!d.stub || !['system', 'layer', 'hook', 'entity'].includes(d.kind) || d.from !== d.file) continue;
    if (d.size > 600) add('warn', 'stub-flag-left', d.file, `${d.kind} '${d.id ?? '?'}' has an implementation but is still marked stub: true`);
  }
  const hooks = byKind('hook');
  for (const d of hooks) {
    const folder = d.file.match(/^src\/sim\/(ai|items|race)\//)?.[1];
    if (folder && !d.partial && !d.opaqueKeys && !hooks.some((h) => (h.slot ?? h.id) === folder && !scope(h))) add('warn', 'stub-not-replaced', d.file, `hook '${d.id}' lives in src/sim/${folder} but no hook claims slot '${folder}', so the placeholder ${folder} hook also runs`);
  }

  // Wiring.
  for (const d of byKind('layer')) if (typeof d.builder === 'string') {
    const b = 'src/' + d.builder.replace(/^\/?(src\/)?/, '');
    if (!set.has(b) || !b.endsWith('.builder.ts')) add('fail', 'missing-builder', d.file, `worker builder '${d.builder}' not found (must be a src/**/*.builder.ts file)`);
  }
  for (const d of mods.filter((x) => x.kind === 'view' || (x.kind === 'hook' && scope(x)))) {
    const dir = posix.dirname(d.file);
    if (!set.has(`${dir}/track.ts`) && dir !== 'src/tracks/greybox') add('warn', 'orphan-entry', d.file, `${dir}/track.ts does not exist, so this ${d.kind} never runs`);
  }

  // Code present in a feature folder that discovery cannot reach.
  const expect = { 'src/sim/kart': 'src/sim/kart/controller.ts', 'src/sim/track': 'src/sim/track/runtime.ts', 'src/sim/ai': '*.hook.ts', 'src/sim/items': '*.hook.ts', 'src/sim/race': '*.hook.ts' };
  const folders = new Map();
  for (const f of set) {
    if (/\.(test|d)\.ts$/.test(f)) continue;
    const k = f.match(/^(src\/(?:sim\/(?:kart|track|ai|items|race)|tracks\/[^/]+|(?:audio|ui|vehicles|camera|perf)|render\/fx|world\/(?:crowds|traffic|transit|vegetation|buildings|roads|interiors)))\//)?.[1];
    if (k) folders.set(k, [...(folders.get(k) ?? []), f]);
  }
  const unwired = [...folders].filter(([dir, fs]) => {
    const need = expect[dir];
    if (need?.endsWith('/controller.ts') || need?.endsWith('/runtime.ts')) return !set.has(need);
    if (dir.startsWith('src/tracks/')) return !mods.some((d) => d.file.startsWith(dir + '/'));
    return !mods.some((d) => d.file.startsWith(dir + '/') && !d.stub && !d.missing && d.kind !== 'sandbox') && fs.some((f) => !discoveryKind(f));
  });
  if (unwired.length) {
    // Something outside the folder may import it, which counts as wired.
    const reached = reachable(set, mods.filter((d) => !d.stub && !d.missing).map((d) => d.file), read, R);
    for (const [dir, fs] of unwired) {
      const need = expect[dir];
      const exact = need && !need.startsWith('*');
      if (!exact && fs.some((f) => reached.has(f) && !discoveryKind(f))) continue;
      if (exact && fs.some((f) => reached.has(f))) { add('info', 'unwired', fs[0], `${need} is absent; code here is reached through another entry`); continue; }
      const want = need ?? (dir.startsWith('src/tracks/') ? `${dir}/track.ts` : 'a non-stub *.system.ts or *.layer.ts');
      const file = fs.find((f) => f === `${dir}/index.ts`) ?? fs[0];
      add('warn', 'unwired', file, `${dir}/ has ${fs.length} source file(s) but the game cannot reach them; add ${want}`);
    }
  }
  return { findings: out, modules: mods.map(({ keys, size, from, ...d }) => ({ ...d, owner: ownerOf(d.file) })) };
}

/** Files imported (statically or dynamically) from the given entries. Regex-based for speed. */
function reachable(set, roots, read, R, all = set) {
  const seen = new Set(roots), q = [...roots];
  while (q.length) {
    const f = q.pop();
    let text; try { text = read(f); } catch { continue; }
    text = text.replace(/^\s*(?:import|export)\s+type\s[^;]*?from\s*['"][^'"]+['"]/gm, '');
    for (const m of text.matchAll(/(?:from\s*|import\s*\(?\s*|new URL\(\s*)['"]([^'"]+)['"]/g)) {
      const t = R.resolveSpec(f, m[1]);
      if (t && !seen.has(t)) { seen.add(t); q.push(t); }
    }
    if (!text.includes('import.meta.glob') || /^src\/(core\/registry|sim\/(registry|world)|world\/engine\/tile\.worker)\.ts$/.test(f)) continue;
    const dir = posix.dirname(f);
    for (const call of text.matchAll(/import\.meta\.glob(?:<[^(]*?>)?\s*(?:<[^>]*>)?\s*\(([^)]*)/g)) {
      for (const [, pat] of call[1].matchAll(/['"]([^'"]+)['"]/g)) {
        if (pat.startsWith('!')) continue;
        const abs = pat.startsWith('/') ? pat.slice(1) : posix.join(dir, pat);
        const prefix = abs.slice(0, abs.search(/[*[?{]|$/));
        const suffix = abs.split(/[*}\]]/).at(-1);
        for (const g of all) if (g.startsWith(prefix) && g.endsWith(suffix) && !seen.has(g)) { seen.add(g); q.push(g); }
      }
    }
  }
  return seen;
}

/** Does any changed file feed the running game? Conservative for non-code and deleted files. */
export function affectsGame(root, files, changed) {
  const all = new Set(files), set = new Set(files.filter((f) => f.startsWith('src/') && /\.ts$/.test(f)));
  const live = changed.filter((f) => !/^(tools|attribution|docs|tests)\/|\.md$|\.test\.ts$|^scripts\/(?!assets\/)/.test(f));
  if (!live.length) return false;
  if (live.some((f) => !f.startsWith('src/') || !all.has(f))) return true;
  const read = (f) => (set.has(f) ? readFileSync(join(root, f), 'utf8') : '');
  const R = { resolveSpec: (from, spec) => { if (!/^(\.|\/src\/)/.test(spec)) return null; spec = spec.split('?')[0]; const b = spec.startsWith('/') ? spec.slice(1) : posix.join(posix.dirname(from), spec); return [b, `${b}.ts`, b.replace(/\.js$/, '.ts'), `${b}/index.ts`].find((c) => all.has(c)) ?? null; } };
  const roots = ['src/app/entry.ts', 'src/app/main.ts', ...[...set].filter((f) => discoveryKind(f) && discoveryKind(f) !== 'stray-hook'), ...[...set].filter((f) => f.startsWith('src/world/engine/'))];
  const reached = reachable(set, roots, read, R, all);
  return live.some((f) => reached.has(f));
}

export function checkRepoContract(root, files, opts) {
  return checkContract(files, (f) => readFileSync(join(root, f), 'utf8'), opts);
}
