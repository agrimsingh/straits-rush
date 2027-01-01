// Mapping blind critic choices back to the candidates.
import type { Key, KeyPair, Side } from './pack';

export type Choice = 'A' | 'B' | 'tie';
export interface Verdict { choices: Record<string, Choice>; overall?: Choice; packId?: string }

export function choice(v: unknown): Choice | null {
  const s = String(v ?? '').replace(/[*_`"'!]/g, '').replace(/[.]$/, '').trim().toLowerCase();
  if (/^(option |candidate |side )?a( wins)?$/.test(s)) return 'A';
  if (/^(option |candidate |side )?b( wins)?$/.test(s)) return 'B';
  if (/^(tie|tied|draw|equal|same|=|t|neither)$/.test(s)) return 'tie';
  return null;
}
const must = (v: unknown, where: string): Choice => {
  const c = choice(v);
  if (!c) throw new Error(`'${v}' is not a choice for ${where}; use A, B or tie`);
  return c;
};
const OVERALL = /^(overall|winner|all|\*|verdict)$/i;

function fromJson(j: any): Verdict {
  const v: Verdict = { choices: {} };
  const add = (k: string, c: unknown) => {
    if (c === '' || c === null || c === undefined) return;
    if (typeof c === 'object') c = (c as any).choice ?? (c as any).winner ?? (c as any).pick;
    if (OVERALL.test(k)) v.overall = must(c, k); else v.choices[k] = must(c, `pair ${k}`);
  };
  if (Array.isArray(j)) j.forEach((x, i) => (x && typeof x === 'object' ? add(String(x.id ?? x.pair ?? i + 1), x) : add(String(i + 1), x)));
  else {
    if (j.packId) v.packId = String(j.packId);
    const inner = j.choices ?? j.pairs ?? j.verdicts;
    if (inner) { const sub = fromJson(inner); v.choices = sub.choices; v.overall = sub.overall; }
    for (const [k, c] of Object.entries(j)) if (OVERALL.test(k) || (!inner && !['packId', 'notes', 'comment', 'comments'].includes(k))) add(k, c);
  }
  return v;
}

/** Accepts 'A', '1=A,2=tie', 'A,B,tie', a filled review.md, a verdict with a `winner:` line, or JSON. */
export function parseVerdict(text: string): Verdict {
  const t = text.trim();
  if (!t) throw new Error('empty verdict');
  if (/^[[{]/.test(t)) return fromJson(JSON.parse(t));
  const whole = choice(t);
  if (whole) return { choices: {}, overall: whole };
  const v: Verdict = { choices: {} };

  if (!t.includes('\n') && !t.startsWith('|')) {
    const toks = t.split(/[\s,;]+/).filter(Boolean);
    if (toks.every((x) => choice(x))) { toks.forEach((x, i) => (v.choices[String(i + 1)] = choice(x)!)); return v; }
    if (toks.every((x) => /^[^=:]+[=:].+$/.test(x))) {
      for (const x of toks) { const [, k, c] = /^([^=:]+)[=:](.+)$/.exec(x)!; if (OVERALL.test(k)) v.overall = must(c, k); else v.choices[k] = must(c, `pair ${k}`); }
      return v;
    }
  }

  let col = -1;
  const inTable: string[] = [];
  for (const raw of t.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('|')) {
      const cells = line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      if (/^pair|^id$|^#$/i.test(cells[0])) { col = cells.findIndex((c) => /^(choice|winner|pick|verdict)$/i.test(c)); continue; }
      const id = /^(?:pair[- ]?)?(\d+)$/i.exec(cells[0]);
      if (!id || col < 0) continue;
      inTable.push(id[1]);
      if (cells[col]) v.choices[id[1]] = must(cells[col], `pair ${id[1]}`);
      continue;
    }
    col = -1;
    const clean = line.replace(/^[-*>#\s]+/, '').replace(/\*\*|__|`/g, '');
    let m = /^pack(?:Id)?:\s*(\w+)/i.exec(clean);
    if (m) { v.packId = m[1]; continue; }
    m = /^(?:overall(?:\s+(?:winner|choice|verdict))?|winner|choice|verdict)\s*(?:\([^)]*\))?\s*[:=]\s*(.+)$/i.exec(clean);
    if (m) {
      const lead = /^(a|b|tie|draw)\s*(?:$|[([,:;.–—-]|wins?\b|because\b)/i.exec(m[1].trim());
      const c = choice(m[1]) ?? (lead ? choice(lead[1]) : null);
      if (c && !v.overall) v.overall = c;
      continue;
    }
    m = /^(pair|item)?[- #]*(\d+)\s*([:=.)|])\s*(.+)$/i.exec(clean);
    if (m) {
      const exact = choice(m[4]), lead = (m[1] || m[3] === ':' || m[3] === '=') && /^(A|B|tie)\s*(?:[([,;–—]|-\s|wins?\b)/.exec(m[4]);
      const c = exact ?? (lead ? choice(lead[1]) : null);
      if (c) v.choices[m[2]] ??= c;
    }
  }
  if (!v.overall && !Object.keys(v.choices).length) throw new Error(inTable.length ? 'the review form has no choices filled in' : `no A/B/tie choices found in the verdict`);
  return v;
}

export interface Revealed {
  packId: string; labels: Record<Side, string>;
  pairs: { id: string; name: string; choice: Choice | null; winner: Side | 'tie' | null; winnerLabel: string | null; A: string; B: string }[];
  tally: { one: number; two: number; tie: number; missing: number };
  overall?: { choice: Choice; winner: Side | 'tie'; winnerLabel: string };
  /** Candidate ahead overall: the overall verdict if usable, else the majority of pairs. */
  result: Side | 'tie'; resultLabel: string; basis: 'overall' | 'majority';
}

const findPair = (key: Key, k: string): KeyPair | undefined => {
  const id = k.replace(/^pair[- ]?/i, '');
  return key.pairs.find((p) => p.id === id || (/^\d+$/.test(id) && Number(p.id) === Number(id))) ?? key.pairs.find((p) => p.name === k);
};

export function reveal(key: Key, v: Verdict): Revealed {
  if (key.tool !== 'ab' || !Array.isArray(key.pairs)) throw new Error('this is not an ab key file');
  if (v.packId && v.packId !== key.packId) throw new Error(`verdict belongs to pack ${v.packId}, but the key is for pack ${key.packId}`);
  const got = new Map<string, Choice>();
  for (const [k, c] of Object.entries(v.choices)) {
    const p = findPair(key, k);
    if (!p) throw new Error(`the key has no pair '${k}'`);
    got.set(p.id, c);
  }
  if (!got.size && key.pairs.length === 1 && v.overall) got.set(key.pairs[0].id, v.overall);
  const side = (p: KeyPair, c: Choice): Side | 'tie' => (c === 'tie' ? 'tie' : p[c]);
  const lab = (s: Side | 'tie') => (s === 'tie' ? 'tie' : key.labels[s]);
  const consistent = key.mode === 'consistent' || key.pairs.length === 1;
  if (v.overall && !consistent && !got.size) throw new Error('A and B were shuffled per pair, so one overall letter means nothing; give a choice per pair (e.g. 1=A,2=B)');
  const tally = { one: 0, two: 0, tie: 0, missing: 0 };
  const pairs = key.pairs.map((p) => {
    const c = got.get(p.id) ?? null, w = c ? side(p, c) : null;
    tally[w ?? 'missing']++;
    return { id: p.id, name: p.name, choice: c, winner: w, winnerLabel: w && lab(w), A: key.labels[p.A], B: key.labels[p.B] };
  });
  const overall = v.overall && consistent && key.pairs[0] ? { choice: v.overall, winner: side(key.pairs[0], v.overall), winnerLabel: lab(side(key.pairs[0], v.overall)) } : undefined;
  const result = overall?.winner ?? (tally.one > tally.two ? 'one' : tally.two > tally.one ? 'two' : 'tie');
  return { packId: key.packId, labels: key.labels, pairs, tally, overall, result, resultLabel: lab(result), basis: overall ? 'overall' : 'majority' };
}

export function formatReveal(r: Revealed, ignoredOverall = false): string {
  const w = Math.min(48, Math.max(4, ...r.pairs.map((p) => p.name.length)));
  const rows = r.pairs.map((p) => `  ${p.id}  ${p.name.padEnd(w)}  ${(p.choice ?? '-').padEnd(3)}  -> ${p.winnerLabel ?? '(no choice)'}    [A=${p.A}, B=${p.B}]`);
  const t = r.tally;
  return [...rows, '', `tally: ${r.labels.one} ${t.one}, ${r.labels.two} ${t.two}, tie ${t.tie}${t.missing ? `, unanswered ${t.missing}` : ''}`,
    ...(ignoredOverall ? ['note: the overall letter was ignored because A/B were shuffled per pair'] : []),
    `result: ${r.resultLabel}${r.result === 'tie' || r.resultLabel === r.result ? '' : ` (${r.result})`}, by ${r.basis === 'overall' ? `overall verdict ${r.overall!.choice}` : 'majority of pairs'}`].join('\n');
}
