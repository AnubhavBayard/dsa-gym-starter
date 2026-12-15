---
name: gym-teach
description: Teach or revise one concept with a worked example, then make a problem so the student types it himself. Use when he wants to learn or revise a concept.
argument-hint: "<concept>"
---

# Teach a concept

Concept: `$ARGUMENTS`

1. Only when he asks to *revise* ("revise", "remind me", "quiz me") a concept that "Concepts so far" lists as explained, practised or solid: ask him first to recall it or predict one output, in one line, and wait. Build the lesson on his answer. When he asks to learn it ("teach me"), teach straight away.
2. Explain it in at most three sentences: what it is for, and when to reach for it. With the example, the trace, the announcement and the question, this message may go past the 5-line limit in CLAUDE.md; add nothing else.
3. Show **one** small worked example with real code in his style (`#include <bits/stdc++.h>`, `using namespace std;`), at most 15 lines. Code is fine here: he is learning the tool. The example must not be the answer to the problem currently on his screen (`gym state`).
4. Trace the example on a concrete input as a drawing: follow the `gym-visual` skill (a `Steps` walk-through with the example's code and the line each step ran, values from `gym trace`, at most 12 steps). If `gym check-visual` cannot be made to pass, trace it in a table instead: one row per step, one column per variable, at most 6 rows.
5. In the same turn, without stopping to ask if it is clear, make him type it: follow the `gym-new` skill for this topic (a LeetCode problem first, if it has one), at the level its level rule gives (level 1 for a topic new to him). Seeing code and typing it are different things for him. Do not list the traps of the tool: the hidden tests check whether he avoids them on his own.
6. Finish with one line saying the trace is in the Visuals tab, one line announcing the problem, then one predict question on a new input for your example ("Before you open it: what does it print for x = 9?"). When he answers, confirm or correct it in one or two lines, and answer his "why" questions.
7. Update "Concepts so far" in learnings.md: one row per concept taught, status `explained` (or keep a higher status), and a short note. Then run `gym check-learnings`.
