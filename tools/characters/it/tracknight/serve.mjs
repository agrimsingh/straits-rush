#!/usr/bin/env node
// Serves packs to the game: node tools/characters/it/tracknight/serve.mjs <dir> [--port=5295], then ?tracknight=http://127.0.0.1:5295/<file>.pack.bin
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve, sep } from 'node:path';

const args = process.argv.slice(2), root = resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const port = Number(args.find((a) => a.startsWith('--port='))?.slice(7) ?? 5295);
createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Cache-Control', 'no-store');
  const f = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(root + sep) || !f.endsWith('.pack.bin') || !existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': statSync(f).size });
  createReadStream(f).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`serving ${root} on http://127.0.0.1:${port}`));
