"""Check the two claims the study's C2 rests on, numerically.

  next(s,t) = (s + rotr(t ^ C, 7) + 1, rotr(s, 3) - 1)
  prev(a,b) = (rotl(b + 1, 3), rotl(a - rotl(b + 1, 3) - 1, 7) ^ C)

If prev(next(s,t)) == (s,t) for arbitrary inputs, the step is a bijection with the
inverse P4 states, and a draw count is recoverable from two states.
"""
import random, time
M = (1 << 64) - 1
def rotr(x, n): return ((x >> n) | (x << (64 - n))) & M
def rotl(x, n): return ((x << n) | (x >> (64 - n))) & M
C = 0x1234567F

def nxt(s, t):
    return ((s + rotr(t ^ C, 7) + 1) & M, (rotr(s, 3) - 1) & M)

def prv(a, b):
    s = rotl((b + 1) & M, 3)
    t = rotl((a - s - 1) & M, 7) ^ C
    return s & M, t & M

rng = random.Random(42)
bad = 0
N = 1_000_000
for _ in range(N):
    s, t = rng.getrandbits(64), rng.getrandbits(64)
    if prv(*nxt(s, t)) != (s, t):
        bad += 1
print(f"inverse exact on {N - bad}/{N} random state pairs")

# walk forward from a seed, then recover the start with the inverse
s = t = 0x2A
steps = 100_000
for _ in range(steps):
    s, t = nxt(s, t)
end = (s, t)
for _ in range(steps):
    s, t = prv(s, t)
print(f"{steps} steps forward and back returns the seed: {(s, t) == (0x2A, 0x2A)}")

# cost of stepping, and therefore of predicting state[n] from state[0]
t0 = time.perf_counter()
s = t = 1
for _ in range(5_000_000):
    s, t = nxt(s, t)
dt = time.perf_counter() - t0
print(f"{5_000_000 / dt / 1e6:.2f}M steps/s in pure python ({dt:.2f}s for 5M)")
print("so state[n] from state[0] costs O(n) steps; there is no jump-ahead,")
print("because the +1 carries are not linear over GF(2).")
