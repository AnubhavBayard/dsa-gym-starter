# Deterministic test generator. Run from the problem folder; writes tests/NN-label.in.
import random

random.seed(20261121)
N_MAX = 200000
Q_MAX = 50000
V = 10**9


def write(name, arr, queries):
    with open(f"tests/{name}.in", "w") as f:
        f.write(f"{len(arr)} {len(queries)}\n")
        f.write(" ".join(map(str, arr)) + "\n")
        f.write("\n".join(map(str, queries)) + "\n")


write("01-small", [1, 2, 2, 4, 4, 4, 9], [2, 4, 9, 1, 3])
write("02-min-n1", [5], [5])
write("03-n1-absent", [5], [4, 6, 5])
write("04-appears-once", [1, 3, 5, 7, 9, 11, 13], [7, 1, 13, 5])
write("05-absent", [10, 10, 20, 20, 30, 30], [5, 15, 25, 35])
write("06-all-equal", [8] * 12, [8, 7, 9])
write("07-runs-at-both-ends", [1, 1, 1, 5, 9, 9, 9], [1, 9, 5])
a = sorted(random.randint(-50, 50) for _ in range(1000))
write("08-medium-random", a, [random.randint(-55, 55) for _ in range(1000)])
a = sorted(random.randint(-V, V) for _ in range(N_MAX))
write("09-large-mostly-once", a, [random.choice(a) if random.random() < 0.6 else random.randint(-V, V) for _ in range(Q_MAX)])
# Largest legal input. Two long runs with a gap between them: queries for the gap value and for
# values past either end force a scan from both ends to walk the whole array.
a = [1] * (N_MAX // 2) + [3] * (N_MAX // 2)
write("10-max-two-runs", a, [(2, 0, 4, 2)[i % 4] for i in range(Q_MAX)])
