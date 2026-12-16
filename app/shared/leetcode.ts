// LeetCode problems inside the gym: import (LeetCode's public GraphQL, no login), the hidden main() that feeds
// LeetCode-format input into his `class Solution`, LeetCode's answer comparator, and Run / Submit on leetcode.com
// with his browser login (server/lc-cookies.py reads the two cookies fresh each time; they are never stored or printed).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { type Contest, endsAt, liveContest, loadContests } from './contests';
import { SiteError, getJson, why } from './outside';
import { APP_DIR, Lang, LcFn, Meta, P, PROBLEM_ID, Source, allTopics, isoLocal, listProblems, loadConfig, loadTaxonomy, writeFileAtomic, writeJson } from './store';

export class LcError extends Error {}
const fail = (msg: string): never => {
  throw new LcError(msg);
};

// ---- what Run on this laptop can feed --------------------------------------

const SCALAR: Record<string, string> = { integer: 'int', long: 'long long', double: 'double', boolean: 'bool', string: 'string', character: 'char' };

/** LeetCode's type name -> C++ type, or null when Run on this laptop cannot build that value yet. */
export function cppType(t: string): string | null {
  if (SCALAR[t]) return SCALAR[t];
  const m = /^(.+)\[\]$/.exec(t) ?? /^list<(.+)>$/.exec(t);
  const inner = m && cppType(m[1]);
  return inner ? `vector<${inner}>` : null;
}

const JSCALAR: Record<string, string> = { integer: 'int', long: 'long', double: 'double', boolean: 'boolean', string: 'String', character: 'char' };
const BOXED: Record<string, string> = { int: 'Integer', long: 'Long', double: 'Double', boolean: 'Boolean', char: 'Character' };

/** LeetCode's type name -> Java type, or null: the same types as cppType. */
export function javaType(t: string): string | null {
  if (JSCALAR[t]) return JSCALAR[t];
  const arr = /^(.+)\[\]$/.exec(t);
  if (arr) return javaType(arr[1]) && `${javaType(arr[1])}[]`;
  const list = /^list<(.+)>$/.exec(t);
  const inner = list && javaType(list[1]);
  return inner ? `List<${BOXED[inner] ?? inner}>` : null;
}

/** Why Run on this laptop cannot judge this problem (the LeetCode types it lacks), or null when it can. */
export function unsupported(meta: Pick<Meta, 'source'>): string | null {
  const fn = meta.source?.fn;
  if (!fn) return 'a problem imported without its function details (run gym add-leetcode on it again)';
  if (fn.systemdesign || fn.classname) return 'class design';
  const types = [...fn.params.map((p) => p.type), ...(fn.return.type === 'void' ? [] : [fn.return.type])];
  const bad = [...new Set(types.filter((t) => !cppType(t)))];
  if (bad.length) return bad.join(', ');
  if (fn.return.type === 'void' && fn.output?.paramindex === undefined) return 'a function that returns nothing';
  return null;
}

/** The one plain sentence he sees when Run cannot judge a LeetCode problem here. */
export const notBuilt = (why: string) =>
  `Run on this laptop is not built for ${why} yet: trees, graphs and linked lists still have to be built. Submit still works.`;

// ---- the hidden main() -----------------------------------------------------

// Reads LeetCode's input format (one JSON-like value per line) and prints LeetCode's output format.
const LIB = String.raw`namespace gym_lc {
struct Reader {
  const string& s;
  size_t i = 0;
  explicit Reader(const string& text) : s(text) {}
  void ws() { while (i < s.size() && isspace((unsigned char)s[i])) i++; }
  [[noreturn]] void bad(const char* what) { fprintf(stderr, "gym: expected %s at character %zu of the input line: %s\n", what, i + 1, s.c_str()); exit(3); }
  bool lit(const char* w) { ws(); size_t n = strlen(w); if (s.compare(i, n, w) == 0) { i += n; return true; } return false; }
  string number() { ws(); size_t j = i; while (i < s.size() && (isdigit((unsigned char)s[i]) || strchr("+-.eE", s[i]))) i++; if (j == i) bad("a number"); return s.substr(j, i - j); }
  void read(int& x) { x = (int)stoll(number()); }
  void read(long long& x) { x = stoll(number()); }
  void read(double& x) { x = stod(number()); }
  void read(bool& x) { if (lit("true")) x = true; else if (lit("false")) x = false; else bad("true or false"); }
  void read(string& x) {
    ws();
    if (i >= s.size() || s[i] != '"') bad("a string in double quotes");
    x.clear();
    for (i++; i < s.size() && s[i] != '"'; i++) {
      if (s[i] == '\\' && i + 1 < s.size()) { char c = s[++i]; x += c == 'n' ? '\n' : c == 't' ? '\t' : c; }
      else x += s[i];
    }
    if (i >= s.size()) bad("the closing quote");
    i++;
  }
  void read(char& x) { string t; read(t); if (t.size() != 1) bad("one character"); x = t[0]; }
  template <class T> void read(vector<T>& v) {
    v.clear();
    if (!lit("[")) bad("[");
    if (lit("]")) return;
    do { T x; read(x); v.push_back(x); } while (lit(","));
    if (!lit("]")) bad("]");
  }
};
inline void put(int x) { printf("%d", x); }
inline void put(long long x) { printf("%lld", x); }
inline void put(double x) { printf("%.5f", x); }
inline void put(bool x) { fputs(x ? "true" : "false", stdout); }
inline void put(const string& x) { putchar('"'); for (char c : x) { if (c == '"' || c == '\\') putchar('\\'); putchar(c); } putchar('"'); }
inline void put(char c) { put(string(1, c)); }
template <class T> void put(const vector<T>& v) { putchar('['); for (size_t k = 0; k < v.size(); k++) { if (k) putchar(','); put(v[k]); } putchar(']'); }
// his prints (cout, printf, cerr) go anywhere; the answer is the line after the last marker line
template <class T> void answer(const T& x) { cout.flush(); fflush(stdout); fputs("\n\x1eLCANSWER\x1e\n", stdout); put(x); putchar('\n'); }
vector<string> lines() {
  vector<string> out;
  string line;
  while (getline(cin, line)) {
    if (!line.empty() && line.back() == '\r') line.pop_back();
    if (line.find_first_not_of(" \t") != string::npos) out.push_back(line);
  }
  return out;
}
}
`;

// The same reader and printer in Java: a value is parsed to BigDecimal, Boolean, String or List, then converted to the
// parameter's type by LeetCode's type name; the answer is printed in LeetCode's format, doubles with 5 decimals.
const JAVA_LIB = String.raw`final class GymLc {
  private final String s;
  private int i;
  private GymLc(String s) { this.s = s; }
  static Object read(String line, String type) { GymLc r = new GymLc(line); Object v = r.value(); return r.conv(v, type); }
  private RuntimeException bad(String what) { System.err.println("gym: expected " + what + " at character " + (i + 1) + " of the input line: " + s); System.exit(3); return new IllegalStateException(); }
  private void ws() { while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++; }
  private boolean lit(String w) { ws(); if (s.startsWith(w, i)) { i += w.length(); return true; } return false; }
  private Object value() {
    ws();
    if (lit("[")) {
      List<Object> out = new ArrayList<>();
      if (lit("]")) return out;
      do out.add(value()); while (lit(","));
      if (!lit("]")) throw bad("]");
      return out;
    }
    if (lit("true")) return Boolean.TRUE;
    if (lit("false")) return Boolean.FALSE;
    if (i < s.length() && s.charAt(i) == '"') {
      StringBuilder b = new StringBuilder();
      for (i++; i < s.length() && s.charAt(i) != '"'; i++) {
        char c = s.charAt(i);
        if (c == '\\' && i + 1 < s.length()) { c = s.charAt(++i); b.append(c == 'n' ? '\n' : c == 't' ? '\t' : c); }
        else b.append(c);
      }
      if (i >= s.length()) throw bad("the closing quote");
      i++;
      return b.toString();
    }
    int j = i;
    while (i < s.length() && (Character.isDigit(s.charAt(i)) || "+-.eE".indexOf(s.charAt(i)) >= 0)) i++;
    if (j == i) throw bad("a number");
    return new java.math.BigDecimal(s.substring(j, i));
  }
  private java.math.BigDecimal num(Object v) { if (v instanceof java.math.BigDecimal d) return d; throw bad("a number"); }
  private Object conv(Object v, String t) {
    switch (t) {
      case "integer": return num(v).intValue();
      case "long": return num(v).longValue();
      case "double": return num(v).doubleValue();
      case "boolean": if (v instanceof Boolean) return v; throw bad("true or false");
      case "string": if (v instanceof String) return v; throw bad("a string in double quotes");
      case "character": if (v instanceof String x && x.length() == 1) return x.charAt(0); throw bad("one character");
      default: break;
    }
    if (!(v instanceof List<?> l)) throw bad("[");
    if (t.endsWith("[]")) {
      String in = t.substring(0, t.length() - 2);
      Object a = java.lang.reflect.Array.newInstance(cls(in), l.size());
      for (int k = 0; k < l.size(); k++) java.lang.reflect.Array.set(a, k, conv(l.get(k), in));
      return a;
    }
    String in = t.substring(5, t.length() - 1);
    List<Object> out = new ArrayList<>();
    for (Object x : l) out.add(conv(x, in));
    return out;
  }
  private static Class<?> cls(String t) {
    switch (t) {
      case "integer": return int.class;
      case "long": return long.class;
      case "double": return double.class;
      case "boolean": return boolean.class;
      case "character": return char.class;
      case "string": return String.class;
      default: return t.endsWith("[]") ? cls(t.substring(0, t.length() - 2)).arrayType() : List.class;
    }
  }
  private static void put(StringBuilder o, Object x) {
    if (x == null) o.append("null");
    else if (x instanceof String str) {
      o.append('"');
      for (char c : str.toCharArray()) { if (c == '"' || c == '\\') o.append('\\'); o.append(c); }
      o.append('"');
    }
    else if (x instanceof Character c) put(o, String.valueOf(c));
    else if (x instanceof Double || x instanceof Float) o.append(String.format(Locale.ROOT, "%.5f", ((Number) x).doubleValue()));
    else if (x instanceof List<?> l) { o.append('['); for (int k = 0; k < l.size(); k++) { if (k > 0) o.append(','); put(o, l.get(k)); } o.append(']'); }
    else if (x.getClass().isArray()) {
      o.append('[');
      for (int k = 0; k < java.lang.reflect.Array.getLength(x); k++) { if (k > 0) o.append(','); put(o, java.lang.reflect.Array.get(x, k)); }
      o.append(']');
    }
    else o.append(x);
  }
  // his prints (System.out, System.err) go anywhere; the answer is the line after the last marker line
  static void answer(Object x) {
    StringBuilder o = new StringBuilder("\n\u001eLCANSWER\u001e\n");
    put(o, x);
    System.out.print(o.append('\n'));
    System.out.flush();
  }
  static List<String> lines() throws IOException {
    List<String> out = new ArrayList<>();
    BufferedReader r = new BufferedReader(new InputStreamReader(System.in));
    for (String line; (line = r.readLine()) != null; ) if (!line.isBlank()) out.add(line);
    return out;
  }
}
`;

/** The Java program: his `class Solution` keeps his line numbers (the imports share his first line), then the reader and Main. */
function lcProgramJava(fn: LcFn, code: string): string {
  const n = fn.params.length;
  const names = fn.params.map((p) => p.name).join(', ');
  const call = `gymS.${fn.name}(${fn.params.map((_, i) => `gymP${i}`).join(', ')})`;
  const main = [
    'public class Main {',
    '  @SuppressWarnings("unchecked")',
    '  public static void main(String[] gymArgs) throws Exception {',
    '    List<String> gymIn = GymLc.lines();',
    `    if (gymIn.size() < ${n}) { System.err.println("gym: the input needs ${n} line${n === 1 ? '' : 's'}, one per parameter (${names}); it has " + gymIn.size()); System.exit(3); }`,
    ...fn.params.map((p, i) => `    ${javaType(p.type)} gymP${i} = (${javaType(p.type)}) GymLc.read(gymIn.get(${i}), "${p.type}");`),
    '    Solution gymS = new Solution();',
    fn.return.type === 'void' ? `    ${call};` : `    ${javaType(fn.return.type)} gymR = ${call};`,
    `    GymLc.answer(${fn.return.type === 'void' ? `gymP${fn.output!.paramindex}` : 'gymR'});`,
    '  }',
    '}',
  ];
  // LeetCode's Java has these imported already, so his code may use List or BigInteger without an import
  const imports = 'import java.util.*; import java.util.function.*; import java.util.stream.*; import java.io.*; import java.math.*; ';
  return [imports + code, JAVA_LIB, ...main, ''].join('\n');
}

/** His code (a LeetCode `class Solution`) plus a generated main() that runs it on one LeetCode-format input. */
export function lcProgram(meta: Pick<Meta, 'source'>, code: string, lang: Lang = 'cpp'): string {
  const why = unsupported(meta);
  if (why) fail(notBuilt(why));
  const fn = meta.source!.fn!;
  if (lang === 'java') return lcProgramJava(fn, code);
  const n = fn.params.length;
  const names = fn.params.map((p) => p.name).join(', ');
  const main = [
    'int main() {',
    // unbuffered cout: his prints reach the pipe at once, so a crash or a time-out kill cannot lose them
    // (measured 2026-12-13: 100,000 lines of `cout << "i=" << i << '\n'` took 0.15 s, against 0.007 s buffered)
    '  cout << unitbuf;',
    '  vector<string> gym_in = gym_lc::lines();',
    `  if (gym_in.size() < ${n}) { fprintf(stderr, "gym: the input needs ${n} line${n === 1 ? '' : 's'}, one per parameter (${names}); it has %zu\\n", gym_in.size()); return 3; }`,
    ...fn.params.map((p, i) => `  ${cppType(p.type)} gym_p${i}; { gym_lc::Reader r(gym_in[${i}]); r.read(gym_p${i}); }`),
    '  Solution gym_s;',
    `  ${fn.return.type === 'void' ? '' : `${cppType(fn.return.type)} gym_r = `}gym_s.${fn.name}(${fn.params.map((_, i) => `gym_p${i}`).join(', ')});`,
    `  gym_lc::answer(${fn.return.type === 'void' ? `gym_p${fn.output!.paramindex}` : 'gym_r'});`,
    '  return 0;',
    '}',
  ];
  // the include stays first, so the judge's precompiled header applies; #line keeps compiler messages on his line numbers
  // a second #include <bits/stdc++.h> breaks the judge's precompiled header (GCC then finds no header in its folder):
  // it is included already, so his own one becomes an empty line and his line numbers stay
  const body = code.replace(/^[ \t]*#[ \t]*include[ \t]*<bits\/stdc\+\+\.h>.*$/gm, '');
  return ['#include <bits/stdc++.h>', 'using namespace std;', '#line 1 "gym-lib.cpp"', LIB, '#line 1 "main.cpp"', body, '#line 1 "gym-main.cpp"', ...main, ''].join('\n');
}

export const LC_MARK = '\n\x1eLCANSWER\x1e\n';

/** A driver run's stdout -> the answer (after the last marker) and his prints (before it, plus stderr). No marker: no answer. */
export function splitAnswer(stdout: string, stderr: string): { answer: string | null; prints: string } {
  const at = stdout.lastIndexOf(LC_MARK);
  const before = at < 0 ? stdout : stdout.slice(0, at);
  const join = before && stderr && !before.endsWith('\n') ? '\n' : ''; // "21" then a crash message: two lines, not "21***"
  return { answer: at < 0 ? null : stdout.slice(at + LC_MARK.length), prints: before + join + stderr };
}

/**
 * His code as sent to LeetCode: his prints switched off, so debug `cout` lines never slow or break LeetCode's judging.
 * `if (true) {} else std::cout` keeps if/else pairing (`if (a) cout << x; else y;`). The headers come first so the
 * macros never touch their declarations; #undef at the end because LeetCode appends its own main() after his code.
 */
export function lcWrap(code: string, lang: Lang = 'cpp'): string {
  if (lang === 'java') return code; // shortcut: his System.out prints go to LeetCode as they are; switch them off if they slow a Submit
  return [
    '#include <bits/stdc++.h>', 'using namespace std;',
    '#define cout if (true) {} else std::cout', '#define cerr if (true) {} else std::cerr', '#define printf(...) ((void)0)',
    '#line 1', code.replace(/\bstd\s*::\s*(cout|cerr|printf)\b/g, '$1'),
    '#undef cout', '#undef cerr', '#undef printf', '',
  ].join('\n');
}

/** The compiler's text for a LeetCode program. GCC quotes source lines from the file on disk, which holds the hidden
 *  main() as well, so a quote would show the wrong line: they are dropped (the message and his line number stay). */
export const lcCompileText = (stderr: string) => stderr.split('\n').filter((l) => !/^\s*\d*\s*\|/.test(l)).join('\n');

// ---- comparing like LeetCode -----------------------------------------------

const json = (s: string): unknown => {
  try {
    return JSON.parse(s.trim());
  } catch {
    return undefined;
  }
};
function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-5;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  return a === b;
}
const sorted = (x: unknown) => (Array.isArray(x) ? [...x].sort((p, q) => (JSON.stringify(p) < JSON.stringify(q) ? -1 : 1)) : x);

/** LeetCode's answer check: JSON deep-equal, numbers within 1e-5, top-level order ignored when the statement says "any order". */
export function lcMatch(expected: string, got: string, anyOrder = false): boolean {
  const a = json(expected), b = json(got);
  if (a !== undefined && b !== undefined) return anyOrder ? same(sorted(a), sorted(b)) : same(a, b);
  return expected.replace(/\s+/g, '') === got.replace(/\s+/g, '');
}

// ---- import ----------------------------------------------------------------

export interface LcQuestion {
  questionId: string; questionFrontendId: string; title: string; titleSlug: string; difficulty: string; content: string | null;
  isPaidOnly: boolean; topicTags: { slug: string }[]; codeSnippets: { langSlug: string; code: string }[] | null;
  metaData: string; exampleTestcaseList: string[];
}

const decode = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const text = (html: string) => decode(html.replace(/<sup>(.*?)<\/sup>/g, '^$1').replace(/<[^>]+>/g, '')).replace(/[ \t]+\n/g, '\n').trim();

/** LeetCode's statement HTML -> the gym's problem.md (description, follow-up, constraints, explanations) and the examples' outputs. */
export function shapeStatement(content: string) {
  // three shapes seen: <strong class="example">Example 1:</strong> with <pre> or example-block divs, and plain <strong>Example 1:</strong>
  const ex1 = content.search(/<strong[^>]*>\s*Example 1:/);
  if (ex1 < 0) fail('the statement has no "Example 1" in the shape the importer knows');
  const desc = content.slice(0, content.lastIndexOf('<p', ex1)).replace(/(<p>&nbsp;<\/p>\s*)+$/, '').trim();
  const cAt = content.search(/<strong>Constraints:<\/strong>/);
  const exHtml = cAt < 0 ? content.slice(ex1) : content.slice(ex1, content.lastIndexOf('<p', cAt));
  const examples = exHtml.split(/<strong[^>]*>\s*Example \d+:\s*<\/strong>/).slice(1).map((chunk) => {
    const m = /Input:\s*([\s\S]*?)\s*Output:\s*([\s\S]*?)(?:\s*Explanation:\s*([\s\S]*))?$/.exec(text(chunk));
    if (!m) fail('an example is not in the shape the importer knows: ' + text(chunk).slice(0, 80));
    return { output: m![2].trim(), explanation: (m![3] ?? '').trim() };
  });
  let constraints: string[] = [];
  let rest = '';
  if (cAt >= 0) {
    const after = content.slice(cAt);
    const ul = /<ul>([\s\S]*?)<\/ul>/.exec(after);
    constraints = ul ? [...ul[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((x) => text(x[1])) : [];
    rest = (ul ? after.slice(ul.index + ul[0].length) : '').replace(/<p>&nbsp;<\/p>/g, '').trim();
  }
  const md = [desc, '', rest, '', '## Constraints', '', ...constraints.map((c) => `- ${c}`), ''];
  const expl = examples.map((e, i) => (e.explanation ? `**Example ${i + 1}:** ${e.explanation}` : '')).filter(Boolean);
  if (expl.length) md.push('## Explanation', '', expl.join('\n\n'), '');
  return { markdown: md.join('\n'), outputs: examples.map((e) => e.output), anyOrder: /any order/i.test(text(content)) };
}

// LeetCode's topic tags -> the gym's fixed topics (`gym tags`); the rest are dropped.
const TAGS: Record<string, string> = {
  array: 'arrays', string: 'strings', math: 'math-basics', sorting: 'sorting', recursion: 'recursion', 'hash-table': 'hashing',
  counting: 'hashing', 'two-pointers': 'two-pointers', 'sliding-window': 'sliding-window', 'prefix-sum': 'prefix-sums',
  'binary-search': 'binary-search', greedy: 'greedy', 'bit-manipulation': 'bit-manipulation', backtracking: 'backtracking',
  stack: 'stack', queue: 'queue-deque', 'linked-list': 'linked-list', 'heap-priority-queue': 'heap', tree: 'trees',
  'binary-tree': 'trees', 'binary-search-tree': 'bst', trie: 'tries', graph: 'graph-traversal', 'breadth-first-search': 'graph-traversal',
  'depth-first-search': 'graph-traversal', 'shortest-path': 'shortest-paths', 'union-find': 'dsu', 'dynamic-programming': 'dp-1d',
};
const LEVEL: Record<string, number> = { Easy: 2, Medium: 3, Hard: 5 };

/** Writes (or refreshes in place: same slug, same id) a LeetCode question as a gym problem. His workspace code is kept. */
export function writeLeetCodeProblem(q: LcQuestion, opts: { why?: string; topic?: string } = {}) {
  if (q.isPaidOnly) fail(`LeetCode ${q.questionFrontendId} "${q.title}" is a premium problem: the gym imports free problems only`);
  const snippet = q.codeSnippets?.find((c) => c.langSlug === 'cpp')?.code;
  if (!q.content || !snippet) fail(`LeetCode ${q.questionFrontendId} has no C++ version`);
  const javaSnippet = q.codeSnippets?.find((c) => c.langSlug === 'java')?.code;
  const fn = JSON.parse(q.metaData) as LcFn;
  const s = shapeStatement(q.content!);
  const n = Math.min(s.outputs.length, q.exampleTestcaseList.length);
  if (!n) fail(`LeetCode ${q.questionFrontendId}: no examples found`);

  const known = allTopics(loadTaxonomy());
  if (opts.topic && !known.includes(opts.topic)) fail(`unknown topic "${opts.topic}". Run \`gym tags\` for the list.`);
  const old = listProblems().find((m) => m.source?.slug === q.titleSlug);
  const mapped = q.topicTags.map((t) => TAGS[t.slug]).filter((t) => t && known.includes(t));
  const topics = [...new Set([...(opts.topic ? [opts.topic] : old?.topics ?? []), ...mapped])];
  if (!topics.length) fail(`none of LeetCode's tags for this problem is a gym topic: pass --topic (see \`gym tags\`)`);

  let id = old?.id;
  if (!id) {
    fs.mkdirSync(P.problems(), { recursive: true });
    const ids = fs.readdirSync(P.problems()).filter((x) => PROBLEM_ID.test(x));
    id = `p${String(Math.max(0, ...ids.map((x) => Number(x.slice(1, 5)))) + 1).padStart(4, '0')}-${q.titleSlug}`;
    if (!PROBLEM_ID.test(id)) fail(`cannot make a problem id from the slug "${q.titleSlug}"`);
  }
  const dir = P.problem(id);
  const limits = loadConfig().limits;
  const source: Source = {
    platform: 'leetcode', num: q.questionFrontendId, slug: q.titleSlug, difficulty: q.difficulty,
    url: `https://leetcode.com/problems/${q.titleSlug}/`, questionId: q.questionId, fn, anyOrder: s.anyOrder,
    ...(javaSnippet ? { javaStarter: javaSnippet + '\n' } : {}),
  };
  const meta: Meta = {
    id, title: q.title, topics, level: LEVEL[q.difficulty] ?? 3,
    timeLimitMs: old?.timeLimitMs ?? limits.timeLimitMs, memoryLimitMb: old?.memoryLimitMb ?? limits.memoryLimitMb,
    checker: 'leetcode', targets: [], why: opts.why?.trim() || old?.why || `LeetCode ${q.questionFrontendId}`,
    createdAt: old?.createdAt ?? isoLocal(), status: 'ready', source,
  };
  const tests = path.join(dir, 'tests');
  fs.mkdirSync(tests, { recursive: true });
  for (const f of fs.readdirSync(tests)) if (/^sample-\d+\.(in|out)$/.test(f)) fs.rmSync(path.join(tests, f)); // a refresh may have fewer examples
  for (let i = 0; i < n; i++) {
    fs.writeFileSync(path.join(tests, `sample-${i + 1}.in`), q.exampleTestcaseList[i].trim() + '\n');
    fs.writeFileSync(path.join(tests, `sample-${i + 1}.out`), s.outputs[i] + '\n');
  }
  fs.writeFileSync(path.join(dir, 'problem.md'), s.markdown);
  writeJson(path.join(dir, 'meta.json'), meta); // last: the problem shows up only once its files are there
  if (!fs.existsSync(P.workspace(id))) writeFileAtomic(P.workspace(id), snippet + '\n');
  return { id, refreshed: !!old, unsupported: unsupported(meta) };
}

// ---- talking to leetcode.com -----------------------------------------------

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const noSync = () => {
  if (process.env.GYM_NO_SYNC === '1') fail('LeetCode calls are switched off here (GYM_NO_SYNC=1).');
};

const TODO: Record<SiteError['kind'], string> = {
  offline: 'Check the internet connection, then try again.',
  maintenance: 'It is not your code or this app. Try again when leetcode.com opens in your browser.',
  down: 'It is not your code or this app. Try again when leetcode.com opens in your browser.',
  busy: 'Wait a minute, then try again.',
  blocked: 'Open leetcode.com in Brave or Chrome, see that it loads and that you are signed in there, then try again.',
  refused: 'If it stays like this, the gym may need an update.',
};

/** What he reads when LeetCode did not do its part. The first line says what is wrong and whose side it is on (the console's
 *  band shows it alone), the second what to do. `signedIn`: the call carried his login. */
export function lcTrouble(e: unknown, signedIn = false): LcError {
  if (!(e instanceof SiteError)) return new LcError(`LeetCode: ${why(e, 'leetcode')}`);
  // an ended login gets 499 with a "403 Forbidden" page (seen 2026-12-16)
  if (signedIn && e.kind === 'refused' && [401, 403, 499].includes(e.status)) return new LcError('LeetCode: your login has ended\nSign in to leetcode.com again in Brave or Chrome, then try again.');
  return new LcError(`LeetCode: ${why(e, 'leetcode')}\n${TODO[e.kind]}`);
}

const ask = (method: string, url: string, headers: Record<string, string>, body?: unknown) => {
  noSync();
  return getJson(url, { method, headers: { 'user-agent': UA, 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }, 30);
};
const http = (...a: Parameters<typeof ask>) => ask(...a).catch((e) => { throw lcTrouble(e, 'cookie' in a[2]); });

/** GraphQL answers 200 even when LeetCode's own servers fail behind it: that is not "no such problem". */
export function gqlData(j: any) {
  const said = j?.errors?.[0]?.message;
  if (!j?.data || (said && Object.values(j.data).every((v) => v == null))) throw lcTrouble(new SiteError(said ? `trouble on its side (${said})` : 'an empty answer', 'down'));
  return j.data;
}
const gql = async (query: string, variables: Record<string, unknown>) =>
  gqlData(await http('POST', 'https://leetcode.com/graphql', { referer: 'https://leetcode.com/problemset/' }, { query, variables }));

/** slug, number or problem URL -> slug. A number is looked up with LeetCode's public problem search. */
export async function resolveSlug(ref: string): Promise<string> {
  const url = /leetcode\.com\/problems\/([a-z0-9-]+)/.exec(ref);
  if (url) return url[1];
  if (/^\d+$/.test(ref)) {
    const list = await gql('query q($f:QuestionListFilterInput){questionList(categorySlug:"",limit:50,skip:0,filters:$f){data{questionFrontendId titleSlug}}}', { f: { searchKeywords: ref } });
    const hit = list?.questionList?.data?.find((x: { questionFrontendId: string }) => x.questionFrontendId === ref);
    return hit ? hit.titleSlug : fail(`LeetCode has no problem number ${ref}`);
  }
  if (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(ref)) return ref;
  return fail(`"${ref}" is not a LeetCode problem: give its slug (two-sum), number (1) or link`);
}

export async function importLeetCode(ref: string, opts: { why?: string; topic?: string } = {}) {
  const slug = await resolveSlug(ref.trim());
  const d = await gql('query q($s:String!){question(titleSlug:$s){questionId questionFrontendId title titleSlug difficulty content isPaidOnly topicTags{slug} codeSnippets{langSlug code} metaData exampleTestcaseList}}', { s: slug });
  if (!d?.question) fail(`LeetCode has no problem "${slug}"`);
  return writeLeetCodeProblem(d.question, opts);
}

const COOKIE_ERRORS: Record<string, string> = {
  'no-browser': 'No Brave or Chrome profile was found: sign in to leetcode.com in Brave or Chrome first.',
  'keyring-locked': "The desktop keyring is locked, so the browser's LeetCode login cannot be read: unlock it and try again.",
  'signed-out': 'Neither Brave nor Chrome is signed in to leetcode.com: sign in in one of them, then try again.',
  'no-module': 'python3 lacks a module needed to read the LeetCode login: sudo apt install python3-cryptography python3-secretstorage',
  keychain: "macOS did not give out the browser's key, so its LeetCode login cannot be read. Try again and enter your Mac password when macOS asks about \"Safe Storage\": Allow asks again next time; Always Allow stops asking, for any program that asks the same way.",
};

/** His two LeetCode cookies, read from Brave or Chrome now. Kept in memory for one request; never stored, logged or printed. */
async function login() {
  noSync();
  try {
    // macOS asks for the Mac password before it gives out the browser's key (once, with Always Allow): time to type it
    const { stdout } = await promisify(execFile)('python3', ['-I', path.join(APP_DIR, 'server', 'lc-cookies.py')], { timeout: process.platform === 'darwin' ? 120000 : 20000 });
    const c = JSON.parse(stdout) as { LEETCODE_SESSION: string; csrftoken: string };
    if (!c.LEETCODE_SESSION || !c.csrftoken) throw new Error();
    return c;
  } catch (e: any) {
    // the helper prints one code word on stderr, never a cookie
    return fail(COOKIE_ERRORS[String(e?.stderr ?? '').trim()] ?? "Could not read the LeetCode login from Brave or Chrome.");
  }
}

// ---- no submissions to a live contest ---------------------------------------

const contestSlugs = new Map<string, string[]>(); // a contest's problem slugs, once read
async function readContestProblems(contest: string): Promise<string[]> {
  const info = await http('GET', `https://leetcode.com/contest/api/info/${contest}/`, { referer: `https://leetcode.com/contest/${contest}/` });
  if (!Array.isArray(info?.questions)) fail('no problem list');
  return info.questions.map((q: { title_slug?: string }) => String(q.title_slug));
}

/**
 * The live LeetCode contest that has this problem, else null. The gym never sends code for a contest problem while its
 * contest runs, Run's custom input included (lcSubmit refuses every problem then). Fails closed: a live contest whose problem list cannot
 * be read blocks every LeetCode problem until it ends.
 */
export async function liveContestOf(slug: string, now = Date.now(), contests: Contest[] = loadContests().list,
  problemsOf: (contest: string) => Promise<string[]> = readContestProblems): Promise<string | null> {
  for (const c of contests) {
    if (c.platform !== 'leetcode' || Date.parse(c.start) > now || endsAt(c) <= now) continue;
    let slugs = contestSlugs.get(c.id);
    if (!slugs) {
      try {
        slugs = await problemsOf(c.id);
        contestSlugs.set(c.id, slugs);
      } catch {
        return c.name; // unreadable: treat it as this problem's contest
      }
    }
    if (slugs.includes(slug)) return c.name;
  }
  return null;
}

/** Sends `path` with his login, then polls LeetCode's check endpoint until the verdict is in. */
async function judgeOnLeetCode(source: Source, endpoint: 'interpret_solution' | 'submit', lang: Lang, body: Record<string, unknown>) {
  if (!source.questionId) fail('This problem was imported before LeetCode Run existed: run `gym add-leetcode ' + source.slug + '` again.');
  const contest = await liveContestOf(source.slug);
  if (contest) fail(`${contest} is live and this may be one of its problems: the gym sends no code to LeetCode for it until the contest ends. Submit it on leetcode.com yourself.`);
  const c = await login();
  const h = {
    cookie: `LEETCODE_SESSION=${c.LEETCODE_SESSION}; csrftoken=${c.csrftoken}`, 'x-csrftoken': c.csrftoken,
    referer: `https://leetcode.com/problems/${source.slug}/`, origin: 'https://leetcode.com',
  };
  const start = await http('POST', `https://leetcode.com/problems/${source.slug}/${endpoint}/`, h, { lang, question_id: source.questionId, ...body });
  const id = start?.interpret_id ?? start?.submission_id;
  if (!id) fail(`LeetCode: it did not take the code${start?.error ? ` ("${String(start.error).slice(0, 200)}")` : ''}\nTry again in a minute.`);
  const r = await waitForVerdict(() => ask('GET', `https://leetcode.com/submissions/detail/${id}/check/`, h));
  return { ...r, id: String(id) };
}

/** Asks for the verdict once a second, for 90 seconds. One failed answer is no verdict, so it asks on; five in a row end it. */
export async function waitForVerdict(check: () => Promise<any>, pause = 1000): Promise<any> {
  let failed = 0, last = 'none in 90 seconds';
  for (let i = 0; i < 90 && failed < 5; i++) {
    await new Promise((ok) => setTimeout(ok, pause));
    try {
      const r = await check();
      if (r?.state === 'SUCCESS') return r;
      failed = 0;
    } catch (e) {
      failed++;
      last = why(e, 'leetcode');
    }
  }
  return fail(`LeetCode: no verdict came (${last})\nIt did take your code: look at your submissions on leetcode.com before you send it again.`);
}

/** LeetCode's Run on one custom input: its own expected answer, and what his code printed there. */
export async function lcRun(source: Source, code: string, input: string, lang: Lang = 'cpp') {
  const r = await judgeOnLeetCode(source, 'interpret_solution', lang, { typed_code: lcWrap(code, lang), data_input: input.trim() });
  return {
    expected: (r.expected_code_answer ?? []).filter((x: string) => x !== '').join('\n'),
    got: (r.code_answer ?? []).filter((x: string) => x !== '').join('\n'),
    status: String(r.status_msg ?? ''),
    error: String(r.full_compile_error || r.compile_error || r.full_runtime_error || r.runtime_error || ''),
  };
}

export interface LcVerdict {
  verdict: 'AC' | 'WA' | 'TLE' | 'RE' | 'CE';
  detail?: string; // what LeetCode called it when the gym's verdict is coarser (memory / output limit)
  id: string; status: string; passed: number; total: number;
  runtime?: string; runtimePercentile?: number; memory?: string; memoryPercentile?: number;
  input?: string; expected?: string; output?: string; stdout?: string; error?: string;
}

/** LeetCode's Submit. Status codes from its check endpoint: 10 AC, 11 WA, 12 MLE, 13 OLE, 14 TLE, 15 RE, 20 CE. */
export async function lcSubmit(source: Source, code: string, lang: Lang = 'cpp'): Promise<LcVerdict> {
  // his call (2026-12-14): during a contest, code sent from outside LeetCode's editor can be flagged as a violation
  const live = liveContest('leetcode');
  if (live) fail(`Submit to LeetCode is off while "${live.name}" runs (until ${new Date(endsAt(live)).toTimeString().slice(0, 5)}): during a contest, code sent from outside LeetCode's editor can be flagged. Submit after it ends, or on leetcode.com.`);
  const r = await judgeOnLeetCode(source, 'submit', lang, { typed_code: lcWrap(code, lang) });
  const map: Record<number, [LcVerdict['verdict'], string?]> = { 10: ['AC'], 11: ['WA'], 12: ['RE', 'memory limit exceeded'], 13: ['RE', 'output limit exceeded'], 14: ['TLE'], 15: ['RE'], 20: ['CE'] };
  const v = map[r.status_code];
  if (!v) fail(`LeetCode: it could not judge the code ("${r.status_msg ?? 'unknown'}")\nTry Submit again.`);
  const num = (x: unknown) => (typeof x === 'number' ? Math.round(x * 100) / 100 : undefined);
  const str = (x: unknown) => (typeof x === 'string' && x !== '' ? x : undefined);
  return {
    verdict: v[0], detail: v[1], id: r.id, status: String(r.status_msg), passed: Number(r.total_correct) || 0, total: Number(r.total_testcases) || 0,
    runtime: str(r.status_runtime), runtimePercentile: num(r.runtime_percentile), memory: str(r.status_memory), memoryPercentile: num(r.memory_percentile),
    input: str(r.last_testcase), expected: str(r.expected_output), output: str(r.code_output), stdout: str(r.std_output),
    error: str(r.full_compile_error || r.compile_error || r.full_runtime_error || r.runtime_error),
  };
}
