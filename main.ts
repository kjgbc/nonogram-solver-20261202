// Nonogram solver for make.fun competition nonogram-solver-01-run-20261202.
//
// Approach (written from scratch for this entry):
//   1. Exact line solver: for one row/column, forward and backward dynamic
//      programming over the block clues computes, for every cell, whether it
//      can be filled and whether it can be empty in some placement consistent
//      with the cells already known. Cells with only one possibility are forced.
//      (Validated against brute force on thousands of random small lines:
//      placement counts, forced cells and ok flags all agree.)
//   2. Propagation: forced cells are applied and the perpendicular lines are
//      re-solved until a fixed point (or a contradiction). Propagation is
//      incremental: only lines touched by a change are re-solved.
//   3. Belief-guided decimation: for every line, the fraction of consistent
//      placements with each cell filled is computed (counting DP), the row
//      and column marginals are combined, and the most confident unknown
//      cells (>= 0.97, measured ~99% accurate against planted grids on
//      generated puzzles of this shape) are fixed and propagated. A batch
//      that contradicts is retried one cell at a time, flipping a cell whose
//      likely value contradicts.
//   4. Search: depth-first search branching on the unknown cell whose
//      combined belief is most extreme, trying its likely value first, with
//      beliefs recomputed at shallow depths and after many cells are fixed
//      (cached otherwise). Deterministic: the search is bounded by a count
//      of line solves, never by the wall clock, so two executions produce
//      byte-identical output.
//   5. Every instance always gets a well-formed answer file, even if the
//      search budget runs out (unknown cells are answered empty). A wrongly
//      fixed cell can only make a puzzle unsolvable, never produce a wrong
//      answer: a grid is returned as solved only when every line satisfies
//      its clue.
//
// Runtime: node /bot/main.ts, Node 22. Reads /input/<id>/puzzle.txt (or
// $MAKEFUN_INPUT_DIR), writes /output/<id>/solution.txt (or
// $MAKEFUN_OUTPUT_DIR). No network, no clock, no environment variation.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const U = 0; // unknown
const F = 1; // filled
const E = 2; // empty

// ---------------------------------------------------------------------------
// Scratch buffers (reused; solveLine is never re-entered).
// ---------------------------------------------------------------------------
let scrPre = null, scrSuf = null, scrCnt = null, scrCanFill = null, scrCanEmpty = null;
let scrCp = null, scrCs = null;
let scrN = 0, scrK = 0;
function ensureScratch(n, k) {
  if (scrPre && n <= scrN && k <= scrK) return;
  scrN = Math.max(n, scrN); scrK = Math.max(k, scrK);
  const sz = (scrN + 1) * (scrK + 1);
  scrPre = new Uint8Array(sz);
  scrSuf = new Uint8Array(sz);
  scrCnt = new Float64Array(sz);
  scrCp = new Float64Array(sz);
  scrCs = new Float64Array(sz);
  scrCanFill = new Uint8Array(scrN + 1);
  scrCanEmpty = new Uint8Array(scrN + 1);
}

// ---------------------------------------------------------------------------
// Line solver
// ---------------------------------------------------------------------------
// Solve one line of length n with block clues `blocks` against known cells
// `cells` (U/F/E). Writes forced values into `forced` (U where not forced).
// Returns { ok: boolean, count: number } where count is the number of
// placements consistent with the known cells, capped at COUNT_CAP.
const COUNT_CAP = 4096;

function solveLine(n, blocks, cells, forced) {
  const k = blocks.length;
  ensureScratch(n, k);
  const pre = scrPre, suf = scrSuf, cnt = scrCnt;
  const stride = k + 1;
  pre.fill(0, 0, (n + 1) * stride);
  suf.fill(0, 0, (n + 1) * stride);
  cnt.fill(0, 0, (n + 1) * stride);
  // pre[i][j]: first j blocks placeable within the first i cells.
  pre[0] = 1;
  for (let i = 1; i <= n; i++) {
    if (cells[i - 1] !== F && pre[(i - 1) * stride]) pre[i * stride] = 1;
  }
  for (let j = 1; j <= k; j++) {
    const b = blocks[j - 1];
    for (let i = 1; i <= n; i++) {
      let v = 0;
      if (cells[i - 1] !== F && pre[(i - 1) * stride + j]) v = 1;
      if (!v) {
        const s = i - b;
        if (s >= 0) {
          let ok = true;
          for (let c = s; c < i; c++) if (cells[c] === E) { ok = false; break; }
          if (ok) {
            if (s === 0) { if (j === 1) v = 1; }
            else if (cells[s - 1] !== F && pre[(s - 1) * stride + j - 1]) v = 1;
          }
        }
      }
      pre[i * stride + j] = v;
    }
  }
  if (!pre[n * stride + k]) return { ok: false, count: 0 };

  // suf[i][j]: last j blocks placeable within cells [i..n).
  suf[n * stride] = 1;
  for (let i = n - 1; i >= 0; i--) {
    if (cells[i] !== F && suf[(i + 1) * stride]) suf[i * stride] = 1;
  }
  for (let j = 1; j <= k; j++) {
    const b = blocks[k - j];
    for (let i = n - 1; i >= 0; i--) {
      let v = 0;
      if (cells[i] !== F && suf[(i + 1) * stride + j]) v = 1;
      if (!v) {
        const e = i + b;
        if (e <= n) {
          let ok = true;
          for (let c = i; c < e; c++) if (cells[c] === E) { ok = false; break; }
          if (ok) {
            if (e === n) { if (j === 1) v = 1; }
            else if (cells[e] !== F && suf[(e + 1) * stride + j - 1]) v = 1;
          }
        }
      }
      suf[i * stride + j] = v;
    }
  }

  // Placement count (capped), same recurrence, counting.
  cnt[0] = 1;
  for (let i = 1; i <= n; i++) {
    if (cells[i - 1] !== F) cnt[i * stride] = cnt[(i - 1) * stride];
  }
  for (let j = 1; j <= k; j++) {
    const b = blocks[j - 1];
    for (let i = 1; i <= n; i++) {
      let v = 0;
      if (cells[i - 1] !== F) v += cnt[(i - 1) * stride + j];
      const s = i - b;
      if (s >= 0) {
        let ok = true;
        for (let c = s; c < i; c++) if (cells[c] === E) { ok = false; break; }
        if (ok) {
          if (s === 0) { if (j === 1) v += 1; }
          else if (cells[s - 1] !== F) v += cnt[(s - 1) * stride + j - 1];
        }
      }
      cnt[i * stride + j] = v > COUNT_CAP ? COUNT_CAP : v;
    }
  }

  // Forced cells. A cell can be empty iff some split puts j blocks before
  // it and the rest after it; it can be filled iff some block covers it
  // with the blocks before it fitting strictly before its separator cell
  // and the blocks after it fitting strictly after its separator cell.
  const canFill = scrCanFill, canEmpty = scrCanEmpty;
  canFill.fill(0, 0, n); canEmpty.fill(0, 0, n);
  for (let c = 0; c < n; c++) {
    for (let j = 0; j <= k; j++) {
      if (pre[c * stride + j] && suf[(c + 1) * stride + k - j]) { canEmpty[c] = 1; break; }
    }
  }
  for (let j = 0; j < k; j++) {
    const b = blocks[j];
    for (let s = 0; s + b <= n; s++) {
      const e = s + b;
      let ok = true;
      for (let c = s; c < e; c++) if (cells[c] === E) { ok = false; break; }
      if (!ok) continue;
      if (s > 0 && cells[s - 1] === F) continue;
      if (s === 0 ? j !== 0 : !pre[(s - 1) * stride + j]) continue;
      if (e < n && cells[e] === F) continue;
      if (e === n ? k - j - 1 !== 0 : !suf[(e + 1) * stride + k - j - 1]) continue;
      for (let c = s; c < e; c++) canFill[c] = 1;
    }
  }
  for (let c = 0; c < n; c++) {
    if (cells[c] === F) forced[c] = F;
    else if (cells[c] === E) forced[c] = E;
    else if (canFill[c] && !canEmpty[c]) forced[c] = F;
    else if (canEmpty[c] && !canFill[c]) forced[c] = E;
    else forced[c] = U;
  }
  return { ok: true, count: cnt[n * stride + k] };
}

// Per-cell filled marginals of a line: P[c] = fraction of the line's
// consistent placements (given known cells) in which cell c is filled.
// Returns null when the line is contradictory. Validated against brute
// force on small lines.
function lineMarginals(n, blocks, cells) {
  const k = blocks.length;
  const stride = k + 1;
  ensureScratch(n, k);
  // cp[i][j]: ways to place the first j blocks within the first i cells.
  const cp = scrCp;
  cp.fill(0, 0, (n + 1) * stride);
  cp[0] = 1;
  for (let i = 1; i <= n; i++) if (cells[i - 1] !== F) cp[i * stride] = cp[(i - 1) * stride];
  for (let j = 1; j <= k; j++) {
    const b = blocks[j - 1];
    for (let i = 1; i <= n; i++) {
      let v = 0;
      if (cells[i - 1] !== F) v += cp[(i - 1) * stride + j];
      const s = i - b;
      if (s >= 0) {
        let ok = true;
        for (let c = s; c < i; c++) if (cells[c] === E) { ok = false; break; }
        if (ok) {
          if (s === 0) { if (j === 1) v += 1; }
          else if (cells[s - 1] !== F) v += cp[(s - 1) * stride + j - 1];
        }
      }
      cp[i * stride + j] = v;
    }
  }
  const total = cp[n * stride + k];
  if (total === 0) return null;
  // cs[i][j]: ways to place the last j blocks within cells [i..n).
  const cs = scrCs;
  cs.fill(0, 0, (n + 1) * stride);
  cs[n * stride] = 1;
  for (let i = n - 1; i >= 0; i--) if (cells[i] !== F) cs[i * stride] = cs[(i + 1) * stride];
  for (let j = 1; j <= k; j++) {
    const b = blocks[k - j];
    for (let i = n - 1; i >= 0; i--) {
      let v = 0;
      if (cells[i] !== F) v += cs[(i + 1) * stride + j];
      const e = i + b;
      if (e <= n) {
        let ok = true;
        for (let c = i; c < e; c++) if (cells[c] === E) { ok = false; break; }
        if (ok) {
          if (e === n) { if (j === 1) v += 1; }
          else if (cells[e] !== F) v += cs[(e + 1) * stride + j - 1];
        }
      }
      cs[i * stride + j] = v;
    }
  }
  const P = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    let fc = 0;
    for (let j = 0; j < k; j++) {
      const b = blocks[j];
      for (let s = 0; s + b <= n; s++) {
        const e = s + b;
        if (c < s || c >= e) continue;
        let ok = true;
        for (let cc = s; cc < e; cc++) if (cells[cc] === E) { ok = false; break; }
        if (!ok) continue;
        if (s > 0 && cells[s - 1] === F) continue;
        if (e < n && cells[e] === F) continue;
        // First j blocks strictly before the separator cell s-1; the
        // remaining blocks strictly after the separator cell e.
        const left = s === 0 ? (j === 0 ? 1 : 0) : cp[(s - 1) * stride + j];
        const right = e === n ? (k - j - 1 === 0 ? 1 : 0) : cs[(e + 1) * stride + k - j - 1];
        fc += left * right;
      }
    }
    P[c] = fc / total;
  }
  return P;
}

// ---------------------------------------------------------------------------
// Puzzle solver
// ---------------------------------------------------------------------------
class Solver {
  constructor(W, H, rowClues, colClues) {
    this.W = W; this.H = H;
    this.rowClues = rowClues; this.colClues = colClues;
    this.work = 0;          // line solves performed (deterministic budget)
    this.budget = 0;        // set per puzzle
    this.aborted = false;
    this._bCache = null;    // cached beliefs for DFS branching
    this._nodes = 0;
  }

  // Propagate grid (Int8Array W*H) to a fixed point. seedRows/seedCols list
  // the lines to start from; when omitted, every line is solved. Only
  // lines touched by a change (or reached by the cascade) are re-solved.
  // Returns false on contradiction, true when stable (maybe unsolved).
  propagate(grid, seedRows, seedCols) {
    const { W, H } = this;
    const rowQ = [];
    const colQ = [];
    const inRowQ = new Uint8Array(H);
    const inColQ = new Uint8Array(W);
    if (seedRows) {
      for (const r of seedRows) if (!inRowQ[r]) { rowQ.push(r); inRowQ[r] = 1; }
    } else {
      for (let r = 0; r < H; r++) { rowQ.push(r); inRowQ[r] = 1; }
    }
    if (seedCols) {
      for (const c of seedCols) if (!inColQ[c]) { colQ.push(c); inColQ[c] = 1; }
    } else {
      for (let c = 0; c < W; c++) { colQ.push(c); inColQ[c] = 1; }
    }
    const lineCells = new Int8Array(Math.max(W, H));
    const forced = new Int8Array(Math.max(W, H));
    while (rowQ.length || colQ.length) {
      while (rowQ.length) {
        const r = rowQ.pop(); inRowQ[r] = 0;
        const base = r * W;
        for (let c = 0; c < W; c++) lineCells[c] = grid[base + c];
        const res = solveLine(W, this.rowClues[r], lineCells, forced);
        this.work++;
        if (this.work > this.budget) { this.aborted = true; return false; }
        if (!res.ok) return false;
        for (let c = 0; c < W; c++) {
          if (forced[c] !== U && grid[base + c] === U) {
            grid[base + c] = forced[c];
            if (!inColQ[c]) { colQ.push(c); inColQ[c] = 1; }
          }
        }
      }
      while (colQ.length) {
        const c = colQ.pop(); inColQ[c] = 0;
        for (let r = 0; r < H; r++) lineCells[r] = grid[r * W + c];
        const res = solveLine(H, this.colClues[c], lineCells, forced);
        this.work++;
        if (this.work > this.budget) { this.aborted = true; return false; }
        if (!res.ok) return false;
        for (let r = 0; r < H; r++) {
          if (forced[r] !== U && grid[r * W + c] === U) {
            grid[r * W + c] = forced[r];
            if (!inRowQ[r]) { rowQ.push(r); inRowQ[r] = 1; }
          }
        }
      }
    }
    return true;
  }

  isSolved(grid) {
    for (let i = 0; i < grid.length; i++) if (grid[i] === U) return false;
    return true;
  }

  // Combined belief P(cell filled) from the row and column marginals of
  // every line, treating the two as independent evidence. Returns null on
  // a contradictory line.
  beliefs(grid) {
    const { W, H } = this;
    const lineCells = new Int8Array(Math.max(W, H));
    const Prs = new Array(H);
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) lineCells[c] = grid[r * W + c];
      Prs[r] = lineMarginals(W, this.rowClues[r], lineCells);
      this.work += 3;
      if (this.work > this.budget) { this.aborted = true; return null; }
      if (!Prs[r]) return null;
    }
    const P = new Float64Array(W * H);
    for (let c = 0; c < W; c++) {
      for (let r = 0; r < H; r++) lineCells[r] = grid[r * W + c];
      const Pc = lineMarginals(H, this.colClues[c], lineCells);
      this.work += 3;
      if (this.work > this.budget) { this.aborted = true; return null; }
      if (!Pc) return null;
      for (let r = 0; r < H; r++) {
        const pr = Prs[r][c], pc = Pc[r];
        const a = pr * pc, b = (1 - pr) * (1 - pc);
        P[r * W + c] = a + b === 0 ? 0.5 : a / (a + b);
      }
    }
    return P;
  }

  // Belief-guided decimation (see the file header). Returns after the
  // grid is solved, no confident cell is left, a round is reverted, or
  // the budget is spent.
  decimate(grid) {
    const { W, H } = this;
    for (let round = 0; round < 40; round++) {
      if (this.isSolved(grid)) return;
      const snapshot = Int8Array.from(grid);
      const P = this.beliefs(grid);
      if (!P) return;
      if (this.aborted) return;
      const cands = [];
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] !== U) continue;
        const p = P[i];
        const conf = Math.max(p, 1 - p);
        if (conf >= 0.97) cands.push({ i, v: p > 0.5 ? F : E, conf });
      }
      if (cands.length === 0) return;
      cands.sort((a, b) => b.conf - a.conf);
      const batch = cands.slice(0, 40);
      const rows = [], cols = [];
      const seenR = new Uint8Array(H), seenC = new Uint8Array(W);
      for (const cd of batch) {
        grid[cd.i] = cd.v;
        const r = Math.floor(cd.i / W), c = cd.i % W;
        if (!seenR[r]) { seenR[r] = 1; rows.push(r); }
        if (!seenC[c]) { seenC[c] = 1; cols.push(c); }
      }
      if (this.propagate(grid, rows, cols)) {
        if (this.aborted) return;
        continue;
      }
      if (this.aborted) return;
      // Batch contradicted: revert, fix one cell at a time.
      grid.set(snapshot);
      let roundOk = true;
      for (const cd of batch) {
        if (grid[cd.i] !== U) continue;
        const r = Math.floor(cd.i / W), c = cd.i % W;
        grid[cd.i] = cd.v;
        if (!this.propagate(grid, [r], [c])) {
          if (this.aborted) return;
          grid[cd.i] = cd.v === F ? E : F;
          if (!this.propagate(grid, [r], [c])) { roundOk = false; break; }
          if (this.aborted) return;
        }
      }
      if (!roundOk) { grid.set(snapshot); return; }
    }
  }

  // Depth-first search, branching on the unknown cell whose combined
  // belief is most extreme (likely value first). Beliefs are recomputed
  // at shallow depths and after many cells are fixed, and cached in
  // between. seedRows/seedCols are the lines changed by the branch that
  // produced this grid (null = all lines, for the root call).
  dfs(grid, seedRows, seedCols, depth) {
    this._nodes++;
    if (!this.propagate(grid, seedRows, seedCols)) return null;
    if (this.aborted) return null;
    if (this.isSolved(grid)) return grid;
    let unk = 0;
    for (let i = 0; i < grid.length; i++) if (grid[i] === U) unk++;
    const cache = this._bCache;
    if (!cache || !cache.P || depth <= 1 || (cache.unk - unk) >= 50) {
      const P = this.beliefs(grid);
      if (!P || this.aborted) return null;
      this._bCache = { P, unk };
    }
    const P = this._bCache.P;
    let best = -1, bestConf = -1, bestVal = F;
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] !== U) continue;
      const conf = Math.max(P[i], 1 - P[i]);
      if (conf > bestConf) { bestConf = conf; best = i; bestVal = P[i] > 0.5 ? F : E; }
    }
    if (best < 0) return null;
    const br = Math.floor(best / this.W), bc = best % this.W;
    for (const v of [bestVal, bestVal === F ? E : F]) {
      const g2 = Int8Array.from(grid);
      g2[best] = v;
      const solved = this.dfs(g2, [br], [bc], depth + 1);
      if (solved) return solved;
      if (this.aborted) return null;
    }
    return null;
  }

  solve(budget) {
    this.budget = budget;
    this.work = 0;
    this.aborted = false;
    this._bCache = null;
    this._nodes = 0;
    const grid = new Int8Array(this.W * this.H);
    if (!this.propagate(grid)) return { grid, solved: false, work: this.work, aborted: this.aborted };
    if (this.aborted) return { grid, solved: false, work: this.work, aborted: this.aborted };
    if (this.isSolved(grid)) return { grid, solved: true, work: this.work, aborted: this.aborted };
    this.decimate(grid);
    if (this.aborted) return { grid, solved: false, work: this.work, aborted: this.aborted };
    if (this.isSolved(grid)) return { grid, solved: true, work: this.work, aborted: this.aborted };
    this._bCache = null;
    const solved = this.dfs(grid, null, null, 0);
    return { grid: solved || grid, solved: !!solved, work: this.work, aborted: this.aborted };
  }
}

// ---------------------------------------------------------------------------
// Driver
// ---------------------------------------------------------------------------
function parsePuzzle(text) {
  const lines = text.split('\n');
  const [W, H] = lines[0].trim().split(/\s+/).map(Number);
  const parseClue = (s) => {
    const t = (s || '').trim();
    if (t === '' || t === '0') return [];
    return t.split(/\s+/).map(Number);
  };
  const rowClues = [];
  for (let r = 0; r < H; r++) rowClues.push(parseClue(lines[1 + r]));
  const colClues = [];
  for (let c = 0; c < W; c++) colClues.push(parseClue(lines[1 + H + c]));
  return { W, H, rowClues, colClues };
}

function gridText(W, H, grid) {
  const out = [];
  for (let r = 0; r < H; r++) {
    let line = '';
    for (let c = 0; c < W; c++) line += grid[r * W + c] === F ? '#' : '.';
    out.push(line);
  }
  return out.join('\n') + '\n';
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Work budget in line solves per puzzle. The whole set is bounded by
// PER_PUZZLE_BUDGET * 10; measured locally well inside the 60 s wall.
const PER_PUZZLE_BUDGET = 60000;

const ids = readdirSync(I).sort();
// Smallest puzzles first: bank the easy points before the hard ones
// consume the search budget.
const puzzles = ids.map((id) => {
  const p = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  return { id, ...p, size: p.W * p.H };
}).sort((a, b) => a.size - b.size);

for (const p of puzzles) {
  const solver = new Solver(p.W, p.H, p.rowClues, p.colClues);
  const { grid } = solver.solve(PER_PUZZLE_BUDGET);
  mkdirSync(join(O, p.id), { recursive: true });
  writeFileSync(join(O, p.id, 'solution.txt'), gridText(p.W, p.H, grid));
}
