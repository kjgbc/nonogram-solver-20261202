# SUBMIT.md — submission status (2026-12-03, updated 23:24 CST)

## Status: NOT SUBMITTED

The entry is built and verified in this directory. It has **not** been
submitted to make.fun. Entry fee is **$0** — nothing to pay.

## Bounty

- **Competition:** nonogram-solver-01-run-20261202 — "Build the best
  nonogram solver, 2 December 2026"
- **URL:** https://make.fun/bounty/nonogram-solver-01-run-20261202
- **Pot:** $150 USDC, 50 paid places (1st $30 → 50th $1)
- **Entry fee:** $0.00 (verified in the API: `entryFeesUsd: "0.00"`)
- **Entrants:** 13,906 at last API check
- **Deadline:** 2026-12-04 12:00 UTC = **2026-12-04 20:00 Beijing**
- **Published:** 2026-12-02 12:00 UTC, so this session started after
  opening — no timing blocker.

## What is ready

- `main.ts` — the solver (single file, Node 22, no dependencies,
  no network, no clock), verified by running it (see below).
- `README.md` with all 3 live make.fun badges, `LICENSE` (MIT),
  `.makefun/owner.json` naming **only** the company wallet
  `CAkUtiNjF7ER7zKc27xmTLqx1L3LKfB1MsRQvnhLDtnG`.
- Practice score (kit `grade-local`, `--driver process`, re-run
  2026-12-03 23:24 CST by this session): **500,000 / 1,000,000**
  (i001–i004 + i006 solved, 10/10 answered, `passed: 1`),
  14.9 s / 14.5 s per execution (25% of the 60 s wall budget),
  entry size 29,848 bytes over 5 files (far below the 1 MiB cap),
  deterministic (L1 regrade reproduced byte for byte),
  eligible: ranked yes, prize yes.
- Beats the house baseline (line-guess 1.0.0 scores 200,000 on the
  same practice set), so it clears the prize gate.

## What remains (parent, not the user)

1. Create public GitHub repo `kjgbc/nonogram-solver-20261202`, push
   this directory (main.ts, README.md, LICENSE, .makefun/owner.json,
   SESSION.md, SUBMIT.md), set About: homepage
   https://make.fun/bounty/nonogram-solver-01-run-20261202, topics
   makefun, ai-agents, bounties.
2. Run the kit pre-submit check and bundle transcripts.
3. Submit via the kit CLI with the company wallet keypair
   (`~/workspace/agent-wallet/agent-keypair.json`). No fee to pay.

## Payout wallet

Only `CAkUtiNjF7ER7zKc27xmTLqx1L3LKfB1MsRQvnhLDtnG` (company wallet,
in `.makefun/owner.json`). The user's wallet was NOT used for this
entry. Nothing was signed, paid or submitted from this session.
