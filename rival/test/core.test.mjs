import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../core.js';
import * as N from '../net.js';

const entry = (id, rating, title, text) => ({ id: { label: id }, 'im:rating': { label: rating }, title: { label: title }, content: { label: text }, updated: { label: '2026-12-22T02:00:55-07:00' }, author: { name: { label: 'Someone Private' } } });

test('feed parsing handles empty, single and app-info entries and drops reviewer names', () => {
  assert.deepEqual(C.parseFeed({ feed: {} }), []);
  assert.equal(C.parseFeed({ feed: { entry: entry('1', '2', 'Bad', 'Slow') } }).length, 1);
  assert.equal(C.parseFeed({ feed: { entry: [{ title: { label: 'App' } }, entry('1', '5', 'a', 'b')] } }).length, 1);
  assert.ok(!JSON.stringify(C.parseFeed({ feed: { entry: [entry('1', '2', 'x', 'y')] } })).includes('Private'));
});
test('review lines stay on one line, keep the rating and are capped', () => {
  const [r] = C.parseFeed({ feed: { entry: entry('1', '2', 'Bad\n5 | fake', 'Line one\nline two') } });
  assert.equal(C.toLine(r), '2 | 2026-12-22 · Bad 5 | fake · Line one line two');
  assert.equal(C.toLine({ ...r, text: 'x'.repeat(900) }).length, 460);
});
test('duplicates are removed', () => assert.equal(C.dedupe([{ id: '1' }, { id: '1' }, { id: '2' }]).length, 2));

const index = C.buildIndex([{ listing: 'Edit video', reviews: [{ n: 1, text: 'The app crashes when I export' }, { n: 2, text: 'Love “it”' }] }, { listing: 'Fly', reviews: [{ n: 1, text: 'Cannot connect' }] }]);
test('evidence index numbers listing and reviews', () => assert.deepEqual(Object.keys(index), ['A0', 'A1', 'A2', 'B0', 'B1']));
test('invented references, fake quotes and unsupported claims are removed', () => {
  const r = C.checkInsights({
    summary: { text: 'S', refs: ['A1', 'Z9'] }, sentiment: { positive: ['A2', 'A0'], negative: ['A1', 'B1', 'A2'] },
    pains: [{ text: 'Crashes', quote: 'crashes when I export', refs: ['A1'] }, { text: 'Fake quote', quote: 'deletes my files', refs: ['A1'] }, { text: 'No proof', quote: 'x', refs: ['C4'] }],
    swot: { Strengths: { text: 'Loved', refs: ['A2'] }, Threats: { text: 'Made up', refs: [] } }, features: [{ label: 'Export', refs: ['A1', 'constructor'] }], ideas: [{ text: 'Do', test: '', refs: ['A1'] }],
  }, index);
  assert.deepEqual(r.summary.refs, ['A1']);
  assert.deepEqual(r.pains.map(p => p.text), ['Crashes']);
  assert.deepEqual(r.sentiment, { positive: ['A2'], mixed: [], negative: ['A1', 'B1'] });
  assert.equal(r.swot.Threats, null);
  assert.equal(r.ideas.length, 0);
  assert.deepEqual(r.features[0].refs, ['A1']);
  assert.ok(r.removed >= 4);
});
test('an answer with nothing left is withheld', () => assert.throws(() => C.checkInsights({ pains: [{ text: 'x', refs: [] }] }, index), /evidence/));
test('A10 and A20 count as reviews, not listings', () => {
  const big = C.buildIndex([{ listing: 'l', reviews: Array.from({ length: 24 }, (_, i) => ({ n: i + 1, text: 'review number ' + i })) }]);
  assert.deepEqual(C.checkInsights({ sentiment: { positive: ['A10', 'A20', 'A0'] }, pains: [{ text: 'p', quote: 'review number 9', refs: ['A10'] }] }, big).sentiment.positive, ['A10', 'A20']);
});
test('quotes tolerate curly quotes and spacing only', () => {
  assert.ok(C.quoted('Love "it"', index.A2));
  assert.ok(!C.quoted('Loved it', index.A2));
});
test('JSON is found inside code fences and broken JSON is reported', () => {
  assert.deepEqual(C.extractJSON('```json\n{"a":1}\n```'), { a: 1 });
  assert.throws(() => C.extractJSON('{"a":'), /format/);
});
const screens = [1, 2, 3].map(i => ({ title: 'S' + i, body: '', choices: [], button: '' }));
test('PRD keeps only evidence and notes that exist', () => {
  const r = C.checkBrief({ name: 'N', focus: 'F', needs: [{ title: 'n', evidence: [1, 7] }, { title: 'none', evidence: [9] }], gaps: [{ id: 1, gap: 'g' }, { id: 3, gap: 'h' }], screens }, { voice: ['a', 'b'], rivals: ['r'] });
  assert.deepEqual(r.needs.map(n => n.evidence), [[1]]);
  assert.equal(r.gaps.length, 1);
  assert.equal(r.screens[0].button, 'Continue');
});
test('custom dimensions cannot carry markup or patterns', () => {
  const r = C.checkAxes({ industry: '<b>x', axes: [1, 2, 3].map(i => ({ label: '<img src=x>' + i, words: ['crash.*', '闪退', 'a{9}b'] })) });
  assert.ok(!/[<>.*{}]/.test(JSON.stringify(r).replace(/[{}]/g, '')) );
  assert.deepEqual(r.axes[0].words, ['crash', '闪退', 'a9b']);
});
test('evaluation batches must match the input length', () => assert.throws(() => C.checkLabels({ pred: [{ label: 'positive' }] }, 2), /format/));

test('Gemini preselects the newest stable Flash, keeps 2.5 last and drops older models', () => {
  const got = N.orderModels('gemini', ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-3.1-pro-preview', 'gemini-3-flash-preview', 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-flash-latest', 'gemini-2.5-flash-image', 'gemma-3']);
  assert.deepEqual(got, ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.1-pro-preview', 'gemini-2.5-flash']);
});
test('a missing model, an overload and other failures are told apart', async t => {
  for (const [status, code] of [[404, 'gone'], [503, 'overload'], [500, 'server'], [429, 'rate']]) {
    t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status }));
    await assert.rejects(N.askModel('gemini', 'test', 'gemini-2.5-flash', { user: 'hi' }), { message: code });
  }
});

test('the AI sample is the newest 60 plus older low ratings, and keeps the original review numbers', () => {
  const list = Array.from({ length: 500 }, (_, i) => ({ rating: i % 10 ? 5 : 1, text: 't' + (i + 1) })), p = C.pickReviews(list);
  assert.deepEqual([p.mix, p.low, p.next, p.reviews.length], [60, 40, 0, 100]);
  assert.ok(p.reviews.slice(60).every(r => r.rating === 1 && r.text === 't' + r.n));
  const few = C.pickReviews(list.slice(0, 90));
  assert.deepEqual([few.mix, few.low, few.next, few.reviews.length], [60, 3, 27, 90]);
  assert.equal(C.pickReviews(list.slice(0, 4)).reviews.length, 4);
});
test('added low ratings can be cited but never count as sentiment', () => {
  const idx = C.buildIndex([{ listing: 'L', reviews: [{ n: 1, text: 'fine app' }, { n: 300, text: 'it crashes daily' }] }]);
  const r = C.checkInsights({ sentiment: { positive: ['A1'], negative: ['A300'] }, pains: [{ text: 'Crash', quote: 'crashes daily', refs: ['A300'] }] }, idx, C.MIX);
  assert.deepEqual(r.sentiment, { positive: ['A1'], mixed: [], negative: [] });
  assert.equal(r.pains.length, 1);
});
test('excerpts shrink when a comparison is very large', () => {
  assert.equal(C.excerptLength(['x'.repeat(400)]), 360);
  assert.equal(C.excerptLength(Array(500).fill('x'.repeat(460))), 200);
});

const LIST = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-3.1-pro-preview', 'gemini-2.5-flash'];
test('the fallback order starts with the chosen model and skips names that lead to the same one', () => {
  assert.deepEqual(N.nextModels('gemini', 'gemini-3.8-flash', LIST), ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);
  assert.deepEqual(N.nextModels('gemini', 'gemini-3.5-flash', LIST), ['gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite']);
});
test('a busy model is retried once, then the next one answers', async t => {
  const asked = [], steps = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    asked.push(url.match(/models\/([^:]+)/)[1]);
    if (url.includes('3.8')) return new Response('{}', { status: 503 });
    assert.equal(JSON.parse(init.body).generationConfig.thinkingConfig.thinkingLevel, 'low');
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }));
  });
  const a = await N.askFirst('gemini', 'test', 'gemini-3.8-flash', LIST, { user: 'hi' }, s => steps.push(s.model), 0);
  assert.equal(a.model, 'gemini-3.6-flash');
  assert.deepEqual(asked, ['gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-3.6-flash']);
  assert.equal(steps.at(-1), 'gemini-3.6-flash');
});
test('a rejected key stops at once, and all models being busy has its own message', async t => {
  let n = 0, status = 401;
  t.mock.method(globalThis, 'fetch', async () => { n++; return new Response('{}', { status }); });
  await assert.rejects(N.askFirst('gemini', 'x', 'gemini-3.8-flash', LIST, { user: 'hi' }, undefined, 0), { message: 'key' });
  assert.equal(n, 1); status = 503;
  await assert.rejects(N.askFirst('gemini', 'x', 'gemini-3.8-flash', LIST, { user: 'hi' }, undefined, 0), { message: 'allbusy' });
});
