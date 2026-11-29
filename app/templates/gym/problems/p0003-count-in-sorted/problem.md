You are given a sorted array of N integers. Values may repeat. There are Q queries; each query is one integer X.

For every query, print how many times X appears in the array.

There are many queries, so counting by walking the whole array for every query is too slow.

## Input Format

- The first line has two integers N and Q.
- The second line has N integers in non-decreasing order: the array.
- Each of the next Q lines has one integer X.

## Output Format

Print Q lines. Line i is the number of times X appears for query i.

## Constraints

- 1 ≤ N ≤ 200000
- 1 ≤ Q ≤ 100000
- −10^9 ≤ every array value and every X ≤ 10^9
- The array is sorted in non-decreasing order.

## Explanation

In sample 1 the array is 1 2 2 2 5 5 9. The value 2 appears 3 times, the value 5 appears 2 times, and the value 4 does not appear, so the answer is 0. The value 9 appears once.
