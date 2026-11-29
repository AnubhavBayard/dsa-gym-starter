# Learnings — Sample Student

Last updated: 2026-11-20

## Next focus

1. Binary search, typed from memory.
2. Trace two small inputs by hand before submitting.
3. Use map and set without looking up the syntax.

## Active mistakes

| Tag | Seen | Last seen | What happened | The fix |
|---|---|---|---|---|
| off-by-one | 2 | 2026-11-20 | Looped `for (int i = 0; i <= n; i++)` over an array of size n. | Loop while `i < n`. |
| uninitialised-variable | 3 | 2026-11-19 | Printed `int best;` before giving it a value. | Give every variable a starting value. |
| container-misuse | 2 | 2026-11-18 | Called `s.push_back(x)` on a `set<int>`. | Insert into a set with `s.insert(x)`. |
| missing-braces | 1 | 2026-11-18 | A two-line `if` without braces: the second line always ran. | Always write `{ }` on `if` and loops. |
| edge-case-missed | 1 | 2026-11-17 | Failed when the array had one element. | Test n = 1 by hand. |
| wrong-condition | 1 | 2026-11-17 | Used `>` where the statement said "at least". | Read the bound twice: at least means `>=`. |
| overflow | 1 | 2026-11-16 | Summed up to 10^5 values of 10^9 in an `int`. | Use `long long` for sums. |

## Fixed

(none yet)

## Concepts so far

| Concept | Status | Note |
|---|---|---|
| `vector` | practised | |
| `map` | explained | Counting with `cnt[x]++`. |
| `set` | explained | |
| Range-based for | introduced | |
| Binary search | explained | Read only. |
| Prefix sums | introduced | |
| Two pointers | explained | |
| Sorting with a comparator | explained | |
| `long long` | practised | |

## Going well

- Asks why until the reason is clear.
- Tests the sample inputs before submitting.
- Finds small bugs on his own after a hint.

## How he wants to be taught

- Explain the tool; he writes the code.
- Short traces on a concrete input.
- An honest verdict after each solve.
- Questions at his level.

## Problems done outside the app

| Problem | Topic | How it went |
|---|---|---|
