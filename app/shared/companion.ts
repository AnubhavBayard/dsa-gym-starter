// Problems sent by Competitive Companion (github.com/jmerle/competitive-companion): the browser extension reads the
// problem page he has open (Codeforces, AtCoder, CSES and many more) and posts its name, limits and sample tests to
// programs on this computer. server/companion.ts listens; this file checks what came and keeps it as a gym problem.
// Such a problem has the page's samples and nothing else: no statement (the page has it) and no hidden test. So a pass
// here is never a verdict: it is not scored or counted as solved (shared/stats.ts), and the app says to submit on the site.
import fs from 'node:fs';
import path from 'node:path';
import { type Meta, P, PROBLEM_ID, isoLocal, listProblems, loadConfig, writeJson } from './store';

export const COMPANION_LIMITS = { body: 1024 * 1024, tests: 20, test: 256 * 1024, name: 160, url: 500 };

export interface CompanionProblem {
  name: string; group: string; url: string; timeLimitMs: number; memoryLimitMb: number; interactive: boolean;
  tests: { input: string; output: string }[];
}

const oneLine = (v: unknown, max: number) => (typeof v === 'string' ? v : '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const testText = (v: unknown) => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');

/** What the extension sent, checked and cut to size. Throws when it is not a problem. */
export function parseCompanion(body: unknown): CompanionProblem {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not a problem');
  const b = body as Record<string, unknown>;
  const name = oneLine(b.name, COMPANION_LIMITS.name);
  if (!name) throw new Error('the problem has no name');
  let url: URL;
  try {
    url = new URL(typeof b.url === 'string' && b.url.length <= COMPANION_LIMITS.url ? b.url : '');
  } catch {
    throw new Error('the problem has no page address');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('the page address is not a web address');
  const list = Array.isArray(b.tests) ? b.tests : [];
  if (list.length > COMPANION_LIMITS.tests) throw new Error(`more than ${COMPANION_LIMITS.tests} sample tests`);
  const tests = list.map((t) => ({ input: testText((t as Record<string, unknown> | null)?.input), output: testText((t as Record<string, unknown> | null)?.output) }));
  if (tests.some((t) => t.input.length > COMPANION_LIMITS.test || t.output.length > COMPANION_LIMITS.test)) throw new Error('a sample test is too large');
  const within = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : or);
  const limits = loadConfig().limits;
  return {
    name, group: oneLine(b.group, COMPANION_LIMITS.name), url: url.href, interactive: b.interactive === true, tests,
    timeLimitMs: within(b.timeLimit, 100, 20000, limits.timeLimitMs), memoryLimitMb: within(b.memoryLimit, 16, 2048, limits.memoryLimitMb),
  };
}

/** "Codeforces - Round 950 (Div. 3)" -> "Codeforces": the extension names the site first. Without it, the page's host. */
export const siteOf = (p: Pick<CompanionProblem, 'group' | 'url'>) => p.group.split(' - ')[0].trim().slice(0, 40) || new URL(p.url).hostname.replace(/^www\./, '');

const mdText = (s: string) => s.replace(/([\\`*_[\]<>#|])/g, '\\$1');

/** Keeps the problem (the same page sent again refreshes its samples in place; his code is kept). */
export function writeCompanionProblem(p: CompanionProblem): { id: string; refreshed: boolean } {
  const old = listProblems().find((m) => m.origin?.url === p.url);
  let id = old?.id;
  if (!id) {
    fs.mkdirSync(P.problems(), { recursive: true });
    const ids = fs.readdirSync(P.problems()).filter((x) => PROBLEM_ID.test(x));
    const slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'problem';
    id = `p${String(Math.max(0, ...ids.map((x) => Number(x.slice(1, 5)))) + 1).padStart(4, '0')}-${slug}`;
    if (!PROBLEM_ID.test(id)) throw new Error('the gym has no room for another problem');
  }
  const site = siteOf(p);
  const dir = P.problem(id);
  const tests = path.join(dir, 'tests');
  fs.mkdirSync(tests, { recursive: true });
  for (const f of fs.readdirSync(tests)) if (/^sample-\d+\.(in|out)$/.test(f)) fs.rmSync(path.join(tests, f)); // the page may have fewer samples now
  p.tests.forEach((t, i) => {
    fs.writeFileSync(path.join(tests, `sample-${i + 1}.in`), t.input.replace(/\n*$/, '\n'));
    fs.writeFileSync(path.join(tests, `sample-${i + 1}.out`), t.output.replace(/\n*$/, '\n'));
  });
  fs.writeFileSync(path.join(dir, 'problem.md'), [
    `From **${mdText(site)}**${p.group && p.group !== site ? `: ${mdText(p.group.split(' - ').slice(1).join(' - ') || p.group)}` : ''}.`,
    `The statement is on the problem's own page. The gym has its ${p.tests.length === 1 ? 'sample test' : `${p.tests.length} sample tests`} and no hidden test, so a pass here is not a verdict: submit on ${mdText(site)}.`,
    ...(p.interactive ? ['This problem is interactive: your program talks to a judge, which the gym cannot stand in for. The samples will not run as they do on the site.'] : []),
    ...(p.tests.length ? [] : ['The page gave no sample test. Use Custom input to try your code.']),
  ].join('\n\n') + '\n');
  const meta: Meta = {
    id, title: p.name, topics: [], level: 0, timeLimitMs: p.timeLimitMs, memoryLimitMb: p.memoryLimitMb, checker: 'tokens', targets: [],
    why: old?.why ?? '', createdAt: old?.createdAt ?? isoLocal(), status: 'ready', origin: { site, url: p.url, group: p.group },
  };
  writeJson(path.join(dir, 'meta.json'), meta); // last: the problem shows up only once its files are there
  return { id, refreshed: !!old };
}
