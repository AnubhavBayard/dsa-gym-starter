// Markdown from gym/ files (notes, statements, learnings), sanitised before it touches the page.
//   <Markdown text={note.body} />
// - Fenced code is highlighted with Monaco's colorize (loaded on first use); a fence without a language is read as C++.
// - An inline-code problem id (`p0001-find-in-sorted`) becomes a chip with that problem's status, title and level that
//   opens it in Practice. The problem list and the open callback come from <ProblemRefs.Provider> (the shell sets it).
// - Links go through the shell's desktop handler (http opens in his default browser).
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { loadMonaco } from './monaco';

export interface ProblemRef { id: string; title: string; level: number; status: string }
export const ProblemRefs = createContext<{ problems: ProblemRef[]; open(id: string): void }>({ problems: [], open: () => {} });

const ID = 'p\\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*'; // = PROBLEM_ID in shared/store.ts (that module needs node, so it is repeated here)
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const WORD: Record<string, string> = { new: 'New', attempted: 'Attempted', solved: 'Solved', studied: 'Studied' };

function chip(p: ProblemRef) {
  const bars = [4, 6, 8, 10, 12].map((h, i) => `<i${i < p.level ? ' class="on"' : ''} style="height:${h}px"></i>`).join('');
  const status = WORD[p.status] ?? p.status;
  return `<button type="button" class="chip chip-problem" data-problem="${esc(p.id)}" data-tip="${esc(`${status} · level ${p.level} · open in Practice`)}"`
    + ` aria-label="${esc(`${p.title}, ${status}, level ${p.level}: open in Practice`)}">`
    + `<i class="glyph glyph-${esc(p.status)}" aria-hidden="true"></i><span>${esc(p.title)}</span><span class="lvl" aria-hidden="true">${bars}</span></button>`;
}

/** The sanitised HTML with code blocks wrapped and known problem ids turned into chips. Exported for the check script. */
export function renderMarkdown(text: string, problems: ProblemRef[]): string {
  const byId = new Map(problems.map((p) => [p.id, p]));
  return DOMPurify.sanitize(marked.parse(text, { async: false }) as string)
    .replace(new RegExp(`(<pre>)?<code>(${ID})</code>`, 'g'), (m, pre, id) => (!pre && byId.has(id) ? chip(byId.get(id)!) : m))
    .replace(/<pre><code(?: class="language-([\w+#-]+)")?>/g, (_m, lang) =>
      `<div class="codeblock"><div class="codeblock-bar">${esc(lang ?? 'cpp')}</div><pre><code data-lang="${esc(lang ?? 'cpp')}">`)
    .replace(/<\/code><\/pre>/g, '</code></pre></div>');
}

const LANG: Record<string, string> = { 'c++': 'cpp', cc: 'cpp', h: 'cpp', hpp: 'cpp' };

export function Markdown({ text, className }: { text: string; className?: string }) {
  const { problems, open } = useContext(ProblemRefs);
  const html = useMemo(() => renderMarkdown(text, problems), [text, problems]);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const blocks = [...host.current!.querySelectorAll<HTMLElement>('code[data-lang]')];
    if (!blocks.length) return;
    let gone = false;
    loadMonaco().then((monaco) => Promise.all(blocks.map(async (code) => {
      const src = code.textContent ?? '';
      const lang = code.dataset.lang!.toLowerCase();
      const out = await monaco.editor.colorize(src.replace(/\n$/, ''), LANG[lang] ?? lang, { tabSize: 4 });
      if (!gone && code.isConnected && code.textContent === src) { code.innerHTML = out; code.dataset.highlighted = ''; }
    }))).catch(() => { /* highlighting is a nicety: the code stays readable as plain text */ });
    return () => { gone = true; };
  }, [html]);

  return (
    <div ref={host} className={`md ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: html }}
      onClick={(e) => {
        const id = (e.target as Element).closest?.<HTMLElement>('[data-problem]')?.dataset.problem;
        if (id) open(id);
      }} />
  );
}
