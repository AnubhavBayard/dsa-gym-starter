## How much work is the obvious way?

Checking every element for every query is N steps per query. Multiply N by Q at the largest limits and compare with the roughly 10^8 simple steps that fit in a second.

## What does "sorted" give you for free?

Pick any one element and compare it with X. Before looking at anything else, what do you now know about every element on one side of it?

## Which element is the best one to look at?

You want each look to rule out as many elements as possible, whichever way the comparison goes. Where should you look?

## Try it by hand

Take the array 2 5 8 12 20 and look for 12. Write down which part of the array is still possible after each look.
