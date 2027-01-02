import { createHash } from 'node:crypto';

/**
 * Stamps a production build with an id taken from its hashed output names, so rebuilding the same
 * code keeps the id. The page carries it in a meta tag and `build.json` tells open pages what is deployed.
 */
export function buildIdPlugin() {
  return {
    name: 'build-id',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const page = bundle['index.html'];
        if (!page || page.type !== 'asset') return;
        const names = Object.keys(bundle).filter((n) => n !== 'index.html').sort();
        const id = createHash('sha256').update(names.join('\n')).digest('hex').slice(0, 12);
        page.source = String(page.source).replace('</head>', `<meta name="build-id" content="${id}"></head>`);
        this.emitFile({ type: 'asset', fileName: 'build.json', source: JSON.stringify({ id }) });
      },
    },
  };
}
