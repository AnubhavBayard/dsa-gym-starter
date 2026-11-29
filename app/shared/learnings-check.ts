// The learnings.md contract (design brief, "learnings.md contract"): the coach writes the file, the
// Learnings tab parses it (shared/learnings.ts). `gym check-learnings` runs this after every coach edit.
import { CONCEPT_STATUSES } from './learnings';

const SECTIONS = ['Next focus', 'Active mistakes', 'Fixed', 'Concepts so far', 'Going well', 'How he wants to be taught'];
const CONCEPT_STATUS: readonly string[] = CONCEPT_STATUSES;
const TABLES: Record<string, string[]> = {
  'Active mistakes': ['Tag', 'Seen', 'Last seen', 'What happened', 'The fix'],
  Fixed: ['Tag', 'Fixed on', 'The fix'],
  'Concepts so far': ['Concept', 'Status', 'Note'],
};
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
/** Cells of one table row. A `|` inside a code span (C++ `||`) is text, the same rule as the page's parser. */
function cells(row: string): string[] {
  const out = [''];
  let code = false;
  for (const ch of row.trim().replace(/^\||\|$/g, '')) {
    if (ch === '`') code = !code;
    if (ch === '|' && !code) out.push('');
    else out[out.length - 1] += ch;
  }
  return out.map((c) => c.trim());
}

/** Every way the text breaks the contract, in plain words; empty when it follows it. */
export function checkLearnings(text: string): string[] {
  const lines = text.replace(/\r/g, '').split('\n');
  const out: string[] = [];
  if (!/^# Learnings — \S/.test(lines[0] ?? '')) out.push('line 1 must be "# Learnings — <name>"');
  if (!lines.some((l) => /^Last updated: \d{4}-\d{2}-\d{2}$/.test(l))) out.push('needs the line "Last updated: YYYY-MM-DD" (the date and nothing else)');
  if (lines.length > 150) out.push(`${lines.length} lines: keep it under 150 (merge and tighten)`);

  const sections: { title: string; body: string[] }[] = [];
  for (const l of lines) {
    const m = /^## (.+)$/.exec(l);
    if (m) sections.push({ title: m[1].trim(), body: [] });
    else sections[sections.length - 1]?.body.push(l);
  }
  const known = sections.filter((s) => SECTIONS.includes(s.title));
  for (const name of SECTIONS) if (!known.some((s) => s.title === name)) out.push(`section "## ${name}" is missing`);
  const order = known.map((s) => s.title);
  if (order.join() !== SECTIONS.filter((n) => order.includes(n)).join()) out.push(`sections must come in this order: ${SECTIONS.join(', ')}`);

  for (const s of known) {
    const body = s.body.filter((l) => l.trim());
    const at = `"## ${s.title}"`;
    if (s.title === 'Next focus') {
      const items = body.filter((l) => /^\d+\.\s/.test(l));
      if (items.length !== body.length) out.push(`${at}: only numbered items ("1. ...")`);
      if (items.length < 1 || items.length > 3) out.push(`${at}: 1 to 3 items, found ${items.length}`);
      items.forEach((l, i) => {
        const n = words(l.replace(/^\d+\.\s/, ''));
        if (n > 14) out.push(`${at} item ${i + 1}: ${n} words, at most 14`);
      });
    } else if (s.title === 'Going well' || s.title === 'How he wants to be taught') {
      if (body.some((l) => !/^- /.test(l))) out.push(`${at}: bullets only ("- ...")`);
      if (s.title === 'Going well') {
        if (body.length > 5) out.push(`${at}: at most 5 bullets, found ${body.length}`);
        body.forEach((l, i) => {
          const n = words(l.slice(2));
          if (n > 16) out.push(`${at} bullet ${i + 1}: ${n} words, at most 16`);
        });
      }
    } else if (TABLES[s.title]) {
      if (s.title === 'Fixed' && body.length === 1 && body[0].trim() === '(none yet)') continue;
      const want = TABLES[s.title];
      if (body.length < 2 || cells(body[0]).join('|') !== want.join('|') || !/^\|[\s|:-]+\|$/.test(body[1].trim())) {
        out.push(`${at}: a table with the columns ${want.join(' | ')}` + (s.title === 'Fixed' ? ', or the single line "(none yet)"' : ''));
        continue;
      }
      body.slice(2).forEach((row, i) => {
        const c = cells(row);
        if (!row.trim().startsWith('|') || c.length !== want.length) return out.push(`${at} row ${i + 1}: needs ${want.length} cells`);
        if (s.title === 'Concepts so far' && !CONCEPT_STATUS.includes(c[1])) out.push(`${at} row ${i + 1}: status "${c[1]}" must be one of ${CONCEPT_STATUS.join(', ')}`);
        if (s.title === 'Active mistakes' && !/^\d+$/.test(c[1])) out.push(`${at} row ${i + 1}: Seen must be a number`);
        if (s.title === 'Active mistakes' && !/^\d{4}-\d{2}-\d{2}$/.test(c[2])) out.push(`${at} row ${i + 1}: Last seen must be YYYY-MM-DD`);
        if (s.title === 'Fixed' && !/^\d{4}-\d{2}-\d{2}$/.test(c[1])) out.push(`${at} row ${i + 1}: Fixed on must be YYYY-MM-DD`);
      });
    }
  }
  return out;
}
