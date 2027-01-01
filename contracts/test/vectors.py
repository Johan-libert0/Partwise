"""Exact pricing answers, worked out with 60-digit decimals. Used by the contract and website tests.
Run: python test/vectors.py"""
import json, random
from decimal import Decimal as D, getcontext, ROUND_FLOOR
getcontext().prec = 60
W = D(10) ** 18
random.seed(20261230)

def buy(r, w, k, s):
    l = sum(w[j] / W * ((r[j] + s) / r[j]).ln() for j in range(len(r)) if j != k)
    return r[k] + s - r[k] * (-l / (w[k] / W)).exp()

def sell(r, w, k, q):
    def f(x): return sum(w[j] / W * ((r[j] + (q if j == k else 0) - x) / r[j]).ln() for j in range(len(r)))
    lo, hi = D(0), min([q] + [r[j] for j in range(len(r)) if j != k])
    for _ in range(190):
        m = (lo + hi) / 2
        if f(m) >= 0: lo = m
        else: hi = m
    return lo

rows = []
def add(r, w, k, a):
    r, w, a = [D(x) for x in r], [D(x) for x in w], D(a)
    b, s = buy(r, w, k, a), sell(r, w, k, a)
    rows.append([len(r), k, int(a), int(b.to_integral_value(ROUND_FLOOR)), int(s.to_integral_value(ROUND_FLOOR)), *map(int, r), *map(int, w)])

add([10**20] * 3, [58 * 10**16, 295 * 10**15, 125 * 10**15], 0, 199 * 10**16)  # same trade as the reference program
for _ in range(79):
    n = random.choice([2, 2, 3, 3, 4, 6, 9, 16])
    cuts = [random.randint(1, 1000) for _ in range(n)]
    w = [max(10**15, c * 10**18 // sum(cuts)) for c in cuts]
    w[w.index(max(w))] += 10**18 - sum(w)
    base = 10 ** random.uniform(17, 25)
    r = [int(base * 10 ** random.uniform(-1, 1)) for _ in range(n)]
    add(r, w, random.randrange(n), max(10**10, int(min(r) * 10 ** random.uniform(-6, 0.7))))
flat = [x for row in rows for x in row]
json.dump({"rows": len(rows), "flat": [str(x) for x in flat]}, open(__file__.replace("vectors.py", "vectors.json"), "w"))
print(len(rows), "rows; reference trade:", rows[0][3] / 1e20)
