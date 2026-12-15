import './env';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { debugEval, debugFrame, debugPause, debugStart, debugStep, debugStop, parseMi } from '../shared/debug';
import { compile } from '../shared/judge';

after(debugStop);

const CODE = `#include <bits/stdc++.h>
using namespace std;
int twice(int x) {
    int y = x * 2;
    return y + 1;
}
int main() {
    int n; cin >> n;
    vector<int> v(n);
    for (auto &x : v) cin >> x;
    long long s = 0;
    for (int i = 0; i < n; i++) s += twice(v[i]);
    cout << s << endl;
    return 0;
}
`;
const build = (code: string) => {
  const c = compile(code, 'debug');
  assert.ok(c.ok, c.stderr);
  return c.bin;
};

test('MI records parse: tuples, lists of results, escapes', () => {
  const r = parseMi('7^done,stack=[frame={level="0",func="main",file="main.cpp",line="12"},frame={level="1",func="f"}],s="a\\"b\\n"');
  assert.equal(r?.token, 7);
  assert.equal(r?.cls, 'done');
  assert.deepEqual(r?.data.stack, [{ level: '0', func: 'main', file: 'main.cpp', line: '12' }, { level: '1', func: 'f' }]);
  assert.equal(r?.data.s, 'a"b\n');
  assert.equal(parseMi('(gdb) '), null);
});

test('breakpoint, step into his function (not std::), variables, evaluate, step out, continue to the end', async () => {
  let st = await debugStart(build(CODE), '3\n1 2 3\n', [12]);
  assert.equal(st.status, 'paused');
  assert.equal(st.reason, 'breakpoint');
  assert.deepEqual([st.frames[st.frame].file, st.frames[st.frame].line], ['main.cpp', 12]); // the editor highlights main.cpp lines only
  assert.equal(st.vars.find((v) => v.name === 'n')?.value, '3');
  assert.match(st.vars.find((v) => v.name === 'v')?.value ?? '', /\{1, 2, 3\}/);

  st = await debugStep('step', [12]); // v[i] is std::vector::operator[]: skipped, so it lands in twice()
  assert.equal(st.frames[0].func, 'twice');
  assert.equal(st.frames[0].line, 4);
  assert.deepEqual(st.vars.find((v) => v.name === 'x'), { name: 'x', value: '1', arg: true });
  assert.equal(st.frames[1].func, 'main');
  assert.ok((await debugFrame(1)).some((v) => v.name === 's'));
  assert.equal(await debugEval('x * 10 + 1', 0), '11');

  st = await debugStep('finish', [12]);
  assert.equal(st.reason, 'finish');
  assert.equal(st.returned, '3');
  assert.equal(st.frames[0].func, 'main');

  st = await debugStep('continue', [5]); // a breakpoint set while paused: the next call stops in twice()
  assert.equal(st.reason, 'breakpoint');
  assert.equal(st.frames[0].line, 5);
  assert.equal(st.vars.find((v) => v.name === 'x')?.value, '2');

  st = await debugStep('continue', []); // breakpoint cleared: runs to the end
  assert.equal(st.status, 'exited');
  assert.equal(st.exitCode, 0);
  assert.equal(st.stdout.trim(), '15');
  await assert.rejects(debugStep('next', []), /No debug session/);
});

test('a crash pauses on its line with the signal named', async () => {
  const code = CODE.replace('    long long s = 0;', '    int *p = nullptr;\n    *p = 1;\n    long long s = 0;');
  const st = await debugStart(build(code), '1\n5\n', []);
  assert.equal(st.status, 'paused');
  assert.equal(st.reason, 'signal');
  assert.match(st.signal ?? '', /SIGSEGV/);
  assert.equal(st.frames[st.frame].line, 12);
  debugStop();
});

test('Pause stops an endless loop', async () => {
  const code = CODE.replace('    cout << s << endl;', '    while (true) s++;');
  let st = await debugStart(build(code), '0\n', [11]);
  assert.equal(st.frames[st.frame].line, 11);
  const running = debugStep('continue', []);
  await new Promise((r) => setTimeout(r, 300));
  debugPause();
  st = await running;
  assert.equal(st.status, 'paused');
  assert.equal(st.reason, 'pause');
  assert.equal(st.frames[st.frame].line, 13);
  debugStop();
  await assert.rejects(debugFrame(0), /No debug session/);
});
