#!/usr/bin/env node
// Stands in for `claude` in tests. Emulates the hooks: SessionStart -> gym coach-idle,
// each submitted line -> gym context (UserPromptSubmit), then gym coach-idle (Stop). Each gets its JSON on the
// standard input, with the fields the chat log reads (measured on Claude Code 2.1.337).
const { execFileSync } = require('child_process');
// Started as a Claude tab (server/tabs.ts passes --session-id or --resume): his own Claude Code has no gym hooks.
const asTab = process.argv.includes('--session-id') || process.argv.includes('--resume');
const gym = (input, ...a) => {
  if (asTab) return '';
  try {
    return execFileSync('gym', a, { encoding: 'utf8', input: JSON.stringify(input) });
  } catch (e) {
    return `GYM-ERROR ${e.message}`;
  }
};
const say = (s) => process.stdout.write(s + '\n');
say(`STUB READY args=${JSON.stringify(process.argv.slice(2))}`);
say(`CWD=${process.cwd()}`);
say(`APIKEY=${process.env.ANTHROPIC_API_KEY ? 'present' : 'absent'} AUTHTOKEN=${process.env.ANTHROPIC_AUTH_TOKEN ? 'present' : 'absent'} CLAUDECODE=${process.env.CLAUDECODE ? 'present' : 'absent'}`);
say(`TERM=${process.env.TERM} COLORTERM=${process.env.COLORTERM} PATH0=${process.env.PATH.split(':')[0]}`);
say(`SIZE=${process.stdout.columns}x${process.stdout.rows}`);
process.stdout.on('resize', () => say(`SIZE=${process.stdout.columns}x${process.stdout.rows}`));
setTimeout(() => {
  gym({ hook_event_name: 'SessionStart' }, 'coach-idle');
  say('IDLE-MARKED');
}, Number(process.env.STUB_START_DELAY || 0));

let line = '';
const queue = [];
let working = false;
function work() {
  if (working || !queue.length) return;
  working = true;
  const text = queue.shift();
  const context = gym({ hook_event_name: 'UserPromptSubmit', prompt: text }, 'context');
  say(`GOT: ${text}`);
  for (const l of context.split('\n').filter(Boolean)) say(`CTX: ${l}`);
  setTimeout(() => {
    say(`DONE: ${text}`);
    gym({ hook_event_name: 'Stop', last_assistant_message: `DONE: ${text}` }, 'coach-idle');
    working = false;
    work();
  }, Number(process.env.STUB_WORK_MS || 400));
}
process.stdin.setRawMode(true);
process.stdin.on('data', (d) => {
  for (const ch of d.toString()) {
    if (ch === '\r') {
      queue.push(line);
      line = '';
      work();
    } else if (ch === '\x03') process.exit(0);
    else line += ch;
  }
});
