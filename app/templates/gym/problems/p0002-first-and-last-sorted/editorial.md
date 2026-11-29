## Approach

Run binary search twice.

For the first occurrence: when `arr[mid] == x`, remember `mid` as the answer, then keep searching the left half (`hi = mid - 1`), because an earlier copy may exist.

For the last occurrence: when `arr[mid] == x`, remember `mid`, then keep searching the right half (`lo = mid + 1`).

Both answers start at -1, so a missing X prints -1 -1 with no extra work.

## Complexity

O(log N) per query, O(N + Q log N) in total. Scanning from both ends is O(N) per query, which is up to 2 × 10^10 steps at the limits.

## Common traps

- X appears exactly once: first and last are the same index. Code that sets `last` only on a second match prints the wrong answer.
- N = 1.
- Stopping at the first match (`break`) gives some occurrence, not the first one.
- Leaving `first` or `last` without a starting value.

This is the classic "Find First and Last Position of Element in Sorted Array" (LeetCode 34). In the STL: `lower_bound` gives the first position, `upper_bound` minus one gives the last.
