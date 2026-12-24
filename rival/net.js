// Network access: Apple's public App Store endpoints, and the model provider the user picks.
import { parseFeed, dedupe, toLine, toListing } from './core.js?v=4';

const APPLE = 'https://itunes.apple.com';
const wait = ms => new Promise(r => setTimeout(r, ms));

// Apple blocks bursts from one address, so requests go out one at a time with a short gap.
let line = Promise.resolve(), blockedUntil = 0;
const paced = job => { const run = line.then(job); line = run.catch(() => {}).then(() => wait(250)); return run; };
const getJSON = url => paced(async () => {
  let err;
  // Once Apple has refused a request four times, the next ones fail fast for a minute instead of each waiting it out.
  for (const pause of Date.now() < blockedUntil ? [0, 1500] : [0, 1500, 4000, 9000]) {
    if (pause) await wait(pause + Math.random() * 400);
    try {
      // A retry changes the URL, because a cached reply can be an error or lack the CORS header.
      const r = await fetch(pause ? url + (url.includes('?') ? '&' : '?') + 'r=' + Date.now() : url, { signal: AbortSignal.timeout(15000), credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (r.status === 403 || r.status === 429) { err = Error('busy'); continue; }
      if (!r.ok) throw Error('http-' + r.status);
      return JSON.parse(await r.text());
    } catch (e) { err = e; }
  }
  if (err.message === 'busy') blockedUntil = Date.now() + 60000;
  throw err;
});
// Answers are reused until the page is reloaded: Apple allows about 20 searches a minute, and repeated runs give the same numbers.
const kept = new Map();
export async function findApps(name, market) {
  const id = /^\d{5,12}$/.test(name.trim()), key = 'find,' + market + ',' + name.trim();
  if (kept.has(key)) return kept.get(key);
  const j = await getJSON(id ? `${APPLE}/lookup?id=${name.trim()}&country=${market}` : `${APPLE}/search?term=${encodeURIComponent(name)}&country=${market}&entity=software&limit=8`);
  const found = (j.results ?? []).filter(x => x.trackId && x.trackName).map(x => toListing(x, id));
  if (found.length) kept.set(key, found);
  return found;
}
// Newest reviews first. Apple serves 50 per page and at most 10 pages.
// It also answers some pages with an empty list although they have reviews, and its cache keeps that
// answer for a while. So an empty page is asked for again under a new address before it is believed.
async function page(id, market, p) {
  const url = `${APPLE}/${market}/rss/customerreviews/page=${p}/id=${id}/sortby=mostrecent/json`;
  for (const fresh of [false, true, true]) {
    const got = parseFeed(await getJSON(fresh ? `${url}?r=${crypto.randomUUID().slice(0, 8)}` : url));
    if (got.length) return got;
  }
  return [];
}
export async function reviewLines(id, market, limit) {
  const key = [id, market, limit].join();
  if (kept.has(key)) return kept.get(key);
  const all = []; let partial = false;
  for (let p = 1; p <= limit / 50; p++) {
    let got;
    try { got = await page(id, market, p); } catch (e) { if (p === 1) throw e; partial = true; continue; }
    if (!got.length) { if (p === 1) break; partial = true; continue; } // the page before was full, so more was expected
    all.push(...got);
    if (got.length < 50) break;
  }
  const lines = Object.assign(dedupe(all).slice(0, limit).map(toLine), { partial });
  if (lines.length && !partial) kept.set(key, lines); // same numbers when the comparison is repeated
  return lines;
}

/* ---------- model providers ---------- */

export const PROVIDERS = {
  deepseek: { name: 'DeepSeek', keys: 'https://platform.deepseek.com/api_keys', base: 'https://api.deepseek.com', prefer: /flash|chat/i },
  qwen: { name: 'Qwen 通义千问', keys: 'https://bailian.console.aliyun.com/?tab=model#/api-key', base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', prefer: /^qwen-?(plus|flash)/i, only: /^qwen/i, skip: /vl|audio|omni|image|ocr|tts|asr|mt|coder|math|realtime|embedding|livetranslate/i },
  gemini: { name: 'Google Gemini', keys: 'https://aistudio.google.com/apikey', base: 'https://generativelanguage.googleapis.com/v1beta', prefer: /flash/i, only: /^gemini/i, skip: /image|live|tts|embedding|audio|robotics|computer/i },
};
const FAIL = { 401: 'key', 402: 'balance', 403: 'denied', 404: 'gone', 429: 'rate', 503: 'overload', 529: 'overload' };
async function call(url, init, ms) {
  let r, text;
  try { r = await fetch(url, { ...init, signal: AbortSignal.timeout(ms), credentials: 'omit', referrerPolicy: 'no-referrer' }); text = await r.text(); }
  catch (e) { throw Error(e.name === 'TimeoutError' ? 'timeout' : 'network'); }
  if (!r.ok) throw Error(r.status === 400 ? (/api.?key/i.test(text) ? 'key' : 'request') : FAIL[r.status] ?? 'server');
  try { return JSON.parse(text); } catch { throw Error('server'); }
}
// First in the list is what the page preselects. Gemini also lists models that refuse new accounts (2.5) or are shut down
// (2.0 and older), so its newest stable Flash goes first, 2.5 goes last and older ones are left out.
export function orderModels(id, names) {
  const p = PROVIDERS[id], fits = [...new Set(names)].filter(n => (!p.only || p.only.test(n)) && !p.skip?.test(n));
  const byName = (a, b) => p.prefer.test(b) - p.prefer.test(a) || a.length - b.length || a.localeCompare(b);
  if (id !== 'gemini') return fits.sort(byName);
  const version = n => +(n.match(/^gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 3); // names without a number, such as gemini-flash-latest, follow the current model
  const old = n => version(n) < 3, trial = n => /preview|exp/i.test(n), lite = n => /lite/i.test(n);
  return fits.filter(n => version(n) >= 2.5).sort((a, b) => old(a) - old(b) || p.prefer.test(b) - p.prefer.test(a) || trial(a) - trial(b) || lite(a) - lite(b) || version(b) - version(a) || byName(a, b));
}
export async function listModels(id, key) {
  const p = PROVIDERS[id];
  let names;
  if (id === 'gemini') names = ((await call(`${p.base}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } }, 20000)).models ?? []).filter(m => m.supportedGenerationMethods?.includes('generateContent')).map(m => m.name.replace('models/', ''));
  else names = ((await call(`${p.base}/models`, { headers: { Authorization: 'Bearer ' + key } }, 20000)).data ?? []).map(m => m.id);
  return orderModels(id, names);
}
// Google answers these older names with the next model, so trying them after it would only repeat the same failure.
const SAME = { 'gemini-3.7-flash': 'gemini-3.8-flash', 'gemini-3.5-flash': 'gemini-3.6-flash' };
export function nextModels(id, model, models) {
  const p = PROVIDERS[id], real = n => SAME[n] ?? n, seen = new Set([real(model)]);
  const others = orderModels(id, models).filter(n => p.prefer.test(n) && !/preview|exp|latest|gemini-2/i.test(n));
  return [model, ...others.filter(n => !seen.has(real(n)) && seen.add(real(n)))].slice(0, 3);
}
// Busy models refuse requests or leave them hanging, so another model of the same provider takes over.
// A quick refusal is tried once more first. The last model gets the longest wait, because nothing comes after it.
export async function askFirst(id, key, model, models, request, onStep = () => {}, pause = 2000) {
  const plan = nextModels(id, model, models);
  for (const [i, name] of plan.entries()) {
    for (let attempt = 0; ; attempt++) {
      onStep({ model: name, after: plan[i - 1] });
      const started = Date.now();
      try { return { ...await askModel(id, key, name, { ...request, quick: true, limit: i < plan.length - 1 ? 75000 : 180000 }), model: name }; }
      catch (e) {
        if (!['overload', 'server', 'timeout', 'gone', 'rate'].includes(e.message)) throw e;
        if (attempt === 0 && e.message === 'overload' && Date.now() - started < 10000) { await wait(pause); continue; }
        if (i === plan.length - 1) throw plan.length > 1 && ['overload', 'timeout', 'server'].includes(e.message) ? Error('allbusy') : e;
        break;
      }
    }
  }
}
export async function askModel(id, key, model, { system, user, json = true, quick = false, limit = 300000 }) {
  const p = PROVIDERS[id], started = performance.now();
  let text, inp, total;
  // Less thinking is enough for sorting reviews and answers sooner. Gemini 2.5 rejects this setting.
  const settings = { ...(json && { responseMimeType: 'application/json' }), ...(quick && !/^gemini-2/.test(model) && { thinkingConfig: { thinkingLevel: 'low' } }) };
  if (id === 'gemini') {
    const j = await call(`${p.base}/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ ...(system && { systemInstruction: { parts: [{ text: system }] } }), contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: settings }) }, limit);
    text = (j.candidates?.[0]?.content?.parts ?? []).filter(x => !x.thought).map(x => x.text ?? '').join('');
    inp = j.usageMetadata?.promptTokenCount; total = j.usageMetadata?.totalTokenCount;
  } else {
    const j = await call(`${p.base}/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ model, messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: user }], ...(json && { response_format: { type: 'json_object' } }) }) }, limit);
    text = j.choices?.[0]?.message?.content ?? '';
    inp = j.usage?.prompt_tokens; total = j.usage?.total_tokens;
  }
  if (!text.trim()) throw Error('format');
  return { text, ms: Math.round(performance.now() - started), inp, out: inp != null && total != null ? total - inp : undefined, tokens: total };
}
