/**
 * Backtests the hockey growth model on real players: at each cutoff age it
 * gives the model only the history up to that day, then compares the
 * predicted OR and position rating at every later whole age (and the last
 * stored day) with what the player actually reached.
 *
 * It calls the same functions as the extension, not a re-implementation:
 * - Report: measureGrowthPace + projectOverallRating / projectPositionRating
 *   (the Player Report's Pace, OR @25 and Skill @25 columns);
 * - Chart: measureOrPace + projectOr (the profile chart's OR projection).
 *
 * Build and run it like the checks in test/README.md (an SSR bundle via a
 * throwaway vite config, input this file):
 *
 *   node backtest.mjs path/to/ppm-assistant-backup.json "Player Name" ["Other Name" ...]
 *     [--step 0.5] [--json results.json]
 *
 *   --step  cutoff spacing in years of age (default 0.5; cutoffs fall on
 *           multiples of it, from 14 days after the first stored day)
 *   --json  also write every row, with the pace details, to this file
 *
 * Players are looked up by exact name in the backup's hockey caches. Ages
 * count one calendar day per season day from the cache's age and season day
 * at export time, as historyEntryAge() does.
 */

import fs from "fs";
import * as hockey from "@/sports/hockey/growthPace";
import { positionSettings } from "@/sports/hockey/settings";
import { calculatePositions } from "@/classes/playerCalculations";
import { measureSkilledWindow, seasonClock } from "@/base/gainCleaning";
import { BackupFile } from "@/types/Backup";
import { SkillHistoryEntry } from "@/types/SkillHistory";
import { HockeySkills } from "@/sports/hockey/classes/HockeyPlayer";

type Entry = SkillHistoryEntry<HockeySkills> & { skills: HockeySkills };

const args = process.argv.slice(2);
const flag = (name: string) => {
  const at = args.indexOf(name);
  if (at < 0) return undefined;
  const value = args[at + 1];
  args.splice(at, 2);
  return value;
};
const step = Number(flag("--step") ?? 0.5);
const jsonPath = flag("--json");
const [backupPath, ...names] = args;
if (!backupPath || names.length === 0 || !(step > 0)) {
  console.error('Usage: node backtest.mjs <backup.json> "<player name>" [...] [--step 0.5] [--json out.json]');
  process.exit(1);
}

const backup = JSON.parse(fs.readFileSync(backupPath, "utf8")) as BackupFile;
const config = hockey.hockeyGrowthConfig;
const DAYS_PER_SEASON = config.daysPerSeason;
const DAY_MS = 86_400_000;
const exportedAt = Date.parse(backup.exportedAt);
const realNow = Date.now;

const dayStart = (iso: string) => Date.parse(`${iso}T00:00:00`);
const isoDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
/** Runs `fn` as if it were `now`: the model reads ages and seasons from Date.now(). */
const at = <T>(now: number, fn: () => T): T => {
  Date.now = () => now;
  try {
    return fn();
  } finally {
    Date.now = realNow;
  }
};
const orOf = (entry: Entry) =>
  entry.overallRating ?? entry.kr ?? hockey.overallFromSkills(entry.skills);
const positionRating = (skills: HockeySkills, name: string) =>
  calculatePositions(skills, [...positionSettings], 0, config.bonusCapRatio).find((p) => p.name === name)
    ?.ratingWithBonus ?? null;
const pct = (predicted: number | null, actual: number | null) =>
  predicted === null || !actual ? null : ((predicted - actual) / actual) * 100;
const fmtPct = (value: number | null) =>
  value === null ? "-" : `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
const fmt = (value: number | null) => (value === null ? "-" : String(Math.round(value)));

const findPlayer = (name: string) => {
  for (const [key, cache] of Object.entries(backup.playerCaches)) {
    if (!key.startsWith("ppm-assistant:hockey:")) continue;
    for (const [id, player] of Object.entries(cache.players)) {
      if (player.baseInfo?.name === name) return { id, player, cache };
    }
  }
  return null;
};

const allRows: unknown[] = [];
for (const name of names) {
  const found = findPlayer(name);
  if (!found) {
    console.log(`\n${name}: not in the backup's hockey caches`);
    continue;
  }
  const ageNow = found.player.baseInfo.age + (found.cache.currentSeasonDay || 1) / DAYS_PER_SEASON;
  const history = (backup.skillHistory as Entry[])
    .filter((entry) => entry.playerId === found.id && entry.skills)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (history.length < 2) {
    console.log(`\n${name}: fewer than 2 days with skills`);
    continue;
  }
  const ageAt = (ms: number) => ageNow - (exportedAt - ms) / DAY_MS / DAYS_PER_SEASON;
  const msAtAge = (age: number) => exportedAt - (ageNow - age) * DAYS_PER_SEASON * DAY_MS;
  const lastAge = ageAt(dayStart(history[history.length - 1].date));
  const nearest = (iso: string) =>
    history.reduce((best, entry) =>
      Math.abs(daysBetween(iso, entry.date)) < Math.abs(daysBetween(iso, best.date)) ? entry : best
    );

  /** Camp days the detector finds between two dates, without the pace minimums. */
  const campDaysBetween = (fromIso: string, toIso: string) => {
    const measured = measureSkilledWindow(
      history.filter((entry) => entry.date <= toIso),
      config.skillNames,
      {
        windowDays: daysBetween(fromIso, toIso),
        provisionalMinDays: 0,
        camps: config.camps,
        cleaning: config.cleaning,
        season: seasonClock(ageNow, DAYS_PER_SEASON, exportedAt),
      }
    );
    return measured ? measured.cleaned.skippedCampDays : null;
  };

  const sources = history.reduce<Record<string, number>>((counts, entry) => {
    const source = entry.source ?? "unknown";
    counts[source] = (counts[source] ?? 0) + 1;
    return counts;
  }, {});
  console.log(
    `\n${name}: ${history.length} days with skills, ${history[0].date} to ${history[history.length - 1].date}, ` +
      `age ${ageAt(dayStart(history[0].date)).toFixed(2)}-${lastAge.toFixed(2)} ` +
      `(${Object.entries(sources).map(([source, count]) => `${source} ${count}`).join(", ")})`
  );
  console.log(
    "cutoff  target   days  actual OR | Report OR       | Chart OR        | Rating (pos)          | Pace  OR pace  camps skipped  allowance | camps after cutoff"
  );

  const firstCutoff = Math.ceil((ageAt(dayStart(history[0].date)) + 14 / DAYS_PER_SEASON) / step) * step;
  for (let cutoff = firstCutoff; cutoff < lastAge - 7 / DAYS_PER_SEASON; cutoff = +(cutoff + step).toFixed(6)) {
    const entries = history.filter((entry) => entry.date <= isoDay(msAtAge(cutoff)));
    if (entries.length < 2) continue;
    const current = entries[entries.length - 1];
    // "Now" is the cutoff day at the export's time of day.
    const now = dayStart(current.date) + (exportedAt - dayStart(isoDay(exportedAt)));
    const exactAge = ageAt(now);
    const best = hockey.bestPositionRating(current.skills);
    const pace = at(now, () => hockey.measureGrowthPace(entries, exactAge, best.name));
    const orPace = at(now, () => hockey.measureOrPace(entries, exactAge));
    const position = pace?.position ?? best.name;

    const targets = [];
    for (let age = Math.floor(exactAge) + 1; age <= lastAge + 2 / DAYS_PER_SEASON; age++) targets.push(age);
    targets.push(lastAge);
    for (const targetAge of targets) {
      if ((targetAge - exactAge) * DAYS_PER_SEASON < 7) continue;
      const actual = nearest(isoDay(msAtAge(targetAge)));
      if (Math.abs(daysBetween(isoDay(msAtAge(targetAge)), actual.date)) > 7) continue;
      const reportOr = at(now, () => hockey.projectOverallRating(current.skills, exactAge, pace, targetAge));
      const chartOr = at(now, () => hockey.projectOr(orOf(current), exactAge, orPace, targetAge));
      const rating = at(now, () => hockey.projectPositionRating(current.skills, exactAge, pace, targetAge));
      const actualOr = orOf(actual);
      const actualRating = positionRating(actual.skills, position);
      const campsAfter = campDaysBetween(current.date, actual.date);
      const row = {
        player: name,
        cutoff,
        cutoffDate: current.date,
        targetAge,
        actualDate: actual.date,
        horizonDays: daysBetween(current.date, actual.date),
        actualOr,
        reportOr,
        reportOrError: pct(reportOr, actualOr),
        chartOr,
        chartOrError: pct(chartOr, actualOr),
        position,
        rating,
        actualRating,
        ratingError: pct(rating, actualRating),
        actualBest: hockey.bestPositionRating(actual.skills),
        pace,
        orPace,
        campDaysAfterCutoff: campsAfter,
      };
      allRows.push(row);
      console.log(
        [
          cutoff.toFixed(2).padStart(6),
          targetAge.toFixed(2).padStart(7),
          String(row.horizonDays).padStart(6),
          String(actualOr).padStart(10),
          "|",
          fmt(reportOr).padStart(5),
          fmtPct(row.reportOrError).padStart(8),
          " |",
          fmt(chartOr).padStart(5),
          fmtPct(row.chartOrError).padStart(8),
          " |",
          `${fmt(rating)} vs ${fmt(actualRating)} ${fmtPct(row.ratingError)} ${position}`.padEnd(21),
          "|",
          (pace?.pace != null ? `${Math.round(pace.pace * 100)}%` : "-").padStart(4),
          (orPace?.pace != null ? `${Math.round(orPace.pace * 100)}%` : "-").padStart(8),
          String(pace?.skippedCampDays ?? "-").padStart(14),
          `${pace?.campDaysPerSeason ?? "-"}${pace?.campDaysAssumed ? " (assumed)" : ""}`.padStart(10),
          "|",
          String(campsAfter ?? "-"),
        ].join(" ")
      );
    }
  }
}

if (jsonPath) fs.writeFileSync(jsonPath, JSON.stringify(allRows, null, 1));
