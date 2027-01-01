// Production build with benchmark-only instrumentation. Source files are not modified.
import path from 'node:path';
import fs from 'node:fs';
import { build, preview } from 'vite';

const ENTRY = /(\.(system|module|layer|entity|hook)\.ts$)|(\/src\/tracks\/[^/]+\/view\.ts$)|(\/src\/world\/landmarks\/[^_/][^/]*\/(index|landmark)\.ts$)|(\/src\/sim\/kart\/controller\.ts$)/;

export function instrument(root, hooks = true) {
  const hooksFile = path.join(root, 'src/perf/probe/hooks.ts');
  return {
    name: 'perf-instrument',
    enforce: 'post',
    transform(code, id) {
      if (id.startsWith('\0')) return;
      if (id === path.join(root, 'src/app/main.ts')) return { code: `import ${JSON.stringify(path.join(root, 'src/perf/probe/probe.ts'))};\nimport { holdLoop as __perfHold } from ${JSON.stringify(hooksFile)};\n${code.replace(/(const (\w+) = new App\([^;]*\);?)/, '$1;__perfHold($2);')}`, map: null };
      if (hooks && id === path.join(root, 'src/core/registry.ts')) {
        const re = /async function loadSystems\(/;
        if (!re.test(code)) return;
        return { code: `import { wrapAll as __perfWrapAll } from ${JSON.stringify(hooksFile)};\n${code.replace(re, 'function loadSystems(...a) { return __perfWrapAll(__loadSystems(...a)); }\nasync function __loadSystems(')}`, map: null };
      }
      if (!hooks || !id.startsWith(path.join(root, 'src/')) || id.includes('/src/perf/') || !ENTRY.test(id)) return;
      const rel = JSON.stringify(path.relative(root, id));
      const imp = `import { wrapModule as __perfWrap } from ${JSON.stringify(hooksFile)};\n`;
      // Transformed output expresses the default export in one of a few shapes.
      let m;
      if ((m = code.match(/export\s*\{([^}]*)\}\s*;?\s*$/)) && /(^|[\s,])([\w$]+)\s+as\s+default\b/.test(m[1])) {
        const name = m[1].match(/(?:^|[\s,])([\w$]+)\s+as\s+default\b/)[1];
        const spec = m[1].replace(new RegExp(`${name.replace(/\$/g, '\\$')}\\s+as\\s+default\\b`), '__perfDefault as default');
        return { code: `${imp}${code.slice(0, m.index)}const __perfDefault = __perfWrap(${rel}, ${name});\nexport {${spec}};`, map: null };
      }
      if ((m = code.match(/^export default\s+(?:async\s+)?(?:function\s*\*?|class)\s+([\w$]+)/m)) && m[1] !== 'extends') {
        return { code: `${imp}${code.replace(/^export default\s+/m, '')}\nconst __perfDefault = __perfWrap(${rel}, ${m[1]});\nexport default __perfDefault;`, map: null };
      }
      if (/^export default\s/m.test(code)) return { code: `${imp}${code.replace(/^export default\s/m, 'const __perfOrig = ')}\n;\nexport default __perfWrap(${rel}, __perfOrig);`, map: null };
    },
  };
}

export async function buildAndServe(root, { rebuild = true, hooks = true } = {}) {
  root = fs.realpathSync(root);
  const outDir = path.join(root, 'out/perf/dist');
  // outDir stays relative: the asset index plugin joins it onto the root.
  const cfg = { root, configFile: path.join(root, 'vite.config.ts'), logLevel: 'error', build: { outDir: path.relative(root, outDir), emptyOutDir: true } };
  if (rebuild || !fs.existsSync(outDir)) {
    try { await build({ ...cfg, plugins: [instrument(root, hooks)] }); }
    catch (e) {
      if (!hooks) throw e;
      console.warn('[perf] instrumented build failed, retrying without module hooks:', String(e.message ?? e).slice(0, 300));
      await build({ ...cfg, plugins: [instrument(root, false)] });
    }
  }
  const server = await preview({ ...cfg, preview: { port: 5300 + Math.floor(Math.random() * 400), host: '127.0.0.1' } });
  return { url: server.resolvedUrls.local[0].replace(/\/$/, ''), outDir, close: () => new Promise((r) => { server.httpServer.closeAllConnections?.(); server.httpServer.close(r); }) };
}
