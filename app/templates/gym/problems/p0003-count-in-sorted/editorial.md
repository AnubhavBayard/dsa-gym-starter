## Approach

Because the array is sorted, all copies of X sit next to each other. Find the index of the first copy and the index of the last copy with two binary searches. The count is `last - first + 1`. If X is not found, the count is 0.

Another way to say the same thing: count = (number of elements ≤ X) − (number of elements < X).

## Complexity

O(log N) per query, O(N + Q log N) in total. Counting with a loop over the array is O(N) per query, which is up to 2 × 10^10 steps at the limits.

## Common traps

- X not present: `last - first + 1` with both at -1 gives 1, not 0. Handle "not found" first.
- X appears once: the count is 1, and first equals last.
- Every element equal to X: the count is N.

This is the classic "count occurrences in a sorted array". In the STL: `upper_bound(...) - lower_bound(...)`, or `equal_range`.
