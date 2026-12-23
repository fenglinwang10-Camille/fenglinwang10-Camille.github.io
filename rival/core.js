// Pure logic: turns Apple's feeds into review lines, and checks model output against its evidence.

// Reviewer names are dropped on purpose: the analysis never needs them.
export function parseFeed(json) {
  const raw = json?.feed?.entry, list = raw ? [].concat(raw) : [];
  return list.flatMap(e => {
    const rating = Number(e?.['im:rating']?.label);
    if (!(rating >= 1 && rating <= 5)) return []; // Apple sometimes lists the app itself first
    return [{ id: String(e.id?.label ?? ''), rating, title: clean(e.title?.label), text: clean(e.content?.label), date: String(e.updated?.label ?? '').slice(0, 10) }];
  });
}
const clean = v => String(v ?? '').replace(/\s+/g, ' ').trim();
export function dedupe(reviews) {
  const seen = new Set();
  return reviews.filter(r => { const k = r.id || r.title + '|' + r.text; return !seen.has(k) && seen.add(k); });
}
// The interface reads one review per line: "rating | date · title · text".
export const toLine = r => `${r.rating} | ${r.date} · ${r.title && !r.text.startsWith(r.title) ? r.title + ' · ' : ''}${r.text}`.slice(0, 460);
export const toListing = (x, exact) => ({
  id: x.trackId, name: x.trackName, dev: x.sellerName ?? '', exact,
  notes: clean(`${x.primaryGenreName ?? ''} · ${x.formattedPrice ?? ''} · v${x.version ?? ''} · Store rating ${x.averageUserRating ? x.averageUserRating.toFixed(2) : 'none'} from ${x.userRatingCount ?? 0} ratings · ${x.description ?? ''}`).slice(0, 1200),
});

/* ---------- model output ---------- */

export function extractJSON(text) {
  const s = String(text), a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw Error('format');
  try { return JSON.parse(s.slice(a, b + 1)); } catch { throw Error('format'); }
}
const str = (v, n = 900) => typeof v === 'string' ? v.trim().slice(0, n) : '';
const strs = (v, max) => (Array.isArray(v) ? v.map(x => str(x)).filter(Boolean) : []).slice(0, max);
const arr = v => Array.isArray(v) ? v : [];
const flat = s => String(s).normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
export const quoted = (quote, text) => flat(quote).length >= 4 && flat(text).includes(flat(quote));

// The reviews the model reads, up to 100 per app. The newest 60 keep the natural mix of ratings and are the only ones
// counted for sentiment. The other 40 are the next 1-2 star reviews, so rare complaints are read too, or simply the next
// reviews where there are too few of those.
export const MIX = 60, READ = 100;
export function pickReviews(list) {
  const all = list.map((r, i) => ({ n: i + 1, rating: r.rating, text: r.text })), mix = all.slice(0, MIX), rest = all.slice(MIX);
  const low = rest.filter(r => r.rating && r.rating < 3).slice(0, READ - MIX);
  const next = rest.filter(r => !low.includes(r)).slice(0, READ - MIX - low.length);
  return { mix: mix.length, low: low.length, next: next.length, reviews: [...mix, ...[...low, ...next].sort((a, b) => a.n - b.n)] };
}
// Long samples get shorter excerpts, so that five apps still fit the free limits of the providers.
export function excerptLength(texts, budget = 100000) {
  let max = 360;
  while (max > 120 && texts.reduce((s, t) => s + Math.min(t.length, max), 0) > budget) max -= 20;
  return max;
}
// apps: [{name, listing, reviews:[{n, text}]}]. A0 is the listing of the first app, A1 its newest review.
export function buildIndex(apps) {
  const index = {};
  apps.forEach((a, i) => [{ n: 0, text: a.listing }, ...a.reviews].forEach(r => { if (r.text) index[String.fromCharCode(65 + i) + r.n] = r.text; }));
  return index;
}
// Removes references that do not exist, drops claims left without one, and drops quotes that are not word for word.
export function checkInsights(raw, index, mix = Infinity) {
  let removed = 0;
  const isReview = r => !r.endsWith('0') || r.length > 2;
  const refs = (v, reviewsOnly) => [...new Set(arr(v).map(x => String(x).trim().toUpperCase()))].filter(r => Object.hasOwn(index, r) && (!reviewsOnly || isReview(r))).slice(0, 12);
  const claim = (x, extra) => {
    const o = { text: str(x?.text), refs: refs(x?.refs) };
    if (!o.text || !o.refs.length || (extra && !str(x[extra]))) { if (x) removed++; return null; }
    if (extra) o[extra] = str(x[extra]);
    return o;
  };
  const sentiment = {}, used = new Set();
  for (const k of ['positive', 'mixed', 'negative']) sentiment[k] = [...new Set(arr(raw?.sentiment?.[k]).map(x => String(x).trim().toUpperCase()))].filter(r => Object.hasOwn(index, r) && isReview(r) && +r.slice(1) <= mix && !used.has(r) && used.add(r));
  const pains = arr(raw?.pains).slice(0, 6).flatMap(x => {
    const c = claim(x); if (!c) return [];
    const q = str(x.quote, 200);
    if (q && c.refs.some(r => quoted(q, index[r]))) c.quote = q; else { removed++; return []; }
    return [c];
  });
  const swot = {};
  for (const k of ['Strengths', 'Weaknesses', 'Opportunities', 'Threats']) swot[k] = claim(raw?.swot?.[k] ?? raw?.swot?.[k.toLowerCase()]);
  const out = {
    summary: claim(raw?.summary), sentiment, pains, swot,
    features: arr(raw?.features).slice(0, 8).map(x => ({ label: str(x?.label, 80), refs: refs(x?.refs) })).filter(x => x.label && x.refs.length),
    ideas: arr(raw?.ideas).slice(0, 4).map(x => claim(x, 'test')).filter(Boolean),
  };
  if (!out.pains.length && !out.ideas.length) throw Error('evidence');
  return { ...out, removed };
}
export function checkBrief(raw, brief) {
  const ids = (v, n) => [...new Set(arr(v).map(Number))].filter(i => Number.isInteger(i) && i >= 1 && i <= n);
  const r = { stories: strs(raw?.stories, 6), accept: strs(raw?.accept, 8) };
  for (const k of ['name', 'audience', 'focus', 'why', 'metric', 'experiment', 'risk', 'out']) r[k] = str(raw?.[k]);
  r.needs = arr(raw?.needs).map(n => ({ title: str(n?.title, 160), action: str(n?.action), evidence: ids(n?.evidence, brief.voice.length) })).filter(n => n.title && n.evidence.length).slice(0, 6);
  r.gaps = arr(raw?.gaps).map(g => ({ id: Number(g?.id), gap: str(g?.gap), test: str(g?.test) })).filter(g => ids([g.id], brief.rivals.length).length && g.gap).slice(0, 8);
  r.screens = arr(raw?.screens).slice(0, 3).map(s => ({ title: str(s?.title, 120), body: str(s?.body, 300), choices: strs(s?.choices, 4), button: str(s?.button, 60) || 'Continue' })).filter(s => s.title);
  if (!r.name || !r.focus || r.screens.length < 3) throw Error('format');
  if (!r.needs.length) throw Error('evidence');
  return r;
}
export function checkAxes(raw) {
  const plain = s => str(s, 40).replace(/[^\p{L}\p{M}\p{N} \-/]/gu, '').trim();
  const axes = arr(raw?.axes).map(a => ({ label: plain(a?.label), words: [...new Set(arr(a?.words).map(plain).filter(w => w.length > 1))].slice(0, 24) })).filter(a => a.label && a.words.length > 1).slice(0, 6);
  if (axes.length < 3) throw Error('format');
  return { industry: plain(raw?.industry) || 'Custom', axes };
}
export function checkLabels(raw, n) {
  const pred = arr(raw?.pred).map(p => ({ label: str(p?.label).toLowerCase(), quote: str(p?.quote, 460), claim: str(p?.claim, 300) }));
  if (pred.length !== n || !pred.every(p => ['positive', 'mixed', 'negative'].includes(p.label))) throw Error('format');
  return pred;
}
