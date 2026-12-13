---
name: gym-visual
description: Draw something for the student in the Visuals tab, a walk-through of code he steps through, an array with moving pointers, bits, a grid or DP table, a quick question, numbers as bars. Use when he asks to see, trace or visualise something, when a "why" needs more than a six-row table or is about positions that move, and for the trace in gym-teach.
argument-hint: "<what to show>"
---

# Draw it

What to show: `$ARGUMENTS`

A drawing is a fenced block whose language is `visual`, inside a markdown file of the gym. The app draws it wherever he reads that file. He steps through it himself: nothing plays.

1. Decide the one thing he should see, and the smallest input that shows it: an array of at most 8 cells, 3 to 12 steps. One idea per drawing.
2. Check what you may show. A drawing may show only what chat may say (CLAUDE.md: "Rules that don't bend", "What you give him is recorded", "How you teach").
   - A problem he has not solved: the drawing is a hint. Take its level from the `gym-hint` skill and record it with `gym log-hint <problem> <level>`. Level 1 is the input with one `Quiz` and no approach. Level 2 is the approach moving on a sample, with no code. Never the code of the answer.
   - Its inputs come from the problem's samples. Never an input only the hidden tests have, and never a word about what they check.
   - His own code, or the example you are teaching: all of it may be shown, with its lines.
3. Take every value from a run, not from your head. Write the code with one printed line per step as `visuals/src/<key>.cpp`. For his code that is a copy of `workspace/<id>/main.cpp` with the prints added: never edit `workspace/`. Then run `gym trace visuals/src/<key>.cpp --input <file>` (leave `--input` out when it reads nothing) and copy the values from what it prints. One wrong number in a picture teaches him the wrong thing.
   No run is needed for `Bits` (the app works out the binary digits from the number) or for a single state he can check at a glance.
4. For the first drawing of a session, run `gym visual-help`. It prints every component with its arguments, the marks, the limits and three examples. Do not guess a component or an argument.
5. Write `visuals/<key>.md` (lower case and dashes: `binary-search-lo-hi.md`). The first line is `# <what it shows>`: that is the card's title, and with one drawing in the file it is the only title he sees, so make it say what the picture shows. Then at most one line of text, then the block. One subject per file. To improve a drawing, rewrite its file: he sees it change at once.
6. Run `gym check-visual visuals/<key>.md`. Fix what it reports and run it again until it prints OK. A drawing with a mistake is not drawn at all: he sees "The coach drew this one wrong" in its place.
7. In chat, one line that says where it is and what to do with it, never its content: "Drew it: Visuals tab, Binary search step by step. Before step 3, guess where hi goes." End with at most that one question.

## What makes a drawing good

- The first step is the start, before anything ran. Every later step is one decision and the change it makes: the picture, the variables and the lit `line` all show the moment just AFTER that line ran, and the caption says why ("a[3] is 5, smaller than 7: lo = mid + 1" with lo already on its new cell). A line lit with its change still to come teaches him the wrong line.
- Every step shows the same parts in the same order, so only what changed moves. Define the array once (`a = [1, 3, 4]`) and use it in every step. Give two arrays in one step different labels.
- A caption says what just happened and why, in at most 12 words. The marks mean the same everywhere: `now` the cell this step is about, `ref` the cells it reads or compares with, `good` a match or the answer, `bad` a mismatch, `off` out of play (a thrown-away half, never a value that just changed). In a still picture `now` marks the one cell your label is about.
- `Steps` with `code` and `line` when the point is how the code runs. Without them when the point is the idea.
- Make him think before he sees: put a `Quiz` in the step before the move ("a[5] is 8. Where does hi go?") so he predicts and Next shows the answer, or one `Quiz` under a still picture. Each wrong option is a mistake he could really make, and its `whyNot` line names that mistake without giving the answer.
- `Compare` needs its `note`: where the numbers come from (computed, measured or modelled), as "Numbers" in CLAUDE.md says.
- At most two `Ask` buttons, each a question he is likely to have next.

## His clicks reach you as messages

- A button inside a drawing sends you a message that starts with `About your drawing "<title>":`. Answer it like any question of his, by the same rules. When the answer needs the picture, rewrite that drawing's file (or add a step to it) and end your chat line with where it is.
- "A drawing of yours does not draw: ..." means the page refused one. Run `gym check-visual` with no file: it checks every drawing in `visuals/` and `advice/` and names the broken one. Fix that file, check again, and tell him in one line.
- If he says a drawing is wrong, check it against a run, fix the file, and say in one line what you changed.

## Other places a drawing can go

The same block draws in any markdown file he reads. Run `gym check-visual <file>` on whichever file you wrote.

- An Advice card (`advice/<key>.md`), by the rules of "Advice" in CLAUDE.md: a card only grows, so add a block and never replace one.
- A problem's editorial, written with the problem.
- His notes, only when he asks ("put this in my notes"), under the heading he names.
