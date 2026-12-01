/**
 * Backtests the hockey growth model on real players: at each cutoff age it
 * gives the model only the history up to that day, then compares the
 * predicted OR and position rating at every later whole age (and the last
 * stored day) with what the player actually reached.
 *
 * It calls the same functions as the extension, on the same history, not a
 * re-implementation:
 * - Report: measureGrowthPace + projectOverallRating / projectPositionRating
 *   (the Player Report's Pace, OR @25 and Skill @25 columns);
 * - Chart: measureOrPace + projectOr (the profile chart's OR projection),
 *   given every stored day, OR-only profile visits included, as the chart
 *   is: they count, and become the basis when they are more than 30 days
 *   newer than the last day with skills (OR_BASIS_AFTER_DAYS).
 *
 * Build and run it like the checks in test/README.md (an SSR bundle via a
 * throwaway vite config, input this file):
 *
 *   node backtest.mjs path/to/ppm-assistant-backup.json "Player Name" [<player id> ...]
 *     [--step 0.5] [--json results.json]
 *
 *   --step  cutoff spacing in years of age (default 0.5; cutoffs fall on
 *           multiples of it, from 14 days after the first stored day)
 *   --json  also write every row, with the pace details, to this file
 *
 * A player is an exact name or a player id (all digits), looked up in the
 * backup's hockey caches. A cache of his own team is preferred to a scouted
 * copy; a name shared by different players lists them and asks for the id.
 *
 * Ages count one calendar day per season day, as historyEntryAge() does,
 * from the age and season day stored with the player when his cache entry
 * was last updated (metadata.updatedAt), not from the export time.
 */

import fs from "fs";
import * as hockey from "@/sports/hockey/growthPace";
import { positionSettings } from "@/sports/hockey/settings";
import { calculatePositions } from "@/classes/playerCalculations";
import { measureSkilledWindow, seasonClock } from "@/base/gainCleaning";
import { BackupFile } from "@/types/Backup";
import { SkillHistoryEntry } from "@/types/SkillHistory";
import { HockeySkills } from "@/sports/hockey/classes/HockeyPlayer";

type Entry = SkillHistoryEntry<HockeySkills>;
type Skilled = Entry & { skills: HockeySkills };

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
const [backupPath, ...queries] = args;
if (!backupPath || queries.length === 0 || !(step > 0)) {
  console.error('Usage: node backtest.mjs <backup.json> "<player name>" | <player id> [...] [--step 0.5] [--json out.json]');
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
/** A day's OR: the stored one, else the floored skills' sum (OR = Σ floor(skill)). */
const orOf = (entry: Entry): number | null =>
  entry.overallRating ?? entry.kr ?? (entry.skills ? hockey.overallFromSkills(entry.skills) : null);
const positionRating = (skills: HockeySkills, name: string) =>
  calculatePositions(skills, [...positionSettings], 0, config.bonusCapRatio).find((p) => p.name === name)
    ?.ratingWithBonus ?? null;
const pct = (predicted: number | null, actual: number | null) =>
  predicted === null || !actual ? null : ((predicted - actual) / actual) * 100;
const fmtPct = (value: number | null) =>
  value === null ? "-" : `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
const fmt = (value: number | null) => (value === null ? "-" : String(Math.round(value)));

const hockeyCaches = Object.entries(backup.playerCaches).filter(([key]) => key.startsWith("ppm-assistant:hockey:"));

/** The player a name or id means: one id, his own team's cache first, then the newest copy. */
const findPlayer = (query: string) => {
  const byId = /^\d+$/.test(query);
  const matches = hockeyCaches.flatMap(([key, cache]) =>
    Object.entries(cache.players)
      .filter(([id, player]) => (byId ? id === query : player.baseInfo?.name === query))
      .map(([id, player]) => ({ key, id, player, cache, own: player.baseInfo?.teamId === cache.teamId }))
  );
  const ids = [...new Set(matches.map((match) => match.id))];
  if (ids.length === 0) {
    console.log(`\n${query}: not in the backup's hockey caches`);
    return null;
  }
  if (ids.length > 1) {
    console.log(`\n${query}: ${ids.length} different players have this name - pass the id instead:`);
    matches.forEach((match) =>
      console.log(`  ${match.id}  age ${match.player.baseInfo.age}, team ${match.player.baseInfo.teamId} (${match.key})`)
    );
    return null;
  }
  const copies = matches.sort(
    (a, b) =>
      Number(b.own) - Number(a.own) ||
      Date.parse(b.player.metadata?.updatedAt ?? "") - Date.parse(a.player.metadata?.updatedAt ?? "")
  );
  if (copies.length > 1) {
    console.log(`\n${query}: in ${copies.length} caches, using ${copies[0].key}${copies[0].own ? " (his own team)" : ""}`);
  }
  return copies[0];
};

const allRows: unknown[] = [];
for (const query of queries) {
  const found = findPlayer(query);
  if (!found) continue;
  const name = found.player.baseInfo.name;
  // The age and season day stored with the player, at the moment they were stored.
  const anchorMs = Date.parse(found.player.metadata?.updatedAt ?? found.cache.lastModified ?? backup.exportedAt);
  const seasonDay = found.player.metadata?.seasonDay || found.cache.currentSeasonDay || 1;
  const ageAtAnchor = found.player.baseInfo.age + seasonDay / DAYS_PER_SEASON;
  const ageAt = (ms: number) => ageAtAnchor + (ms - anchorMs) / DAY_MS / DAYS_PER_SEASON;
  const msAtAge = (age: number) => anchorMs + (age - ageAtAnchor) * DAYS_PER_SEASON * DAY_MS;

  // Every stored day, as the extension reads it; the skilled ones for the report's rating.
  const all = (backup.skillHistory as Entry[])
    .filter((entry) => entry.playerId === found.id)
    .sort((a, b) => a.date.localeCompare(b.date));
  const history = all.filter((entry): entry is Skilled => !!entry.skills);
  if (history.length < 2) {
    console.log(`\n${name}: fewer than 2 days with skills`);
    continue;
  }
  const lastAge = ageAt(dayStart(all[all.length - 1].date));
  /** The stored day nearest a date, among those that have the value wanted, within a week. */
  const nearest = <E extends Entry>(rows: E[], iso: string): E | null => {
    const best = rows.reduce((a, b) => (Math.abs(daysBetween(iso, b.date)) < Math.abs(daysBetween(iso, a.date)) ? b : a));
    return Math.abs(daysBetween(iso, best.date)) <= 7 ? best : null;
  };
  const withOr = all.filter((entry) => orOf(entry) !== null);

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
        season: seasonClock(ageAt(exportedAt), DAYS_PER_SEASON, exportedAt),
      }
    );
    return measured ? measured.cleaned.skippedCampDays : null;
  };

  const sources = all.reduce<Record<string, number>>((counts, entry) => {
    const source = `${entry.source ?? "unknown"}${entry.skills ? "" : " (OR only)"}`;
    counts[source] = (counts[source] ?? 0) + 1;
    return counts;
  }, {});
  console.log(
    `\n${name} (${found.id}): ${all.length} days, ${all[0].date} to ${all[all.length - 1].date}, ` +
      `age ${ageAt(dayStart(all[0].date)).toFixed(2)}-${lastAge.toFixed(2)} ` +
      `(${Object.entries(sources).map(([source, count]) => `${source} ${count}`).join(", ")})`
  );
  console.log(
    "cutoff  target   days  actual OR | Report OR       | Chart OR        | Rating (pos)          | Pace  OR pace  camps skipped  allowance | camps after cutoff"
  );

  const firstCutoff = Math.ceil((ageAt(dayStart(history[0].date)) + 14 / DAYS_PER_SEASON) / step) * step;
  for (let cutoff = firstCutoff; cutoff < lastAge - 7 / DAYS_PER_SEASON; cutoff = +(cutoff + step).toFixed(6)) {
    const cutoffIso = isoDay(msAtAge(cutoff));
    const entries = all.filter((entry) => entry.date <= cutoffIso);
    const skilled = history.filter((entry) => entry.date <= cutoffIso);
    if (skilled.length < 2) continue;
    // Today's skills are the last day with skills; today's OR the last day with an OR.
    const current = skilled[skilled.length - 1];
    const currentOr = orOf([...entries].reverse().find((entry) => orOf(entry) !== null)!);
    // "Now" is the last stored day at the export's time of day.
    const nowDay = entries[entries.length - 1].date;
    const now = dayStart(nowDay) + (exportedAt - dayStart(isoDay(exportedAt)));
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
      const targetIso = isoDay(msAtAge(targetAge));
      const actual = nearest(withOr, targetIso);
      if (!actual) continue;
      const actualSkilled = nearest(history, targetIso);
      const reportOr = at(now, () => hockey.projectOverallRating(current.skills, exactAge, pace, targetAge));
      const chartOr = at(now, () => hockey.projectOr(currentOr ?? undefined, exactAge, orPace, targetAge));
      const rating = at(now, () => hockey.projectPositionRating(current.skills, exactAge, pace, targetAge));
      const actualOr = orOf(actual);
      const actualRating = actualSkilled ? positionRating(actualSkilled.skills, position) : null;
      const campsAfter = campDaysBetween(current.date, actual.date);
      const row = {
        player: name,
        playerId: found.id,
        cutoff,
        cutoffDate: nowDay,
        targetAge,
        actualDate: actual.date,
        horizonDays: daysBetween(nowDay, actual.date),
        actualOr,
        reportOr,
        reportOrError: pct(reportOr, actualOr),
        chartOr,
        chartOrError: pct(chartOr, actualOr),
        position,
        rating,
        actualRating,
        ratingError: pct(rating, actualRating),
        actualBest: actualSkilled ? hockey.bestPositionRating(actualSkilled.skills) : null,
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
          (orPace?.pace != null ? `${Math.round(orPace.pace * 100)}%${orPace.basis === "or" ? " (OR)" : ""}` : "-").padStart(8),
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
