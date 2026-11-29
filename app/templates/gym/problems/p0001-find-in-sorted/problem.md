You are given a sorted array of N **distinct** integers and Q queries. Each query is one integer X.

For every query, print the index of X in the array, or -1 if X is not in the array. Indices start at 0.

There are many queries, so checking every element for every query is too slow.

## Input Format

- The first line has two integers N and Q.
- The second line has N integers in increasing order: the array.
- Each of the next Q lines has one integer X.

## Output Format

Print Q lines. Line i is the answer to query i: the index of X, or -1.

## Constraints

- 1 ≤ N ≤ 200000
- 1 ≤ Q ≤ 100000
- −10^9 ≤ every array value and every X ≤ 10^9
- The array is strictly increasing (no value repeats).

## Explanation

In sample 1 the array is 2 5 8 12 20. The value 12 is at index 3. The value 7 is not present, so the answer is -1. The value 2 is at index 0.
