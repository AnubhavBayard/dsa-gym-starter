# Deterministic test generator. Run from the problem folder; writes tests/NN-label.in.
import random

random.seed(20261122)
N_MAX = 200000
Q_MAX = 100000
V = 10**9


def write(name, arr, queries):
    with open(f"tests/{name}.in", "w") as f:
        f.write(f"{len(arr)} {len(queries)}\n")
        f.write(" ".join(map(str, arr)) + "\n")
        f.write("\n".join(map(str, queries)) + "\n")


write("01-small", [1, 1, 3, 3, 3, 8], [1, 3, 8, 2, 9])
write("02-min-n1", [4], [4])
write("03-n1-absent", [4], [3, 5, 4])
write("04-appears-once", [2, 4, 6, 8, 10], [6, 2, 10])
write("05-absent", [5, 5, 7, 7, 7, 11], [1, 6, 9, 12])
write("06-all-equal", [3] * 15, [3, 2, 4])
write("07-negatives", [-9, -9, -4, -4, -4, 0, 0, 6], [-9, -4, 0, 6, -5])
a = sorted(random.randint(-30, 30) for _ in range(1000))
write("08-medium-random", a, [random.randint(-35, 35) for _ in range(1000)])
a = sorted(random.randint(-1000, 1000) for _ in range(N_MAX))
write("09-large-many-repeats", a, [random.randint(-1010, 1010) for _ in range(Q_MAX)])
# Largest legal input: every element equal, so the count reaches N.
write("10-max-all-equal", [V] * N_MAX, [V if i % 3 else -V for i in range(Q_MAX)])
