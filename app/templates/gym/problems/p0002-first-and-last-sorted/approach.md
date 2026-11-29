## What changes when values repeat?

In a sorted array, where do all copies of the same value sit relative to each other? Draw 1 3 3 3 7 and mark them.

## You found one copy. Now what?

Walking left and right from it works, but think of an array where every element is the same value. How many steps is that per query?

## Can the search itself find the edge?

When the middle element equals X you do not have to stop. If you want the first copy, which half could still hold an earlier one?

## One search or two?

The first copy and the last copy are two different questions. What is the smallest change between the search for one and the search for the other?

## Try it by hand

Use 1 3 3 3 7 and look for 3. Write down the range that is still possible after each look, for the first copy and then for the last.
