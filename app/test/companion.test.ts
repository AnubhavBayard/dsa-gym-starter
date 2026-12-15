import './env';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { companionHandler, companionStatus } from '../server/companion';
import { COMPANION_LIMITS, parseCompanion, siteOf, writeCompanionProblem } from '../shared/companion';
import { initGym } from '../launcher/init';
import { computeStats } from '../shared/stats';
import { P, type Submission, listProblems, loadConfig, loadMeta, loadTaxonomy, writeJson } from '../shared/store';

initGym();

// what the extension posts (its README, version 2.65.0)
const sent = (over: object = {}) => ({
  name: 'A. Watermelon', group: 'Codeforces - Codeforces Beta Round 4 (Div. 2 Only)', url: 'https://codeforces.com/problemset/problem/4/A',
  interactive: false, memoryLimit: 64, timeLimit: 1000, tests: [{ input: '8\n', output: 'YES\n' }, { input: '3\r\n', output: 'NO' }],
  testType: 'single', input: { type: 'stdin' }, output: { type: 'stdout' }, languages: { java: { mainClass: 'Main', taskClass: 'AWatermelon' } }, batch: { id: 'x', size: 1 }, ...over,
});

test('companion: what the extension sends is checked and cut to size', () => {
  const p = parseCompanion(sent());
  assert.deepEqual({ name: p.name, site: siteOf(p), url: p.url, ms: p.timeLimitMs, mb: p.memoryLimitMb, tests: p.tests },
    { name: 'A. Watermelon', site: 'Codeforces', url: 'https://codeforces.com/problemset/problem/4/A', ms: 1000, mb: 64, tests: [{ input: '8\n', output: 'YES\n' }, { input: '3\n', output: 'NO' }] });
  assert.equal(parseCompanion(sent({ name: ' Two\n\x1b[31mSum\t ' })).name, 'Two [31mSum'); // one line, no control character
  assert.equal(parseCompanion(sent({ name: 'x'.repeat(500) })).name.length, COMPANION_LIMITS.name);
  assert.equal(siteOf(parseCompanion(sent({ group: '' }))), 'codeforces.com');
  const limits = loadConfig().limits;
  assert.deepEqual([parseCompanion(sent({ timeLimit: 'fast', memoryLimit: null })).timeLimitMs, parseCompanion(sent({ timeLimit: 9e9 })).timeLimitMs, parseCompanion(sent({ memoryLimit: 1 })).memoryLimitMb],
    [limits.timeLimitMs, 20000, 16]);
  assert.deepEqual(parseCompanion(sent({ tests: 'none' })).tests, []);
  for (const [bad, why] of [
    [null, /not a problem/], [[sent()], /not a problem/], [sent({ name: '  ' }), /no name/], [sent({ url: 'not a url' }), /no page address/],
    [sent({ url: 'javascript:alert(1)' }), /not a web address/], [sent({ url: 'file:///etc/passwd' }), /not a web address/],
    [sent({ url: `https://a.example/${'x'.repeat(600)}` }), /no page address/],
    [sent({ tests: Array.from({ length: 21 }, () => ({ input: '1', output: '1' })) }), /more than 20/],
    [sent({ tests: [{ input: 'x'.repeat(COMPANION_LIMITS.test + 1), output: '' }] }), /too large/],
  ] as [unknown, RegExp][]) assert.throws(() => parseCompanion(bad), why);
});

test('companion: a problem is kept with the page\'s samples; the same page again refreshes it in place', () => {
  const before = listProblems().length;
  const first = writeCompanionProblem(parseCompanion(sent()));
  assert.match(first.id, /^p\d{4}-a-watermelon$/);
  assert.equal(first.refreshed, false);
  const meta = loadMeta(first.id);
  assert.deepEqual({ title: meta.title, topics: meta.topics, status: meta.status, checker: meta.checker, ms: meta.timeLimitMs, mb: meta.memoryLimitMb, origin: meta.origin },
    { title: 'A. Watermelon', topics: [], status: 'ready', checker: 'tokens', ms: 1000, mb: 64, origin: { site: 'Codeforces', url: 'https://codeforces.com/problemset/problem/4/A', group: 'Codeforces - Codeforces Beta Round 4 (Div. 2 Only)' } });
  const tests = path.join(P.problem(first.id), 'tests');
  assert.deepEqual(fs.readdirSync(tests).sort(), ['sample-1.in', 'sample-1.out', 'sample-2.in', 'sample-2.out']);
  assert.equal(fs.readFileSync(path.join(tests, 'sample-2.out'), 'utf8'), 'NO\n');
  const statement = fs.readFileSync(path.join(P.problem(first.id), 'problem.md'), 'utf8');
  assert.match(statement, /From \*\*Codeforces\*\*: Codeforces Beta Round 4 \\\(Div\. 2 Only\\\)|From \*\*Codeforces\*\*: Codeforces Beta Round 4 \(Div\. 2 Only\)/);
  assert.match(statement, /2 sample tests and no hidden test.*submit on Codeforces/);

  const again = writeCompanionProblem(parseCompanion(sent({ tests: [{ input: '2\n', output: 'NO\n' }], timeLimit: 2000 })));
  assert.deepEqual(again, { id: first.id, refreshed: true });
  assert.deepEqual(fs.readdirSync(tests).sort(), ['sample-1.in', 'sample-1.out']);
  assert.deepEqual([loadMeta(first.id).timeLimitMs, loadMeta(first.id).createdAt], [2000, meta.createdAt]);
  assert.equal(listProblems().length, before + 1);

  // a name that makes no slug, a title that would be markup, an interactive problem, no samples
  const odd = writeCompanionProblem(parseCompanion(sent({ name: '问题 <b>*x*</b>', group: 'AtCoder - ABC [1]', url: 'https://atcoder.jp/contests/abc001/tasks/abc001_1', interactive: true, tests: [] })));
  assert.match(odd.id, /^p\d{4}-b-x-b$/);
  const text = fs.readFileSync(path.join(P.problem(odd.id), 'problem.md'), 'utf8');
  assert.match(text, /From \*\*AtCoder\*\*: ABC \\\[1\\\]/);
  assert.match(text, /interactive/);
  assert.match(text, /no sample test/);
  assert.match(writeCompanionProblem(parseCompanion(sent({ name: '问题', url: 'https://a.example/1' }))).id, /^p\d{4}-problem$/);
});

test('companion: a pass on the page\'s samples is not a solve', () => {
  const { id } = writeCompanionProblem(parseCompanion(sent({ url: 'https://codeforces.com/problemset/problem/71/A', name: 'A. Way Too Long Words' })));
  const sub = (n: number, verdict: Submission['verdict']): Submission => ({ n, ts: `2026-12-15T10:0${n}:00+05:30`, problem: id, verdict, passed: 2, total: 2, firstFail: null, warnings: 0, maxTimeMs: 3, code: '', secondsSinceOpen: 60 });
  const stats = computeStats({ problems: listProblems(), submissions: [sub(1, 'WA'), sub(2, 'AC')], events: [], mistakes: [], taxonomy: loadTaxonomy(), config: loadConfig() });
  const row = stats.problems.find((p) => p.id === id)!;
  assert.deepEqual({ status: row.status, score: row.score, firstAcTs: row.firstAcTs, verdict: row.verdict, origin: row.origin?.site }, { status: 'attempted', score: null, firstAcTs: null, verdict: 'AC', origin: 'Codeforces' });
});

test('companion: only a local program or a browser extension may post, and only a problem', async () => {
  const got: [string, boolean][] = [];
  const server: http.Server = http.createServer(companionHandler((): number => (server.address() as AddressInfo).port, (id, refreshed) => got.push([id, refreshed])));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  const post = (body: string, headers: Record<string, string> = {}, method = 'POST', url = '/') => new Promise<number>((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, agent: false, headers: { 'content-type': 'application/json', ...headers } }, (res) => { res.resume(); resolve(res.statusCode!); });
    req.on('error', (e: NodeJS.ErrnoException) => (e.code === 'ECONNRESET' || e.code === 'EPIPE' ? resolve(413) : reject(e))); // the listener hangs up on a body that is too large
    req.end(method === 'GET' ? undefined : body);
  });
  try {
    const good = JSON.stringify(sent({ url: 'https://cses.fi/problemset/task/1068', name: 'Weird Algorithm', group: 'CSES - CSES Problem Set' }));
    assert.equal(await post(good, { origin: 'chrome-extension://cjnmckjndlpiamhfimnnjmnckgghkjbl' }), 200);
    assert.equal(await post(good, { origin: 'moz-extension://0e0f2d3a-7c1b-4a5e-9b1d-2f3c4d5e6f70' }), 200);
    assert.equal(await post(good), 200); // no Origin: a program on this computer
    assert.deepEqual(got.map(([id, again]) => [/^p\d{4}-weird-algorithm$/.test(id), again]), [[true, false], [true, true], [true, true]]);
    assert.equal(companionStatus().last?.name, 'Weird Algorithm');
    const kept = listProblems().length;
    assert.equal(await post(good, { origin: 'https://evil.example' }), 403); // a web page
    assert.equal(await post(good, { origin: 'null' }), 403);
    assert.equal(await post(good, { host: 'evil.example' }), 403); // another name resolving to this computer
    assert.equal(await post(good, { 'content-type': 'text/plain' }), 415); // what a page can send without asking
    assert.equal(await post(good, {}, 'GET'), 404);
    assert.equal(await post(good, {}, 'POST', '/other'), 404);
    assert.equal(await post('{not json'), 400);
    assert.equal(await post(JSON.stringify({ name: 'x' })), 400);
    assert.equal(await post(JSON.stringify(sent({ name: 'y'.repeat(COMPANION_LIMITS.body) }))), 413);
    // his switch in Settings: off refuses, on takes again
    writeJson(P.config(), { ...loadConfig(), companion: false });
    assert.deepEqual([await post(good), companionStatus().off], [503, true]);
    writeJson(P.config(), { ...loadConfig(), companion: true });
    assert.deepEqual([await post(good), companionStatus().off], [200, false]);
    assert.equal(listProblems().length, kept); // none of those left anything behind
  } finally {
    server.close();
  }
});
