// Regenerates attribution/landmarks.md: npm run headless -- src/world/landmarks/_kit/attribution.ts
import { writeFileSync } from 'node:fs';
import { authoredMetas } from './api';
import { scanSources } from './bake/scans';

const out = ['# Landmarks', '', 'All landmark models were built for this game. Footprints are derived from OpenStreetMap data © OpenStreetMap contributors (ODbL 1.0). Dimensions come from the published sources below; photographs were used as visual reference, except where an entry below says one was adapted for a texture or lighting pattern.', ''];
for (const m of authoredMetas()) {
  out.push(`## ${m.name}`, '');
  for (const s of m.sources) out.push(`- ${s.url ? `[${s.title}](${s.url})` : s.title}${s.license ? ` (${s.license})` : ''}${s.note ? ` — ${s.note}` : ''}`);
  out.push('');
}
out.push('## Shared scanned surfaces', '');
for (const s of scanSources()) out.push(`- [${s.title}](${s.url}) (${s.license})`);
out.push('');
writeFileSync('attribution/landmarks.md', out.join('\n'));
