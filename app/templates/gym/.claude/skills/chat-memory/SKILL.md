---
name: chat-memory
description: Recall what the student and you said in earlier conversations (other days, other weeks) without loading them. Use when he points at something said before ("as I told you", "last time", "yesterday", "you promised", "the one we did"), when a greeting needs what he did last time, or before you ask him something he may already have answered.
---

# Chat memory

Each day is a new conversation. The app writes what was said to `chats/`. You only read there.

- `chats/<day>.md`: one day. `## HH:MM <id>` starts an exchange: the lines with `>` are his message, the text under them is your final answer. `<id>` is the problem that was open in the app, which is not always the one he was asking about. `[image]` is an image that was not kept; from 2026-12-11 on, your `Image:` line under it says what it showed.
- `chats/weeks/<year>-W<week>.md`: the summary of a finished week, about 500 words, written by a smaller model from the day files. Good for finding the day; not proof of a detail.

Go cheapest first, and stop as soon as you have the answer.

1. `gym recall <words>`: two or three words he would have used (a problem's name, a topic, a term). It prints the exchanges that have every word, newest first, in at most about 6,000 characters. This answers most questions.
2. For "last time", or when step 1 finds nothing: `gym recall` with no words. It lists his messages of the last day before today, the week summaries, and the days that have no summary yet. For a greeting that list is enough. For the bigger picture (what did we do that week) read the one week summary that covers the time.
3. A detail is still missing: Read one day file, the one step 1 or the summary points to. For a long day use the Read tool's `offset` and `limit` around the time you need.

Rules:

- At most one week summary and one day file for one question. If that is not enough, tell him what you found and ask.
- A date, a promise or a number taken from a week summary: confirm it with `gym recall` before you state it.
- Never read Claude Code's own transcripts (`.jsonl`), never ask him to paste an old chat again, never edit `chats/`.
- What should last (how he wants to be taught, a mistake pattern) belongs in `learnings.md`. Chats are only what was said.
