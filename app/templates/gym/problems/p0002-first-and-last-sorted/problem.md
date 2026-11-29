You are given a sorted array of N integers. Values may repeat. There are Q queries; each query is one integer X.

For every query, print the index of the first occurrence of X and the index of the last occurrence of X, separated by a space. If X is not in the array, print -1 -1. Indices start at 0.

There are many queries, so scanning the array for every query is too slow.

## Input Format

- The first line has two integers N and Q.
- The second line has N integers in non-decreasing order: the array.
- Each of the next Q lines has one integer X.

## Output Format

Print Q lines. Line i has two integers: the first and last index of X for query i, or -1 -1.

## Constraints

- 1 ≤ N ≤ 200000
- 1 ≤ Q ≤ 50000
- −10^9 ≤ every array value and every X ≤ 10^9
- The array is sorted in non-decreasing order.

## Explanation

In sample 1 the array is 1 3 3 3 5 7 7. The value 3 sits at indices 1, 2 and 3, so the answer is 1 3. The value 7 sits at indices 5 and 6. The value 4 is not present, so the answer is -1 -1.
