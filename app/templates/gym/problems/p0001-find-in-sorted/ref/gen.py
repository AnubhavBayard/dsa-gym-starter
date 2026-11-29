# Deterministic test generator. Run from the problem folder; writes tests/NN-label.in.
import random

random.seed(20261120)
N_MAX = 200000
Q_MAX = 100000
V = 10**9


def write(name, arr, queries):
    with open(f"tests/{name}.in", "w") as f:
        f.write(f"{len(arr)} {len(queries)}\n")
        f.write(" ".join(map(str, arr)) + "\n")
        f.write("\n".join(map(str, queries)) + "\n")


def distinct_sorted(n, lo=-V, hi=V):
    return sorted(random.sample(range(lo, hi + 1), n))


write("01-small", [1, 3, 4, 9, 15, 22], [4, 22, 1, 10, 15])
write("02-min-n1", [7], [7])
write("03-n1-absent", [7], [6, 8, 7])
write("04-two-elements", [-5, 5], [-5, 5, 0, -6, 6])
write("05-first-and-last", list(range(10, 110, 10)), [10, 100, 10, 100])
write("06-all-absent", [2, 4, 6, 8, 10, 12], [1, 3, 5, 7, 9, 11, 13])
a = distinct_sorted(50, -100, 100)
write("07-negatives", a, [random.randint(-110, 110) for _ in range(60)])
a = distinct_sorted(1000)
write("08-medium-random", a, [random.choice(a) if random.random() < 0.6 else random.randint(-V, V) for _ in range(1000)])
a = distinct_sorted(N_MAX)
write("09-large-random", a, [random.choice(a) if random.random() < 0.5 else random.randint(-V, V) for _ in range(Q_MAX)])
# Largest legal input, built so a scan from the left always walks the whole array.
a = distinct_sorted(N_MAX, -V, V - 1)
write("10-max-near-the-end", a, [a[-1] if i % 2 == 0 else V for i in range(Q_MAX)])
