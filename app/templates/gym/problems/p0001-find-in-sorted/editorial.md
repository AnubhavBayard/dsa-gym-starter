## Approach

Keep two ends, `lo = 0` and `hi = n - 1`. Look at the middle element. If it equals X, that is the answer. If it is smaller than X, X can only be to the right, so move `lo` to `mid + 1`. Otherwise move `hi` to `mid - 1`. Stop when `lo > hi`: X is not there, print -1.

Each step throws away half of what is left, so one query takes about 18 steps for 200000 elements.

## Complexity

O(log N) per query, O(N + Q log N) in total. A linear scan per query is O(N × Q) = 2 × 10^10 steps at the limits, which does not fit in one second.

## Common traps

- Loop condition `lo < hi` instead of `lo <= hi`: misses the case where one element is left (N = 1, or X at either end).
- `hi = mid` or `lo = mid` instead of `mid - 1` / `mid + 1`: the loop never ends.
- Starting the answer without a value. Start it at -1.

This is the classic "Binary Search" problem. `binary_search` and `lower_bound` in the STL do the same job.
