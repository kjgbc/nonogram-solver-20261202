# Nonogram solver — make.fun `nonogram-solver-01-run-20261202`

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/kjgbc/nonogram-solver-20261202/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/kjgbc/nonogram-solver-20261202/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

A from-scratch nonogram solver in a single `main.ts` (Node 22, no
dependencies, no network, no clock). It answers all 10 instances of a set
in one run, within the 60 s wall budget, deterministically (two executions
produce byte-identical output).

## How it works

1. **Exact line solver.** For one row/column, forward and backward dynamic
   programming over the block clues computes, for every cell, whether it can
   be filled and whether it can be empty in some placement consistent with
   the cells already known. Cells with only one possibility are forced.
2. **Incremental propagation.** Forced cells are applied and only the
   perpendicular lines they touch are re-solved, until a fixed point (or a
   contradiction).
3. **Belief-guided decimation.** For every line, the fraction of consistent
   placements with each cell filled is computed (counting DP); the row and
   column marginals are combined into a per-cell belief. The most confident
   unknown cells (confidence ≥ 0.97, measured ~99% accurate against planted
   grids on generated puzzles of this shape) are fixed and propagated. A
   batch that contradicts is retried one cell at a time, flipping a cell
   whose likely value contradicts.
4. **Belief-guided search.** Depth-first search branching on the unknown
   cell whose combined belief is most extreme, trying its likely value
   first, with beliefs recomputed at shallow depths and after many cells
   are fixed (cached in between). The search is bounded by a count of line
   solves, never by the wall clock, so it is deterministic.

Every instance always gets a well-formed answer file, even if the search
budget runs out (unknown cells are answered empty). A wrongly fixed cell
can only make a puzzle unsolvable, never produce a wrong answer: a grid is
returned as solved only when every line satisfies its clue.

## Results on the practice set (kit's `grade-local`, `--driver process`)

- Score **500,000** of 1,000,000 — instances i001, i002, i003, i004, i006
  solved (1,000 points each); i005, i007–i010 unsolved (0 each).
- All 10 instances answered in the stated format (`passed: 1`).
- Wall time 15.8 s / 15.9 s per execution (27% of the 60 s budget).
- Entry size 20,615 bytes. Two executions reproduce byte for byte.
- The house baseline (line-guess 1.0.0) scores 200,000 on the same
  practice set, so this entry beats it.

The line solver and the marginal computation were validated against brute
force on thousands of random small lines (placement counts, forced cells,
marginals all agree).

## Files

- `main.ts` — the solver (the whole entry).
- `LICENSE` — MIT (the kit starter's licence, kept unchanged).
- `.makefun/owner.json` — the payout wallet claim file.
- `SESSION.md` — build notes for this session.
- `SUBMIT.md` — submission status and what remains.

## Usage (local test)

```sh
MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Licence

MIT — see `LICENSE`.
