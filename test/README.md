# Checks

Assertion scripts for the pure logic behind backup and restore. **There is no test runner
in this project yet** — these are kept because the *cases* were the expensive part to work
out, not the harness. Wiring them to Vitest is item 4 in
[../docs/skill-history.md](../docs/skill-history.md#outstanding-work).

They live outside `src/` deliberately: `tsconfig.json` has `include: ["src"]` and `pnpm lint`
only targets `src` plus the vite configs, so nothing here affects `pnpm type-check`,
`pnpm lint` or `pnpm build`.

| File | Covers | Last run |
|---|---|---|
| `backup-parse.check.ts` | `parseBackup()` — envelope rejection and row filtering, v1 files and v2 per-sport history, 14 assertions | 2026-10-01, all pass |
| `player-cache-import.check.ts` | `importCaches()` / `exportAllCaches()` — merge, replace, key handling, the roster read the team filter uses, basketball caches in export/import, 11 assertions | 2026-10-01, all pass |
| `growth-pace.check.ts` | `sports/hockey/growthPace.ts` (the shared `base/growthModel.ts` with hockey's config, its mechanics run against a fixture: the pre-4.1.0 hand-written table, factors and XP shares every hand-worked number came from) — skill-point pace (incl. catch-up and non-bottleneck cases, bonus growth and the bonus cap), the balanced solver, projection (incl. the on-curve and age-adjusted invariants), no-training and camp days, provisional pace, the camp allowance, age factors, overall rating, the @25 lookups, XP and potential; and that hockey itself runs on the top-5% line's smoothed rate with the re-measured factors, 53 assertions | 2026-11-23, all pass |
| `squad-rank.check.ts` | `squadRank.ts` — rank at position, neighbours and gaps, the 4-neighbour standings slice (shifting at the top and bottom), ties, the subject's cached copy ignored, ordinals, 13 assertions | 2026-09-25, all pass |
| `basketball-capture.check.ts` | `sports/basketball/capture.ts` — player-id normalising (links, data=, path, rejects), the daily entry incl. height and XP, unread fields left out, rebuilding a cached player, an unscouted profile page (fixture: skills "-") parsed without throwing, skills unknown, OR-only history row without guessed XP, relative skill "??? / ???", a scouted profile still parsed in full, 11 checks | 2026-11-23, all pass |
| `soccer-growth.check.ts` | `sports/soccer/growthPace.ts` — the reference (the top-5% line's smoothed rate to 23, the squad's decline scaled to it from 24), the junior correction in the rate (1.78 / 1.23 at 15 / 16, age factors 1; a 15-year-old median reads the 17+ median's Pace; every corrected age on the line, a missing one left out not NaN; League / Elite get the uncorrected shape), one-skill-a-day pace at the SM ratios, per-skill camp detection, the camp allowance, projection monotone and capped, a 15-year-old's pace not carried to 25, an elite-team junior's XP not extrapolated, potential at 32, 12 checks | 2026-11-23, all pass |
| `soccer-capture.check.ts` | `sports/soccer/capture.ts` + `base/captureUtils.ts` — ids (profile link, plain, flag rejected, parser fallback), the daily entry, an unscouted OR-only day without estimated XP, rebuilding a cached player; `sports/soccer/historyChart.ts` day rating, OR fallback, 112-day ages and thinning, 7 checks | 2026-10-01, all pass |
| `history-precision.check.ts` | `storage/historyMerge.ts` (decimals survive a same-day whole-number capture, decimals replace whole numbers, differing values win, OR-only merge) and `base/gainCleaning.ts` (whole-number captures told by source, whole-number daily history measured without skipping, a real flat day still skipped, a mixed window), 8 checks | 2026-10-01, all pass |
| `scout-reference.check.ts` | Scouted rosters behind the Player Reports' League and Elite lines, every sport: `base/scout/rosterParser.ts` (basketball's, hockey's and soccer's roster layouts by column position, the profile link among a name cell's links, thousands separators, rejected rows, season text, the league identity), `base/scout/scoutCapture.ts` (a row as today's snapshot), `storage/scoutMerge.ts` (same-day merge; the league list - default page, full table adding to it, another league ignored, a new season replacing it, a past season's table ignored), `base/scout/scoutReference.ts` (best OR per age at the exact age, a player at two ages, the league filter with a player who moved, captions for empty and stale data; a group's best OR at an exact age, rates from players seen twice 42-105 days apart on one team, the ready rule counting other teams only, the top-3 mean made non-increasing with gaps filled by a sport's shape, a player's own calendar OR rate; hockey's 112-day ages and shape; the squad's best OR at each age, opponents seen only on their profile left out of it; a point per quarter of a season, so a new season's youngest are on the line), 25 checks | 2026-10-09, all pass |
| `history-queries.check.ts` | `storage/historyQueries.ts` - what the Player Reports work out from their one full history read: grouping in date order, summaries with gaps, stats bytes, the latest window anchored on each player's own last day, days near a target date, an empty store, 5 checks (replayed against the worker's key-based logic on the 2026-10-01 backup: 0 mismatches in all three sports) | 2026-10-04, all pass |
| `history-repair.check.ts` | `base/captureUtils.ts` stripThousands + `storage/historyRepair.ts` — English thousands commas vs decimals, restoring a cut OR from the floored skills, leaving correct/unrepairable entries alone, 3 checks (dry run on the 2026-10-01 backup: 8,436 soccer days repaired, 0 mismatches left) | 2026-10-01, all pass |
| `relative-skill.check.ts` | `base/relativeSkillFit.ts` (one point per player-season, the unimodal fit, the global p95 line finite with sparse ages, no league line when sparse, a league at 80% of the population reading 80%, only the list's season counting, seasons derived from dates, the table), `storage/leagueReferenceFit.ts` (no list or an empty one and a stale-season list never read the snapshots, the cache per list and store version, sparse counts), the pure player model (league table as a parameter, no chrome touched, unscouted), `base/relativeSkill.ts` (the three display states and their tooltips, ??? sorted last) and `base/historyDownsample.ts` (the shared OR rule, a partial capture, points filtered before thinning), plus the smoothed growth rate (one peak, steps evened out), 20 checks | 2026-11-23, all pass |
| `or-growth.check.ts` | `base/orGrowth.ts` and its bindings - the OR line generated beside the rating line, its smoothed gains (one peak), OR growth on skills (every skill, the 56-day window, a camp skipped and the allowance) and on OR-only visits (end to end, provisional and too-short windows, no camp allowance), skills first while the skilled window is fresh (a newer OR-only day doesn't switch it; more than 30 days newer does, unless the OR numbers can't be measured), hockey OR pace and a 100% player projecting along the rate, the OR age factors divided out and reapplied, the chart points (start at now, stop at 35, none without a pace or OR), soccer's squad decline from 24 and junior rate correction, basketball's OR model (the skill pace's window and camp record, against its top-5% OR line, with a newer OR-only day too; an OR-only projection), and the OR chart datasets (Top 5% (OR), the dashed projection's pace label), 16 checks | 2026-11-23, all pass |
| `camp-detection.check.ts` | `base/gainCleaning.ts` camp detection and the 2026-11 report (synthetic history only): the reported 16.4-year-old hockey player (decimal days, then whole-number days with the October camp) reads ~75% OR and skill Pace and projects ~590-620 OR at 17 and ~1,000-1,150 at 20; a 7-day camp on whole-number days found; noise on whole-number days (+-20% gains, gaps, 40 seeds; a slow trainer) and a no-training stretch never read as camps; the game's limits on decimal days: a 7-day camp, an 8-day run (7 + 1 alone, 7 after a camp), a third camp dropped unless a season start divides them, 14 back-to-back days kept and 16 capped at 14, basketball 2 x 5 (a 6-day run after a camp keeps 5, 12 days keep 10), 12 checks | 2026-11-24, all pass |
| `growth-chart.check.ts` | `components/growthChart.ts` - the profile charts' tooltip, on a real Chart.js chart with a stub canvas: at a whole age only the lines with a point there (no history at 17 or 20, no projection point from another age), a history point alone, today's OR with the projection's start, 5 checks | 2026-11-24, all pass |
| `public-account.check.ts` | `storage/publicAccount.ts` — the public-account link (slug, name, per-sport known id), picking the user's cache when the public one sorts first, an unlisted public team found by team name, the newest of two real teams, the cleanup's key list, 5 checks | 2026-10-01, all pass |
| `basketball-growth.check.ts` | `sports/basketball/growthModel.ts` and the shared `base/gainCleaning.ts` - the per-skill camp baseline, flat days, the reference (the top-5% line's smoothed rating gain x3 a 70-day season, never negative; a 28-year-old at the squad's 28+ median under 150%), the age factors (1.00 / 1.00 / 0.84 / 0.84) divided out and reapplied, pace on rated points only and provisional pace, skill shares, the 10-day camp cap, height growth, reference points, the balanced solver, projection bookkeeping (shooting at its own rate), the height stop, typical-only future XP, potential, the 70-day season, chart data (history points, squad best OR via the shared squadBestOrByAge on 70-day seasons, projection line), 22 checks | 2026-11-23, all pass |

## Running them

```bash
pnpm check                 # every check file
pnpm check growth-pace     # only files whose name contains "growth-pace"
```

`scripts/run-checks.mjs` bundles each file as an SSR build (they import via the `@/` alias
and pull in real modules) into `test/.tmp`, runs it with node, prints one line per file and
cleans up. It exits non-zero when a check fails or a file won't build. There is no Vitest
yet; this is the stopgap.

Each file prints `PASS`/`FAIL` per case and a final `ALL PASS` or failure count.

`player-cache-import.check.ts` stubs `chrome.storage.local` before importing the module under
test — that's why it uses a dynamic import rather than a static one at the top.

## What these do not cover

Everything that needs a browser: the restore path end to end, Clear All Data, squad-overview
capture, and the dialogs. See the verification-status table in
[../docs/skill-history.md](../docs/skill-history.md#verification-status) for what has actually
been run.
