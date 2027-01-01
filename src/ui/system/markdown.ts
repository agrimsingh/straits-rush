/** A small, safe Markdown subset for attribution files. Produces data; nothing here touches HTML. */

export type Inline =
  | { t: 'text'; s: string }
  | { t: 'code'; s: string }
  | { t: 'br' }
  | { t: 'b' | 'i' | 's'; c: Inline[] }
  | { t: 'a'; href: string; c: Inline[]; bare?: boolean }
  | { t: 'ref'; id: string; c: Inline[] };

export type Align = '' | 'left' | 'center' | 'right';
export interface ListItem { c: Inline[]; kids: Block[] }
export type Block =
  | { t: 'h'; level: number; c: Inline[] }
  | { t: 'p' | 'quote'; c: Inline[] }
  | { t: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { t: 'table'; align: Align[]; head: Inline[][]; rows: Inline[][][]; widths?: number[] }
  | { t: 'pre'; s: string }
  | { t: 'hr' };

/** Only absolute web and mail links survive. */
export function safeHref(raw: string): string | null {
  const s = raw.trim().replace(/^<(.*)>$/, '$1');
  if (!/^(https?:\/\/|mailto:)[^\s\u0000-\u001f<>"]+$/i.test(s)) return null;
  try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:' ? u.href : null; } catch { return null; }
}

const SITES: [RegExp, string][] = [
  [/(^|\.)data\.gov\.sg$/, 'data.gov.sg'], [/(^|\.)onemap\.gov\.sg$/, 'OneMap'], [/(^|\.)lta\.gov\.sg$/, 'LTA'], [/(^|\.)datamall\.lta\.gov\.sg$/, 'LTA DataMall'],
  [/(^|\.)openstreetmap\.org$/, 'OpenStreetMap'], [/(^|\.)geofabrik\.de$/, 'Geofabrik'], [/(^|\.)overturemaps\.org$/, 'Overture Maps'],
  [/(^|\.)creativecommons\.org$/, 'Creative Commons'], [/(^|\.)opendatacommons\.org$/, 'Open Data Commons'], [/(^|\.)wikipedia\.org$/, 'Wikipedia'],
  [/(^|\.)wikidata\.org$/, 'Wikidata'], [/^commons\.wikimedia\.org$/, 'Wikimedia Commons'], [/(^|\.)polyhaven\.com$/, 'Poly Haven'], [/(^|\.)ambientcg\.com$/, 'ambientCG'],
  [/(^|\.)threejs\.org$/, 'three.js'], [/(^|\.)mapillary\.com$/, 'Mapillary'], [/(^|\.)openfontlicense\.org$|^scripts\.sil\.org$/, 'SIL Open Font License'],
  [/^developers\.google\.com$/, 'Google Developers'], [/(^|\.)kartaview\.org$/, 'KartaView'], [/(^|\.)inaturalist\.org$/, 'iNaturalist'], [/(^|\.)earthdata\.nasa\.gov$/, 'NASA Earthdata'],
];
const GENERIC = /^(view|index(\.\w+)?|home|main|master|blob|tree|releases?|latest|en(-[a-z]+)?|docs?|wiki|a|datasets?|data|catalog)$/i;

function segment(s: string): string {
  let t = s;
  try { t = decodeURIComponent(s); } catch { /* keep */ }
  if (GENERIC.test(t) || /\d{6,}|[0-9a-f]{12,}|^d_[0-9a-f]/i.test(t) || t.length < 3 || /^[\d._-]+$/.test(t)) return '';
  t = t.replace(/\.(html?|php|aspx?|md|txt)$/i, '').replace(/^(Category|File):/, '').replace(/[_+]+|(?<=\w)-(?=\w)/g, ' ').trim();
  return t.length > 32 ? t.slice(0, 31).trimEnd() + '…' : t;
}

/** A short, readable label for a bare URL. */
export function linkLabel(url: string): string {
  if (/^mailto:/i.test(url)) return 'Email';
  let u: URL;
  try { u = new URL(url); } catch { return 'Link'; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const segs = u.pathname.split('/').filter(Boolean);
  if (/open-data-licen[cs]e/i.test(url)) return 'Singapore Open Data Licence';
  if (host.endsWith('opendatacommons.org') && segs[1]) return segs[1].toLowerCase() === 'odbl' ? 'ODbL' : `${segs[1].toUpperCase()} licence`;
  if (host.endsWith('creativecommons.org') && segs[1]) return segs[0] === 'publicdomain' ? 'CC0' : `CC ${segs[1].toUpperCase()} ${segs[2] ?? ''}`.trim();
  const lic = /\/(licen[cs]e|copying|ofl)(\.\w+)?\/?$/i.exec(u.pathname);
  if (host === 'github.com' || host === 'gitlab.com' || host === 'bitbucket.org' || host === 'codeberg.org') {
    const repo = (segs[1] ?? segs[0] ?? host).replace(/\.git$/, '');
    const name = repo.length > 28 ? repo.slice(0, 27) + '…' : repo;
    return lic ? `${name} licence` : `${name} on ${host === 'github.com' ? 'GitHub' : host.split('.')[0]}`;
  }
  const site = SITES.filter(([re]) => re.test(host)).sort((a, b) => b[0].source.length - a[0].source.length)[0]?.[1] ?? host;
  if (host === 'doi.org' || host === 'dx.doi.org') return 'DOI ' + (segs.join('/').length > 26 ? segs.join('/').slice(0, 25) + '…' : segs.join('/'));
  if (lic || /^licen[cs](e|ing)$/i.test(segs[segs.length - 1] ?? '')) return `${site} licence`;
  const last = (segs[segs.length - 1] ?? '').toLowerCase();
  if (last === 'copyright' || last === 'attribution' || last === 'terms') return `${site} ${last}`;
  const tail = [...segs].reverse().map(segment).find(Boolean);
  if (!tail || GENERIC.test(last) || /earth-engine/.test(url)) return site;
  return `${site} · ${tail}`;
}

const ESCAPABLE = /[\\`*_{}\[\]()#+\-.!|<>~]/;
const REF = /^(?:\.\/)?(?:attribution\/)?([\w-]+)\.md(?:#.*)?$/;
const isWord = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);

function trimUrl(u: string) {
  for (;;) {
    const last = u[u.length - 1];
    if (/[.,;:!?'"’”—*]/.test(last)) u = u.slice(0, -1);
    else if (last === ')' && u.split(')').length > u.split('(').length) u = u.slice(0, -1);
    else if (last === ']' && !u.includes('[')) u = u.slice(0, -1);
    else return u;
  }
}

/** Find the `]` matching the `[` at i. */
function closeBracket(s: string, i: number, open: string, close: string) {
  let d = 0;
  for (let j = i, end = Math.min(s.length, i + 2000); j < end; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === open) d++;
    else if (c === close && --d === 0) return j;
  }
  return -1;
}

export function inline(src: string, depth = 0, links = true): Inline[] {
  const out: Inline[] = [];
  let buf = '';
  const push = (n: Inline) => { if (buf) { out.push({ t: 'text', s: buf }); buf = ''; } out.push(n); };
  const missing = new Set<string>();
  const url = /https?:\/\/[^\s<>"`]+/iy;
  const n = src.length;
  let i = 0;
  while (i < n) {
    const c = src[i];
    if (c === '\\' && ESCAPABLE.test(src[i + 1] ?? '')) { buf += src[i + 1]; i += 2; continue; }
    if (c === '`') {
      let k = 1; while (src[i + k] === '`') k++;
      const fence = '`'.repeat(k), j = src.indexOf(fence, i + k);
      if (j > 0) { push({ t: 'code', s: src.slice(i + k, j).trim() }); i = j + k; continue; }
      buf += fence; i += k; continue;
    }
    if (c === '[' || (c === '!' && src[i + 1] === '[')) {
      const b = c === '!' ? i + 1 : i, e = missing.has(']') ? -1 : closeBracket(src, b, '[', ']');
      if (e > 0 && src[e + 1] === '(') {
        const pe = closeBracket(src, e + 1, '(', ')');
        if (pe > 0) {
          const dest = src.slice(e + 2, pe).trim().replace(/\s+["'(].*["')]$/, '');
          const label = depth < 4 ? inline(src.slice(b + 1, e), depth + 1, false) : [{ t: 'text', s: src.slice(b + 1, e) } as Inline];
          const href = links && c === '[' ? safeHref(dest) : null;
          const raw = label.length === 1 && label[0].t === 'text' && (/^https?:\/\//i.test(label[0].s) || (/^[\w-]+(\.[\w-]+)+\//.test(label[0].s) && label[0].s.length > 28));
          if (href) push(label.length && !raw ? { t: 'a', href, c: label } : { t: 'a', href, c: [{ t: 'text', s: linkLabel(href) }], bare: true });
          else if (links && c === '[' && REF.test(dest)) push({ t: 'ref', id: REF.exec(dest)![1], c: label });
          else for (const x of label) push(x);
          i = pe + 1; continue;
        }
      } else if (e < 0 && src.indexOf(']', b) < 0) missing.add(']');
    }
    if (c === '<') {
      const rest = src.slice(i, i + 2000);
      const br = /^<br\s*\/?>/i.exec(rest);
      if (br) { push({ t: 'br' }); i += br[0].length; continue; }
      const auto = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i.exec(rest);
      const href = auto && links ? safeHref(auto[1]) : null;
      if (auto && href) { push({ t: 'a', href, c: [{ t: 'text', s: linkLabel(auto[1]) }], bare: true }); i += auto[0].length; continue; }
    }
    if ((c === 'h' || c === 'H') && links && !isWord(src[i - 1])) {
      url.lastIndex = i;
      const m = url.exec(src);
      if (m) {
        const u = trimUrl(m[0]), href = safeHref(u);
        if (href) { push({ t: 'a', href, c: [{ t: 'text', s: linkLabel(u) }], bare: true }); i += u.length; continue; }
      }
    }
    if ((c === '*' || c === '_' || c === '~') && depth < 4) {
      const dbl = src[i + 1] === c;
      if (c !== '~' || dbl) {
        const d = dbl ? c + c : c, from = i + d.length;
        const opens = src[from] !== undefined && !/\s/.test(src[from]) && !(c === '_' && isWord(src[i - 1]));
        if (opens && !missing.has(d)) {
          let j = src.indexOf(d, from + 1);
          while (j > 0 && j - from < 1500 && (/\s/.test(src[j - 1]) || (c === '_' && isWord(src[j + d.length])))) j = src.indexOf(d, j + 1);
          if (j < 0) missing.add(d);
          else if (j - from < 1500) {
            push({ t: c === '~' ? 's' : dbl ? 'b' : 'i', c: inline(src.slice(from, j), depth + 1, links) });
            i = j + d.length; continue;
          }
        }
      }
    }
    buf += c; i++;
  }
  if (buf) out.push({ t: 'text', s: buf });
  return out.some((x) => x.t === 'a' && x.bare) ? foldLinks(out) : out;
}

const LICENCE = /((?:Singapore Open Data Licen[cs]e|CC0|CC[ -]BY(?:-[A-Z]{2})*|ODbL)(?:[ ,]*(?:version |v)?\d\.\d)?)(?:\s*,)?\s*\(?$/i;
/** "CC0 1.0 (https://…)" reads better with the licence name itself as the link. */
function foldLinks(c: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (let i = 0; i < c.length; i++) {
    const n = c[i], prev = out[out.length - 1];
    if (n.t === 'a' && n.bare && prev?.t === 'text') {
      const m = /licen[cs]e|legalcode|copying|ofl|creativecommons|opendatacommons/i.test(n.href) ? LICENCE.exec(prev.s.slice(-80)) : null;
      const next = c[i + 1];
      const paren = m?.[0].endsWith('(');
      if (m && (!paren || (next?.t === 'text' && next.s.startsWith(')')))) {
        prev.s = prev.s.slice(0, prev.s.length - m[0].length);
        if (paren) (next as { s: string }).s = (next as { s: string }).s.slice(1);
        if (!prev.s) out.pop();
        out.push({ t: 'a', href: n.href, c: [{ t: 'text', s: m[1] }] });
        continue;
      }
    }
    out.push(n);
  }
  return out.filter((x) => x.t !== 'text' || x.s);
}

export function plain(c: Inline[]): string {
  return c.map((n) => (n.t === 'text' || n.t === 'code' ? n.s : n.t === 'br' ? ' ' : plain(n.c))).join('');
}

const HEAD = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const SEP = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

function cells(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const out: string[] = []; let cur = '', code = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '|') { cur += '\\|'; i++; continue; }
    if (c === '`') code = !code;
    if (c === '|' && !code) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  out.push(cur.trim());
  return out;
}

const indentOf = (w: string) => w.replace(/\t/g, '    ').length;

function joinLines(lines: string[]): Inline[] {
  // Attribution lines are often one fact per line; keep those breaks.
  const out: Inline[] = [];
  let para = '';
  const flush = () => { if (para) { if (out.length) out.push({ t: 'br' }); out.push(...inline(para)); para = ''; } };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], l = raw.trim();
    if (para && /^(https?:\/\/|\*\*|[A-Z][\w .-]{0,24}:\s)/.test(l)) flush();
    para = para ? para + ' ' + l : l;
    if (/ {2,}$/.test(raw)) flush();
    else if (raw.endsWith('\\')) { para = para.slice(0, -1); flush(); }
  }
  flush();
  return out;
}

export function parseMarkdown(text: string): Block[] {
  let src = String(text ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  src = src.replace(/^---\n(?=[\w-]+:)[\s\S]*?\n---\n/, '').replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  return blocks(src.split('\n'), 0);
}

function blocks(L: string[], depth: number): Block[] {
  const out: Block[] = [];
  const isTable = (i: number) => L[i].includes('|') && i + 1 < L.length && L[i + 1].includes('-') && SEP.test(L[i + 1]) && (L[i + 1].includes('|') || L[i].trim().startsWith('|'));
  let i = 0;
  while (i < L.length) {
    const line = L[i];
    if (!line.trim()) { i++; continue; }
    const f = FENCE.exec(line);
    if (f) {
      const body: string[] = []; i++;
      while (i < L.length && !L[i].trim().startsWith(f[1])) body.push(L[i++]);
      i++; out.push({ t: 'pre', s: body.join('\n') }); continue;
    }
    const hd = HEAD.exec(line);
    if (hd) { out.push({ t: 'h', level: hd[1].length, c: inline(hd[2]) }); i++; continue; }
    if (RULE.test(line)) { out.push({ t: 'hr' }); i++; continue; }
    if (isTable(i)) {
      const head = cells(line);
      const align: Align[] = cells(L[i + 1]).slice(0, head.length).map((a) => (a.startsWith(':') ? (a.endsWith(':') ? 'center' : 'left') : a.endsWith(':') ? 'right' : ''));
      i += 2;
      const rows: Inline[][][] = [];
      while (i < L.length && L[i].trim() && L[i].includes('|')) { const r = cells(L[i++]); rows.push(head.map((_, k) => inline(r[k] ?? ''))); }
      const hd = head.map((x) => inline(x)), sample = rows.slice(0, 60);
      // Shared widths keep split tables aligned.
      const w = hd.map((c, k) => Math.sqrt(Math.max(plain(c).length, Math.min(160, sample.reduce((n, r) => n + plain(r[k]).length, 0) / Math.max(1, sample.length)), 6)));
      const sum = w.reduce((n, x) => n + x, 0) || 1;
      out.push({ t: 'table', align, head: hd, rows, widths: w.map((x) => Math.round((x / sum) * 1000) / 10) }); continue;
    }
    if (/^ {0,3}>/.test(line)) {
      const q: string[] = [];
      while (i < L.length && /^ {0,3}>/.test(L[i])) q.push(L[i++].replace(/^ {0,3}>\s?/, ''));
      out.push({ t: 'quote', c: joinLines(q.filter((x) => x.trim())) }); continue;
    }
    const it = ITEM.exec(line);
    if (it) {
      const base = indentOf(it[1]), ordered = /\d/.test(it[2]);
      const list: Block = { t: 'list', ordered, start: ordered ? parseInt(it[2], 10) : 1, items: [] };
      while (i < L.length) {
        const m = ITEM.exec(L[i]);
        if (!m || RULE.test(L[i]) || indentOf(m[1]) > base + 1 || /\d/.test(m[2]) !== ordered) break;
        const first = [m[3]], sub: string[] = []; i++;
        while (i < L.length) {
          const x = L[i];
          if (!x.trim()) {
            let j = i + 1; while (j < L.length && !L[j].trim()) j++;
            const nx = L[j];
            if (nx !== undefined && indentOf(/^\s*/.exec(nx)![0]) > base + 1 && depth < 6) { sub.push(''); i = j; continue; }
            break;
          }
          const ind = indentOf(/^\s*/.exec(x)![0]);
          if (ITEM.test(x) || HEAD.test(x) || FENCE.test(x)) {
            if (ind <= base + 1 || depth >= 6) {
              if (ind <= base + 1) break;
              first.push(x.trim()); i++; continue;
            }
            sub.push(x); i++; continue;
          }
          if (RULE.test(x) || isTable(i)) break;
          if (sub.length) sub.push(x); else first.push(x);
          i++;
        }
        const kids = sub.map((x) => x.replace(/^\s+/, (w) => ' '.repeat(indentOf(w))));
        let pad = 99;
        for (const x of kids) if (x.trim()) pad = Math.min(pad, x.length - x.trimStart().length);
        list.items.push({ c: joinLines(first), kids: kids.length ? blocks(kids.map((x) => x.slice(pad)), depth + 1) : [] });
        // Loose lists continue across a blank line.
        let j = i; while (j < L.length && !L[j].trim()) j++;
        if (j > i && j < L.length) { const nx = ITEM.exec(L[j]); if (nx && indentOf(nx[1]) <= base + 1 && /\d/.test(nx[2]) === ordered) i = j; }
      }
      out.push(list); continue;
    }
    const p = [L[i++]];
    while (i < L.length && L[i].trim() && !HEAD.test(L[i]) && !FENCE.test(L[i]) && !RULE.test(L[i]) && !ITEM.test(L[i]) && !/^ {0,3}>/.test(L[i]) && !isTable(i)) p.push(L[i++]);
    out.push({ t: 'p', c: joinLines(p) });
  }
  return out;
}

/** Split long lists and tables so very large files can be laid out in pieces. */
export function chunk(list: Block[], size = 40): Block[] {
  return list.flatMap((b): Block[] => {
    if (b.t === 'list' && b.items.length > size) {
      const o: Block[] = [];
      for (let i = 0; i < b.items.length; i += size) o.push({ ...b, start: b.start + i, items: b.items.slice(i, i + size) });
      return o;
    }
    if (b.t === 'table' && b.rows.length > size) {
      const o: Block[] = [];
      for (let i = 0; i < b.rows.length; i += size) o.push({ ...b, rows: b.rows.slice(i, i + size) });
      return o;
    }
    if (b.t === 'pre' && b.s.length > 8000) return b.s.match(/[\s\S]{1,8000}(?:\n|$)|[\s\S]{1,8000}/g)!.map((s) => ({ t: 'pre' as const, s }));
    return [b];
  });
}

/** Approximate rendered height in lines, used to size off-screen pieces. */
export function weight(b: Block): number {
  const w = (c: Inline[]) => Math.max(1, Math.ceil(plain(c).length / 90));
  switch (b.t) {
    case 'list': return b.items.reduce((n, it) => n + w(it.c) + it.kids.reduce((k, x) => k + weight(x), 0), 0);
    case 'table': return (b.rows.length + 1) * 1.6;
    case 'pre': return b.s.split('\n').length;
    case 'hr': return 1;
    case 'h': return 2;
    default: return w(b.c) + 0.6;
  }
}

export interface CreditGroup { id: string; title: string; blocks: Block[]; parts?: string[] }

const tidy = (s: string) => s.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Drop the word "attribution" from titles: "Attribution: buildings v1" -> "Buildings v1". */
export function cleanTitle(s: string): string {
  const t = s.replace(/^\s*attributions?\s*[:\-–—]?\s*/i, '').replace(/[\s:\-–—]*\battributions?\s*$/i, '').replace(/^(City|Sky)-/, '$1 ').replace(/ v\d+$/, '').trim();
  const r = t || s.trim();
  return /^[a-z]+\.[a-z]/.test(r) ? r : r.charAt(0).toUpperCase() + r.slice(1);
}

/** One group per non-empty file, ordered for reading. */
export function creditGroups(files: { path: string; text: string }[]): CreditGroup[] {
  const ORDER = ['landmarks', 'tracks', 'vehicles', 'audio', 'gameplay', 'interiors', 'buildings', 'roads', 'transit', 'traffic', 'crowds', 'vegetation', 'ui', 'geo', 'refs', 'tech'];
const TECH = ['render', 'engine', 'perf'];
  const rank = (id: string) => { const r = ORDER.indexOf(id); return r < 0 ? ORDER.length : r; };
  const out: CreditGroup[] = [];
  for (const f of files) {
    const id = f.path.split('/').pop()!.replace(/\.md$/i, '');
    let bs: Block[];
    try { bs = parseMarkdown(f.text); } catch { bs = [{ t: 'pre', s: String(f.text) }]; }
    let title = tidy(id);
    const top = bs[0];
    if (top?.t === 'h' && top.level === 1) { title = cleanTitle(plain(top.c)) || title; bs = bs.slice(1); }
    if (!bs.some((b) => b.t !== 'h' && b.t !== 'hr')) continue;
    const shift = Math.min(...bs.slice(0, 2000).map((b) => (b.t === 'h' ? b.level : 9)));
    bs = bs.map((b) => (b.t === 'h' ? { t: 'h', level: Math.min(4, b.level - shift + 1), c: [{ t: 'text', s: cleanTitle(plain(b.c)) }] } : b));
    out.push({ id, title, blocks: chunk(bs) });
  }
  const tech = TECH.map((id) => out.find((g) => g.id === id)).filter((g): g is CreditGroup => !!g);
  if (tech.length > 1) {
    for (const g of tech) out.splice(out.indexOf(g), 1);
    out.push({ id: 'tech', title: 'Technology', parts: tech.map((g) => g.id), blocks: tech.flatMap((g): Block[] => [{ t: 'h', level: 1, c: [{ t: 'text', s: g.title }] }, ...g.blocks.map((b): Block => (b.t === 'h' ? { ...b, level: Math.min(4, b.level + 1) } : b))]) });
  }
  return out.sort((a, b) => rank(a.id) - rank(b.id) || a.title.localeCompare(b.title));
}
