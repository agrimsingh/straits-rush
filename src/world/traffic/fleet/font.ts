/** 5x7 LED glyphs, one hex byte per column, bit 0 at the top. */
const SRC = 'A7e1111117eB7f49494936C3e41414122D7f4141221cE7f49494941F7f09090901G3e4149497aH7f0808087fI00417f4100J2040413f01K7f08142241L7f40404040M7f020c027fN7f0408107fO3e4141413eP7f09090906Q3e4151215eR7f09192946S4649494931T01017f0101U3f4040403fV1f2040201fW3f4038403fX6314081463Y0708700807Z6151494543' +
  '03e5149453e100427f40002426151494632141454b3141814127f105274545453963c4a49493070171090508336494949369064949291e-0808080808.0060600000/2010080402&3649552250\'0005030000(001c224100)0041221c00,0050300000:0036360000';
const glyphs = new Map<string, number[]>();
for (let i = 0; i + 11 <= SRC.length; i += 11) glyphs.set(SRC[i], [0, 1, 2, 3, 4].map((k) => parseInt(SRC.substr(i + 1 + k * 2, 2), 16)));

/** Columns of a string with one blank column between glyphs. */
export function columns(s: string, bold = false): number[] {
  const out: number[] = [];
  for (const ch of s.toUpperCase()) {
    const g = glyphs.get(ch);
    if (!g) { out.push(0, 0, 0); continue; }
    let a = 0, b = 4;
    while (a < 4 && !g[a]) a++;
    while (b > a && !g[b]) b--;
    const c = g.slice(a, b + 1);
    if (bold) { out.push(c[0]); for (let i = 1; i <= c.length; i++) out.push((c[i] ?? 0) | c[i - 1]); } else out.push(...c);
    out.push(0);
  }
  out.pop();
  return out;
}
