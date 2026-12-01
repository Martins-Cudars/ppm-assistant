/**
 * Skill gains over a stretch of history, leaving out days that aren't normal
 * training. Shared by every sport's growth model: the rules are the game's,
 * not the sport's, and were measured on both (see docs/skill-history.md).
 */

import { todayIsoDate } from "@/base/captureUtils";

/** An entry that carries skills, for any sport's skill set. */
export type SkilledEntry<K extends string> = {
  date: string;
  skills: Record<K, number>;
  /** Where the day was captured - tells whole-number captures from decimal ones. */
  source?: string;
};

/**
 * Sources that store skills as whole numbers: the squad overview and the
 * profile show integers, where the training-progress page has two decimals.
 * Entries without a source are older training-progress days - decimal.
 */
const WHOLE_NUMBER_SOURCES = new Set(["PlayersList", "PlayerProfile"]);

/**
 * Whether an entry is a whole-number capture, whose day-to-day changes can't
 * be judged: a normal training day of +0.7 usually shows as no change at all.
 *
 * Judged by the source, not by "has no decimals" alone - a decimal history
 * passes through whole numbers too (410 / 205 / 205 is a normal day), and its
 * flat days are real. The integer check covers a capture that kept its
 * decimals through a same-day merge (src/storage/historyMerge.ts).
 */
export function isWholeNumberCapture<K extends string>(entry: SkilledEntry<K>): boolean {
  return (
    entry.source !== undefined &&
    WHOLE_NUMBER_SOURCES.has(entry.source) &&
    Object.values<number>(entry.skills).every((value) => Number.isInteger(value))
  );
}

/**
 * A training camp: this many consecutive days, each gaining more than
 * CAMP_GAIN_RATIO x the window's median daily gain. Camps roughly double
 * training - 1.98x in hockey, 2.0x in basketball - and show on the same dates
 * across the youth squad. Ordinary good days come in runs of 1-3.
 */
export const CAMP_MIN_RUN_DAYS = 4;
export const CAMP_GAIN_RATIO = 1.6;
/**
 * A camp judged as a stretch must beat this multiple of its normal gain. Lower
 * than a single day's CAMP_GAIN_RATIO: four days or more average out a day's
 * swings, and a 2x camp on whole-number days measures ~1.85x once its floors
 * and the rounding allowance are taken off.
 */
export const CAMP_STRETCH_RATIO = 1.5;

/**
 * A camp judged as a stretch must also gain this many points above normal
 * when one of its ends is a whole-number capture. A slow trainer's few +1
 * ticks can look like 1.6x his normal rate: on the 2026-11-22 backup, 3 points
 * still let through a 27-year-old basketball player at 0.25 a day (5 points in
 * 8 days); 4 drops him and a 28-year-old hockey player, and keeps every youth
 * camp (a hockey camp adds ~1.3 points a day, so 7 days add ~9).
 */
export const COARSE_MIN_EXCESS_POINTS = 4;
/**
 * What rounding can add to a stretch's gain, per skill that changed across
 * it, by the kind of capture at its two ends. A whole-number end floors the
 * skill, losing a fraction spread evenly over 0-1 (mean 0.5, sd 0.29):
 *
 * - whole to whole: the two losses cancel on average (mean 0, sd 0.41), so
 *   0.25 an end - 1.2 sd for four trained skills. A full point a skill hid a
 *   7-day 2x camp on synthetic whole-number days, whose floors read low.
 * - whole to decimal: only the start is floored, so the stretch reads high by
 *   0.5 a skill on average; ROUNDING_POINTS_WHOLE_TO_DECIMAL covers that and
 *   most of its spread.
 * - decimal to whole: reads low by 0.5 a skill; nothing to take off.
 *
 * The stretch must beat CAMP_STRETCH_RATIO, and its excess
 * COARSE_MIN_EXCESS_POINTS, without it.
 */
export const ROUNDING_POINTS_PER_SKILL_END = 0.25;
export const ROUNDING_POINTS_WHOLE_TO_DECIMAL = 0.75;
const roundingPerSkill = (fromWhole: boolean, toWhole: boolean) =>
  fromWhole && toWhole ? 2 * ROUNDING_POINTS_PER_SKILL_END : fromWhole ? ROUNDING_POINTS_WHOLE_TO_DECIMAL : 0;
/** The blocks by rate that normalDailyRate pools: from the 10th to the 70th percentile. */
export const NORMAL_RATE_BLOCKS: readonly [number, number] = [0.1, 0.7];
/** Fewer blocks than this can't be cut: normalDailyRate takes the middle one. */
export const NORMAL_RATE_MIN_BLOCKS = 4;
/**
 * Among the stretches that pass, the camp is the one with the most gain above
 * normal less this share of a normal day (at least a point) per day: a camp
 * day gains about one normal day extra and keeps the score rising, a normal
 * day lowers it. The point floor: a slow trainer's whole numbers tick +1 on
 * many days, which would otherwise stretch a camp over the days after it.
 */
export const COARSE_DAY_PENALTY = 0.4;
/**
 * A day just under the camp line still belongs to a camp run when strong
 * days surround it and it reaches this share of the line (see cleanedGains).
 */
export const CAMP_BRIDGE_SHARE = 0.9;
/**
 * No training on whole-number days: every skill unchanged for at least this
 * many days, and for as long as the window's normal rate needs to gain
 * FLAT_STRETCH_MIN_POINTS - so a slow trainer's quiet days between +1 ticks
 * are not mistaken for it (at 0.3 a day that is 14 days; 3 points still let
 * one synthetic slow trainer's 10 quiet days through).
 */
export const FLAT_STRETCH_MIN_DAYS = 4;
export const FLAT_STRETCH_MIN_POINTS = 4;
/** Steps longer than this are gaps (occasional visits): never judged, always kept. */
export const COARSE_MAX_STEP_DAYS = 3;

/**
 * The game's camp rules (from the user, 2026-11-24): a camp lasts 1-7 days
 * (basketball 1-5), a team holds at most 2 a season, and managers usually
 * hold them at the end of the season, often back to back: a 14-day high-gain
 * run is two camps. A detected run is only accepted within these limits (see
 * limitCamps).
 */
export interface CampLimits {
  /** The longest one camp can be. */
  maxRunDays: number;
  maxCampsPerSeason: number;
  /** Camp days a season at most: caps both the camps detected and the allowance a projection adds back. */
  maxDaysPerSeason: number;
}

/** The camp limits and how far back a player's own camp record is read: every sport's camp settings. */
export interface CampRecordOptions extends CampLimits {
  lookbackDays: number;
}

/** Hockey's and soccer's limits: 2 camps of up to 7 days, 14 days a season. */
export const DEFAULT_CAMP_LIMITS: CampLimits = { maxRunDays: 7, maxCampsPerSeason: 2, maxDaysPerSeason: 14 };

/** The most camp days one season can hold: the one limit stretches and seasons are both read against. */
const campDaysInSeason = (limits: CampLimits) =>
  Math.min(limits.maxDaysPerSeason, limits.maxCampsPerSeason * limits.maxRunDays);

/**
 * Which game season a day is in, from whole days only: today's date and the
 * game's season day on it. Every player ages at the season start, so the
 * season is what changes there.
 */
export interface SeasonClock {
  /** Today, as "YYYY-MM-DD" in local time - the capture paths' convention (todayIsoDate). */
  today: string;
  /** The game's season day today, 1 to daysPerSeason. */
  seasonDay: number;
  daysPerSeason: number;
}

/**
 * The season a date is in: 0 for today's, -1 for the one before, and so on.
 * `daysEarlier` moves the date back that many days.
 */
export function seasonOfDate(clock: SeasonClock, isoDate: string, daysEarlier = 0): number {
  return Math.floor((clock.seasonDay - 1 - daysBetween(isoDate, clock.today) - daysEarlier) / clock.daysPerSeason);
}

/**
 * The season clock from a player's exact age (age + seasonDay / daysPerSeason,
 * as every sport's getExactAge gives it) and the time now. The season day is
 * read back as a whole number and today as the local date, so no time of day
 * can move a season start by a day. A stale season day (a page read before
 * midnight) still shifts it, as it shifts the ages.
 */
export function seasonClock(currentExactAge: number, daysPerSeason: number, now: number = Date.now()): SeasonClock {
  const day = Math.round((currentExactAge - Math.floor(currentExactAge)) * daysPerSeason);
  return {
    today: todayIsoDate(now),
    seasonDay: day === 0 ? daysPerSeason : day,
    daysPerSeason,
  };
}

/** How camps are judged: the sport's limits, and the game's seasons. */
export interface CampContext {
  limits?: CampLimits;
  /** Without it the window is read as one season. */
  season?: SeasonClock;
}

/**
 * Above this share of no-training days the player isn't being trained at all
 * (too old, or no training set), so skipping them would measure a handful of
 * leftover days. The pace then keeps them and honestly reads low.
 */
export const NOT_TRAINING_SHARE = 0.5;

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000
  );
}

export interface CleanedGains<K extends string> {
  /** Per-skill gains over the kept intervals. */
  gains: Record<K, number>;
  /** Days covered by the kept intervals. */
  measuredDays: number;
  /**
   * Judgeable one-day intervals kept - the part measured day by day from
   * decimal entries, not endpoint to endpoint. Whole-number days don't count.
   */
  measuredDailyDays: number;
  skippedNoTrainingDays: number;
  skippedCampDays: number;
}

type Interval<K extends string> = {
  /** The day the interval ends on: its training is that day's (and the days before). */
  toDate: string;
  days: number;
  gains: Record<K, number>;
  total: number;
  /** A 1-day step between two decimal entries - the only kind judged a day at a time. */
  judgeable: boolean;
  /** Whether the entry it starts from, and the one it ends on, are whole-number captures. */
  fromWhole: boolean;
  toWhole: boolean;
  /** Every skill the same as whole numbers at both ends (floored where decimal). */
  roundedUnchanged: boolean;
};

export interface CleaningOptions {
  /**
   * Judge camp days against normal days of the SAME trained skill (the one
   * that gained most that day) rather than against all days. For sports that
   * train one skill a day: in basketball one player gained 0.74 a day on
   * speed but 1.13 on passing, so a speed day at camp (1.68) sat below 1.6x
   * the overall median and broke the camp run in two.
   */
  perSkillCampBaseline?: boolean;
}

/** Normal days needed for a skill to get its own camp baseline; fewer fall back to all days. */
const PER_SKILL_MIN_DAYS = 3;

const daysOf = (intervals: readonly { days: number }[]) => intervals.reduce((sum, i) => sum + i.days, 0);
const totalOf = (intervals: readonly { total: number }[]) => intervals.reduce((sum, i) => sum + i.total, 0);
const medianOf = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** The normal daily gain each step of a candidate camp is judged against. */
type BaseOf<K extends string> = (interval: Interval<K>) => number;

/**
 * Whether a stretch looks like a camp, from its sums: over CAMP_STRETCH_RATIO
 * x its normal gain once rounding is taken off (roundingPerSkill for each
 * skill that changed across it), and - when an end is a whole-number capture
 * - at least COARSE_MIN_EXCESS_POINTS above normal, less the half point a
 * skill a whole-to-decimal stretch reads high on average.
 */
function campTest(days: number, total: number, normal: number, changed: number, fromWhole: boolean, toWhole: boolean) {
  if (days < CAMP_MIN_RUN_DAYS) return false;
  if (total - roundingPerSkill(fromWhole, toWhole) * changed <= CAMP_STRETCH_RATIO * normal) return false;
  const bias = fromWhole && !toWhole ? 0.5 * changed : 0;
  return (!fromWhole && !toWhole) || total - bias - normal >= COARSE_MIN_EXCESS_POINTS;
}

/** campTest on consecutive steps, each judged against its own normal day. */
function looksLikeCamp<K extends string>(
  stretch: Interval<K>[],
  baseOf: BaseOf<K>,
  skillNames: readonly K[]
): boolean {
  if (stretch.length === 0) return false;
  const changed = skillNames.filter(
    (skill) => Math.abs(stretch.reduce((sum, interval) => sum + interval.gains[skill], 0)) >= 0.01
  ).length;
  return campTest(
    daysOf(stretch),
    totalOf(stretch),
    stretch.reduce((sum, interval) => sum + baseOf(interval) * interval.days, 0),
    changed,
    stretch[0].fromWhole,
    stretch[stretch.length - 1].toWhole
  );
}

/**
 * The window's normal daily rate, robust to the camps and idle days in it:
 * its short steps (COARSE_MAX_STEP_DAYS or fewer days) cut into
 * CAMP_MIN_RUN_DAYS-day blocks, leaving out blocks with no gain (no training:
 * an injured soccer player's flat month made his ordinary days on return read
 * as a camp), and pooled over the middle blocks by rate. Camps fill at most
 * 14 of 56 days, a quarter of the blocks, which the top cut drops: two 7-day
 * camps don't lift it. With fewer than NORMAL_RATE_MIN_BLOCKS blocks nothing
 * can be cut, so it is the middle one of 3 (a camp block is the top one), and
 * with fewer, `fallback` (the decimal days' median day, or 0). Steps between a
 * decimal and a whole-number capture are left out: the floor loses that day's
 * fractions (-2.4 for one soccer player).
 */
function normalDailyRate<K extends string>(
  intervals: Interval<K>[],
  usable: (interval: Interval<K>) => boolean,
  fallback: number
): number {
  const blocks: { total: number; days: number }[] = [];
  let block: Interval<K>[] = [];
  for (const interval of intervals) {
    if (!usable(interval) || interval.days > COARSE_MAX_STEP_DAYS) {
      block = [];
      continue;
    }
    block.push(interval);
    if (daysOf(block) >= CAMP_MIN_RUN_DAYS) {
      if (totalOf(block) > 0) blocks.push({ total: totalOf(block), days: daysOf(block) });
      block = [];
    }
  }
  const rate = (block: { total: number; days: number }) => block.total / block.days;
  // Too few blocks to cut: the middle one of 3, else the decimal days' median day.
  if (blocks.length < NORMAL_RATE_MIN_BLOCKS) return blocks.length >= 3 ? medianOf(blocks.map(rate)) : fallback;
  // The middle blocks by rate, pooled: a median of whole-number blocks moves in
  // quarter-point steps (5 or 6 points in 4 days), so the rate is the pooled
  // gain of the blocks between NORMAL_RATE_BLOCKS, which leaves out the
  // fastest - where camps are - and the slowest.
  const sorted = [...blocks].sort((a, b) => rate(a) - rate(b));
  const middle = sorted.slice(
    Math.floor(NORMAL_RATE_BLOCKS[0] * sorted.length),
    Math.max(Math.floor(NORMAL_RATE_BLOCKS[0] * sorted.length) + 1, Math.ceil(NORMAL_RATE_BLOCKS[1] * sorted.length))
  );
  return totalOf(middle) / daysOf(middle);
}

/**
 * Camps judged as a stretch against the window's normal rate (`base`): over
 * the steps of up to COARSE_MAX_STEP_DAYS days, a day-by-day run's included.
 * A stretch must hold at least one step that touches a whole-number capture -
 * a whole-number day, or the step between a decimal and a whole-number one -
 * so a camp that crosses a change in capture type is one stretch, and decimal
 * days alone (gaps included) keep the day-by-day rule.
 *
 * A camp is a stretch of up to `maxDays` days that looksLikeCamp; of those,
 * the one with the most gain above normal less COARSE_DAY_PENALTY of a normal
 * day (at least a point) per day. Then the next, until none is left.
 */
function stretchCampRuns<K extends string>(
  intervals: Interval<K>[],
  eligible: (interval: Interval<K>) => boolean,
  base: number,
  skillNames: readonly K[],
  maxDays: number
): Interval<K>[][] {
  if (!(base > 0)) return [];
  const step = (interval: Interval<K>) => eligible(interval) && interval.days <= COARSE_MAX_STEP_DAYS;

  const runs: Interval<K>[][] = [];
  const taken = new Set<Interval<K>>();
  const sums = skillNames.map(() => 0);
  for (;;) {
    let best: { from: number; to: number; score: number } | null = null;
    for (let from = 0; from < intervals.length; from++) {
      // Running sums while the stretch grows: days, gain, each skill's gain.
      let days = 0;
      let total = 0;
      let touchesWhole = false;
      sums.fill(0);
      for (let to = from; to < intervals.length; to++) {
        const interval = intervals[to];
        if (!step(interval) || taken.has(interval)) break;
        days += interval.days;
        if (days > maxDays) break;
        total += interval.total;
        touchesWhole ||= interval.fromWhole || interval.toWhole;
        skillNames.forEach((skill, k) => (sums[k] += interval.gains[skill]));
        // Decimal days alone keep the day-by-day rule.
        if (!touchesWhole) continue;
        const changed = sums.filter((sum) => Math.abs(sum) >= 0.01).length;
        if (!campTest(days, total, base * days, changed, intervals[from].fromWhole, interval.toWhole)) continue;
        // Each day costs COARSE_DAY_PENALTY of a normal day, so a camp isn't
        // stretched over the normal days beside it.
        const score = total - base * days - COARSE_DAY_PENALTY * Math.max(base, 1) * days;
        if (best === null || score > best.score) best = { from, to, score };
      }
    }
    if (best === null) break;
    const camp = intervals.slice(best.from, best.to + 1);
    camp.forEach((interval) => taken.add(interval));
    runs.push(camp);
  }
  return runs;
}

/**
 * The candidate runs the game's camp rules allow (CampLimits). A camp lasts
 * at most `maxRunDays`, but two can be held back to back: the 2026-11-22
 * backup has soccer's 14-day run at 2.0-3.1 a day (Aug 25 - Sep 7) wholly
 * before a season start, hockey's June run of 14 across one, and
 * basketball's 10-day windows (2 x 5). So a run of n days is
 * ceil(n / maxRunDays) camps (the user's decision, 2026-11-24).
 *
 * - A run is cut at each season start, and each part counts against its own
 *   season.
 * - Each season keeps at most `maxCampsPerSeason` camps and
 *   campDaysInSeason(limits) days. Each part first gets one camp, the
 *   strongest part (most gain above a normal day) first, then the season's
 *   camps left extend the longer parts. A part keeps its strongest stretch
 *   that fits: an 8-day run in a season that already had a 7-day camp keeps
 *   7; alone, all 8 (7 + 1); a third camp is dropped.
 * - A stretch kept shorter than its part must still looksLikeCamp, or it is
 *   dropped: 2 days left of a season's budget don't make a camp. A whole part
 *   needs CAMP_MIN_RUN_DAYS: a 1-3-day sliver cut off by a season start is
 *   dropped, and doesn't count against the new season.
 */
function limitCamps<K extends string>(
  runs: Interval<K>[][],
  baseOf: BaseOf<K>,
  skillNames: readonly K[],
  limits: CampLimits,
  season: SeasonClock | undefined
): Interval<K>[][] {
  // A step's season is that of its middle day: a 3-day step ending on a
  // season's first day trained two days of the season before.
  const seasonOf = (interval: Interval<K>) =>
    season ? seasonOfDate(season, interval.toDate, Math.floor(interval.days / 2)) : 0;
  const campsIn = (days: number) => Math.ceil(days / limits.maxRunDays);
  const seasonDays = campDaysInSeason(limits);
  const excess = (intervals: Interval<K>[]) =>
    intervals.reduce((sum, interval) => sum + interval.total - baseOf(interval) * interval.days, 0);

  type Part = { season: number; intervals: Interval<K>[] };
  const parts: Part[] = [];
  for (const run of runs) {
    run.forEach((interval, i) => {
      if (i === 0 || seasonOf(interval) !== seasonOf(run[i - 1])) parts.push({ season: seasonOf(interval), intervals: [] });
      parts[parts.length - 1].intervals.push(interval);
    });
  }

  // The strongest stretch of the part with at most maxDays days that is still a camp.
  const strongest = (part: Part, maxDays: number) => {
    // A whole part: its run passed the camp test as a whole, so it needs the
    // length a camp test asks for. A 1-3-day sliver cut off by a season start
    // can't have it and is dropped. Testing a 4-day part's rate on its own
    // dropped a real one: rounding on 4 whole-number days outweighs the
    // margin (a hockey camp's 4 days before the Oct 12 season start).
    if (daysOf(part.intervals) <= maxDays) return daysOf(part.intervals) >= CAMP_MIN_RUN_DAYS ? part.intervals : [];
    let kept: Interval<K>[] = [];
    let keptExcess = -Infinity;
    for (let from = 0; from < part.intervals.length; from++) {
      for (let to = from + 1; to <= part.intervals.length; to++) {
        const slice = part.intervals.slice(from, to);
        if (daysOf(slice) > maxDays) break;
        const value = excess(slice);
        if (value > keptExcess && looksLikeCamp(slice, baseOf, skillNames)) {
          keptExcess = value;
          kept = slice;
        }
      }
    }
    return kept;
  };

  // First one camp per part, strongest first, so a long run doesn't use up a
  // season's second camp on its eighth day; then the season's camps left
  // extend the longer runs (back-to-back camps).
  const kept = new Map<Part, Interval<K>[]>();
  const used = new Map<number, { camps: number; days: number }>();
  const ordered = [...parts].sort((a, b) => excess(b.intervals) - excess(a.intervals));
  for (const extending of [false, true]) {
    for (const part of ordered) {
      const sofar = used.get(part.season) ?? { camps: 0, days: 0 };
      const before = kept.get(part) ?? [];
      if (extending ? before.length === 0 || before.length === part.intervals.length : before.length > 0) continue;
      // The camps and days this part may hold, its own so far included.
      const campsLeft = limits.maxCampsPerSeason - sofar.camps + campsIn(daysOf(before));
      const maxDays = Math.min(
        (extending ? campsLeft : Math.min(1, campsLeft)) * limits.maxRunDays,
        seasonDays - sofar.days + daysOf(before)
      );
      const next = strongest(part, maxDays);
      if (next.length === 0 || daysOf(next) <= daysOf(before)) continue;
      used.set(part.season, {
        camps: sofar.camps - campsIn(daysOf(before)) + campsIn(daysOf(next)),
        days: sofar.days - daysOf(before) + daysOf(next),
      });
      kept.set(part, next);
    }
  }
  return [...kept.values()];
}

/**
 * Per-skill gains over a window, leaving out days that aren't normal training.
 *
 * PPM has no rest days: a player gains nothing only when injured, too old, or
 * with no training selected. So a day where every skill stands still is
 * skipped - even a single one, since injuries can be that short. Crucially it
 * is ALL skills, not a position's main skills: in hockey 23% of days left the
 * main skills flat, but on 87% of those another skill grew (training simply
 * went elsewhere that day) - real training that must count.
 *
 * No-training days:
 *
 * - On decimal days, a 1-day step between two decimal entries with no gain.
 * - On whole-number days (squad overview, profile), only a stretch: every
 *   skill unchanged over at least FLAT_STRETCH_MIN_DAYS days, and long enough
 *   that the window's normal rate would have shown FLAT_STRETCH_MIN_POINTS
 *   (since 2026-11-24: a hockey player's 12-day injury on whole-number days
 *   read 51% for ~68%). A single whole-number day can't be judged: most
 *   normal training days show no change there. Skipping those while still
 *   counting the gain when a number ticked up read a pace ~1.8x too high
 *   (0.7 points a day over 7 skills: 25 of 56 days looked flat), and a slow
 *   trainer still ticks +1 every few days.
 *
 * Training camps (about double training, up to 7 days, 2 a season) are skipped
 * too, so the pace describes normal training rather than whichever event a
 * window caught:
 *
 * - on decimal days, a run of CAMP_MIN_RUN_DAYS+ days each over
 *   CAMP_GAIN_RATIO x the window's normal day - bridging one day just under it
 *   (CAMP_BRIDGE_SHARE) between strong days;
 * - as a stretch (stretchCampRuns) over the short steps, holding at least one
 *   whole-number or mixed step. Until 2026-11-24
 *   whole-number days were never judged, so a camp on squad-overview days
 *   stayed in the pace and the camp allowance was added on top: a
 *   16-year-old read 94% for about 75%;
 * - runs that touch are joined, so a camp that crosses a change in capture
 *   type is one camp; then all are held to the game's limits (limitCamps).
 *
 * Steps longer than COARSE_MAX_STEP_DAYS (gaps, occasional profile visits)
 * are never judged and are measured endpoint to endpoint. A window ending on a
 * whole-number day only loses the fraction at its end (under a point per
 * trained skill), reading slightly low.
 */
export function cleanedGains<K extends string>(
  window: SkilledEntry<K>[],
  skillNames: readonly K[],
  spanDays: number,
  options: CleaningOptions = {},
  campContext: CampContext = {}
): CleanedGains<K> {
  const intervals: Interval<K>[] = [];
  for (let i = 1; i < window.length; i++) {
    const gains = Object.fromEntries(
      skillNames.map((skill) => [
        skill,
        (window[i].skills[skill] ?? 0) - (window[i - 1].skills[skill] ?? 0),
      ])
    ) as Record<K, number>;
    const days = daysBetween(window[i - 1].date, window[i].date);
    const fromWhole = isWholeNumberCapture(window[i - 1]);
    const roundedUnchanged = skillNames.every(
      (skill) => Math.floor(window[i].skills[skill] ?? 0) === Math.floor(window[i - 1].skills[skill] ?? 0)
    );
    const toWhole = isWholeNumberCapture(window[i]);
    intervals.push({
      toDate: window[i].date,
      days,
      gains,
      total: skillNames.reduce((sum, skill) => sum + gains[skill], 0),
      judgeable: days === 1 && !fromWhole && !toWhole,
      fromWhole,
      toWhole,
      roundedUnchanged,
    });
  }

  // "Daily" below always means judgeable: a 1-day step between decimal entries.
  const isDaily = (interval: Interval<K>) => interval.judgeable;
  const isFlat = (interval: Interval<K>) => isDaily(interval) && Math.abs(interval.total) < 0.01;
  // No change in any skill, read by capture type: decimal days to the
  // hundredth, a whole-number step exactly, and a step between the two as whole
  // numbers - so an injury reads the same whatever the capture mix.
  const mixed = (interval: Interval<K>) => interval.fromWhole !== interval.toWhole;
  const unchanged = (interval: Interval<K>) =>
    mixed(interval)
      ? interval.roundedUnchanged
      : skillNames.every((skill) => Math.abs(interval.gains[skill]) < 0.01);

  // The normal daily rate of the window's short steps, flat decimal days left out.
  const normalDays = intervals.filter((interval) => isDaily(interval) && !isFlat(interval));
  // The normal daily rate of the window's short steps: flat decimal days and
  // steps between a decimal and a whole-number capture left out; with too few
  // blocks, the decimal days' median day when there is a week of them.
  const normalRate = normalDailyRate(
    intervals,
    (interval) => !isFlat(interval) && !mixed(interval),
    normalDays.length >= 7 ? medianOf(normalDays.map((interval) => interval.total)) : 0
  );

  // No training: flat decimal days, and long flat whole-number stretches.
  const flat = new Set(intervals.filter(isFlat));
  const flatStretchDays =
    normalRate > 0 ? Math.max(FLAT_STRETCH_MIN_DAYS, Math.ceil(FLAT_STRETCH_MIN_POINTS / normalRate)) : Infinity;
  let still: Interval<K>[] = [];
  const closeStill = () => {
    if (daysOf(still) >= flatStretchDays) still.forEach((interval) => flat.add(interval));
    still = [];
  };
  for (const interval of intervals) {
    const quiet = isDaily(interval) ? isFlat(interval) : interval.days <= COARSE_MAX_STEP_DAYS && unchanged(interval);
    if (quiet) still.push(interval);
    else closeStill();
  }
  closeStill();
  const flatDays = daysOf([...flat]);

  const skip = new Set<Interval<K>>();
  // Mostly flat means not being trained at all - keep those days, so the
  // pace reads low rather than measuring whatever few days are left.
  if (flatDays <= NOT_TRAINING_SHARE * spanDays) flat.forEach((interval) => skip.add(interval));

  // Camps, day by day on decimal days: runs of days well above the normal day.
  const trainedSkill = (interval: Interval<K>) =>
    skillNames.reduce((top, skill) => (interval.gains[skill] > interval.gains[top] ? skill : top));
  const normal = normalDays;
  const base = new Map<Interval<K>, number>();
  const dailyRuns: Interval<K>[][] = [];
  if (normal.length > 0) {
    const overall = medianOf(normal.map((interval) => interval.total));
    const bySkill = new Map<K, number>();
    if (options.perSkillCampBaseline) {
      skillNames.forEach((skill) => {
        const days = normal.filter((interval) => trainedSkill(interval) === skill);
        if (days.length >= PER_SKILL_MIN_DAYS) bySkill.set(skill, medianOf(days.map((d) => d.total)));
      });
    }
    // Each skill's median includes its camp days too, which pulls it up - but
    // camps are at most 14 of 56 days, so the median stays a normal day.
    const dayBase = (interval: Interval<K>) => bySkill.get(trainedSkill(interval)) ?? overall;
    const strong = (interval: Interval<K> | undefined) =>
      !!interval && isDaily(interval) && interval.total > CAMP_GAIN_RATIO * dayBase(interval);
    // One day just under the line between strong days stays in the run: a
    // hockey camp in Nov 2025 gained 2.25 on two days against a 2.256 line,
    // and was read as three short runs.
    const bridge = (i: number) =>
      isDaily(intervals[i]) &&
      intervals[i].total >= CAMP_BRIDGE_SHARE * CAMP_GAIN_RATIO * dayBase(intervals[i]) &&
      strong(intervals[i - 1]) &&
      strong(intervals[i + 1]);
    let run: Interval<K>[] = [];
    const closeRun = () => {
      if (run.length >= CAMP_MIN_RUN_DAYS) {
        dailyRuns.push(run);
        run.forEach((interval) => base.set(interval, dayBase(interval)));
      }
      run = [];
    };
    intervals.forEach((interval, i) => {
      if (strong(interval) || (run.length > 0 && bridge(i))) run.push(interval);
      else closeRun();
    });
    closeRun();
  }

  // Then as stretches over the short steps, a daily run's days included, so a
  // run that goes on into whole-number days is one camp.
  const limits = campContext.limits ?? DEFAULT_CAMP_LIMITS;
  const stretchRuns = stretchCampRuns(
    intervals,
    (interval) => !skip.has(interval) && !flat.has(interval),
    normalRate,
    skillNames,
    campDaysInSeason(limits)
  );
  stretchRuns.flat().forEach((interval) => {
    if (!base.has(interval)) base.set(interval, normalRate);
  });

  // Runs that touch are one run: a camp across a change of capture type.
  const inRun = new Set([...dailyRuns.flat(), ...stretchRuns.flat()]);
  const runs: Interval<K>[][] = [];
  let current: Interval<K>[] = [];
  for (const interval of intervals) {
    if (inRun.has(interval)) current.push(interval);
    else if (current.length > 0) {
      runs.push(current);
      current = [];
    }
  }
  if (current.length > 0) runs.push(current);

  let skippedCampDays = 0;
  for (const camp of limitCamps(runs, (interval) => base.get(interval) ?? 0, skillNames, limits, campContext.season)) {
    camp.forEach((interval) => skip.add(interval));
    skippedCampDays += daysOf(camp);
  }

  const gains = Object.fromEntries(skillNames.map((skill) => [skill, 0])) as Record<K, number>;
  let measuredDays = 0;
  let measuredDailyDays = 0;
  for (const interval of intervals) {
    if (skip.has(interval)) continue;
    measuredDays += interval.days;
    if (isDaily(interval)) measuredDailyDays++;
    skillNames.forEach((skill) => (gains[skill] += interval.gains[skill]));
  }

  return {
    gains,
    measuredDays,
    measuredDailyDays,
    skippedNoTrainingDays: flatDays <= NOT_TRAINING_SHARE * spanDays ? flatDays : 0,
    skippedCampDays,
  };
}

export interface SkilledWindowOptions {
  /** How far back from the latest entry with skills the window reaches. */
  windowDays: number;
  /** Fewer measured days than this: no window. */
  provisionalMinDays: number;
  camps: CampRecordOptions;
  cleaning?: CleaningOptions;
  /** The game's seasons (seasonClock), for the camp limits; without it the window is one season. */
  season?: SeasonClock;
}

/** An entry that may carry skills, for any sport: windows keep only those that do. */
type MaybeSkilled = { date: string; source?: string; skills?: object };
type WithSkills<E extends MaybeSkilled> = E & { skills: NonNullable<E["skills"]> };

export interface SkilledWindow<K extends string, E extends MaybeSkilled> {
  /** Every entry with skills, oldest first: callers reuse it rather than filter and sort again. */
  usable: WithSkills<E>[];
  first: WithSkills<E>;
  /** The latest entry with skills: the window ends here, not today. */
  last: WithSkills<E>;
  /** Calendar days from first to last. */
  spanDays: number;
  cleaned: CleanedGains<K>;
  /** Camp days a season a projection adds back: the player's own record, or the cap. */
  campDaysPerSeason: number;
  /** True with under a season of history, so the full allowance is assumed. */
  campDaysAssumed: boolean;
}

/**
 * The window every sport's pace is measured over, cleaned, with the camp
 * record a projection adds back. Shared by the skill paces (growthModel's
 * measureGrowthPace, basketball's measureBasketballPace) and the OR pace
 * (src/base/orGrowth.ts), so a player's skill and OR paces read the same days.
 *
 * - Only entries with skills count (an unscouted profile's OR-only day is
 *   ignored, not read as zero). The window ends at the latest of them and
 *   reaches back `windowDays`.
 * - Null with fewer than two such entries in it, or fewer than
 *   `provisionalMinDays` measured days.
 * - Camps are held to the game's limits (CampLimits): `camps` gives them and
 *   `season` the season of each day (seasonOfDate).
 * - The camp record reads a season back (`lookbackDays`), not just the window:
 *   camps come once or twice a season, so the window can miss one. Without a
 *   season of history the full allowance is assumed until his own record
 *   exists.
 */
export function measureSkilledWindow<K extends string, E extends MaybeSkilled>(
  entries: readonly E[],
  skillNames: readonly K[],
  options: SkilledWindowOptions
): SkilledWindow<K, E> | null {
  const usable = entries
    .filter((entry): entry is WithSkills<E> => !!entry.skills)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (usable.length < 2) return null;
  const campContext: CampContext = { limits: options.camps, season: options.season };
  const gainsOver = (rows: WithSkills<E>[], spanDays: number) =>
    cleanedGains(rows as unknown as SkilledEntry<K>[], skillNames, spanDays, options.cleaning, campContext);

  const last = usable[usable.length - 1];
  const first = usable.find((entry) => daysBetween(entry.date, last.date) <= options.windowDays);
  if (!first || first === last) return null;

  const spanDays = daysBetween(first.date, last.date);
  const cleaned = gainsOver(usable.slice(usable.indexOf(first)), spanDays);
  if (cleaned.measuredDays < options.provisionalMinDays) return null;

  const seasonStart = usable.find((entry) => daysBetween(entry.date, last.date) <= options.camps.lookbackDays)!;
  const campDaysAssumed = daysBetween(usable[0].date, last.date) < options.camps.lookbackDays;
  const campDaysPerSeason = campDaysAssumed
    ? options.camps.maxDaysPerSeason
    : Math.min(
        options.camps.maxDaysPerSeason,
        gainsOver(usable.slice(usable.indexOf(seasonStart)), daysBetween(seasonStart.date, last.date)).skippedCampDays
      );

  return { usable, first, last, spanDays, cleaned, campDaysPerSeason, campDaysAssumed };
}
