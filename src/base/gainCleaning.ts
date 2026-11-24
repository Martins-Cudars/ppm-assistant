/**
 * Skill gains over a stretch of history, leaving out days that aren't normal
 * training. Shared by every sport's growth model: the rules are the game's,
 * not the sport's, and were measured on both (see docs/skill-history.md).
 */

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
 * A whole-number camp must also gain this many points above normal days. Each
 * end of a stretch loses the fractions of its trained skills (under a point
 * each), so a slow trainer's few +1 ticks can look like 1.6x his normal rate.
 * On the 2026-11-22 backup, 3 points still let through a 27-year-old
 * basketball player at 0.25 a day (5 points in 8 days); 4 drops him and a
 * 28-year-old hockey player, and keeps every youth camp (a hockey camp adds
 * ~1.3 points a day, so 7 days add ~9).
 */
export const COARSE_MIN_EXCESS_POINTS = 4;
/**
 * What the floors of a whole-number stretch's two ends can add to its gain:
 * each trained skill's fraction is lost at one end and may be whole at the
 * other. The stretch's rate must beat CAMP_GAIN_RATIO without it.
 */
export const COARSE_ROUNDING_POINTS = 1;
/**
 * Among the stretches that pass, the camp is the one with the most gain above
 * normal less this share of a normal day (at least a point) per day: a camp
 * day gains about one normal day extra and keeps the score rising, a normal
 * day lowers it. The point floor: a slow trainer's whole numbers tick +1 on
 * many days, which would otherwise stretch a camp over the days after it.
 */
export const COARSE_DAY_PENALTY = 0.4;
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
  maxDaysPerSeason: number;
}

/** Hockey's and soccer's limits: 2 camps of up to 7 days a season. */
export const DEFAULT_CAMP_LIMITS: CampLimits = { maxRunDays: 7, maxCampsPerSeason: 2, maxDaysPerSeason: 14 };

/** How camps are judged: the sport's limits, and which game season a date is in. */
export interface CampContext {
  limits?: CampLimits;
  /**
   * The game season of a date: any number that changes at each season start,
   * e.g. the player's whole age on that day. Without it the window is read
   * as one season.
   */
  seasonOf?: (isoDate: string) => number;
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
  /** A 1-day step between two decimal entries - the only kind that can be judged. */
  judgeable: boolean;
  /** Between two whole-number captures: judged only as part of a stretch (coarseCampRuns). */
  wholeNumber: boolean;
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

/** A candidate camp: its intervals and the normal daily gain each is judged against. */
type CampRun<K extends string> = { intervals: Interval<K>[]; baseOf: (interval: Interval<K>) => number };

const daysOf = (intervals: readonly { days: number }[]) => intervals.reduce((sum, i) => sum + i.days, 0);
const totalOf = (intervals: readonly { total: number }[]) => intervals.reduce((sum, i) => sum + i.total, 0);
const medianOf = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/**
 * Camps in whole-number stretches: steps of up to COARSE_MAX_STEP_DAYS days
 * between two whole-number captures, which can't be judged a day at a time. A single whole-number step is noisy,
 * so a camp is judged as a stretch against the rest of the window:
 *
 * - The normal daily rate is `dailyBaseline` (the window's judgeable decimal
 *   days, when it has a week of them), else the rate of its other
 *   whole-number steps, leaving out stretches of CAMP_MIN_RUN_DAYS or more
 *   with no gain at all (no training: an injured soccer player's flat month
 *   made his ordinary days on return read as a camp).
 * - A camp is a stretch of CAMP_MIN_RUN_DAYS to `maxDays` days over
 *   CAMP_GAIN_RATIO x that rate (less COARSE_ROUNDING_POINTS) and at least
 *   COARSE_MIN_EXCESS_POINTS above it; of those, the one with the most gain
 *   above normal less COARSE_DAY_PENALTY of a normal day per day. Then the
 *   next, until none is left.
 */
function coarseCampRuns<K extends string>(
  intervals: Interval<K>[],
  skip: Set<Interval<K>>,
  dailyBaseline: number | null,
  maxDays: number
): CampRun<K>[] {
  // Only steps between two whole-number captures: the step from a decimal day
  // to a whole-number one loses that day's fractions (-2.4 for one soccer
  // player), which would read as a slow stretch.
  const coarse = (interval: Interval<K>) =>
    interval.wholeNumber && interval.days <= COARSE_MAX_STEP_DAYS && !skip.has(interval);

  const idle = new Set<Interval<K>>();
  let flat: Interval<K>[] = [];
  const closeFlat = () => {
    if (daysOf(flat) >= CAMP_MIN_RUN_DAYS) flat.forEach((interval) => idle.add(interval));
    flat = [];
  };
  for (const interval of intervals) {
    if (coarse(interval) && interval.total <= 0) flat.push(interval);
    else closeFlat();
  }
  closeFlat();

  const runs: CampRun<K>[] = [];
  const taken = new Set<Interval<K>>();
  for (;;) {
    const pool = intervals.filter((interval) => coarse(interval) && !idle.has(interval) && !taken.has(interval));
    const poolDays = daysOf(pool);
    const poolTotal = totalOf(pool);
    let best: { from: number; to: number; score: number; base: number } | null = null;

    for (let from = 0; from < intervals.length; from++) {
      let days = 0;
      let total = 0;
      let pooledDays = 0;
      let pooledTotal = 0;
      for (let to = from; to < intervals.length; to++) {
        const interval = intervals[to];
        if (!coarse(interval) || taken.has(interval)) break;
        days += interval.days;
        total += interval.total;
        if (!idle.has(interval)) {
          pooledDays += interval.days;
          pooledTotal += interval.total;
        }
        if (days > maxDays) break;
        if (days < CAMP_MIN_RUN_DAYS) continue;
        // The rate outside this stretch: a week of it at least.
        const outsideDays = poolDays - pooledDays;
        const base =
          dailyBaseline ?? (outsideDays >= 2 * CAMP_MIN_RUN_DAYS ? (poolTotal - pooledTotal) / outsideDays : null);
        if (base === null || !(base > 0)) continue;
        const excess = total - base * days;
        // Rounding can lend a stretch up to COARSE_ROUNDING_POINTS it never gained.
        if ((total - COARSE_ROUNDING_POINTS) / days <= CAMP_GAIN_RATIO * base) continue;
        if (excess < COARSE_MIN_EXCESS_POINTS) continue;
        // Each day costs COARSE_DAY_PENALTY of a normal day, so a camp isn't
        // stretched over the normal days beside it.
        const score = excess - COARSE_DAY_PENALTY * Math.max(base, 1) * days;
        if (best === null || score > best.score) best = { from, to, score, base };
      }
    }

    if (best === null) break;
    const camp = intervals.slice(best.from, best.to + 1);
    camp.forEach((interval) => taken.add(interval));
    const base = best.base;
    runs.push({ intervals: camp, baseOf: () => base });
  }
  return runs;
}

/**
 * The candidate runs the game's camp rules allow (CampLimits). A camp lasts
 * at most `maxRunDays`, but two can be held back to back: the 2026-11-22
 * backup has soccer's 14-day run at 2.0-3.1 a day (Aug 25 - Sep 7) wholly
 * before a season start, hockey's June run of 14 across one, and
 * basketball's 10-day windows (2 x 5). So a run of n days is
 * ceil(n / maxRunDays) camps.
 *
 * - A run is cut at each season start, and each part counts against its own
 *   season.
 * - Each season keeps at most `maxCampsPerSeason` camps and
 *   `maxDaysPerSeason` days. Each part first gets one camp, the strongest part
 *   (most gain above a normal day) first, then the season's camps left extend
 *   the longer parts. A part keeps its strongest stretch that fits: an 8-day
 *   run in a season that already had a 7-day camp keeps 7; alone, all 8
 *   (7 + 1); a third camp is dropped.
 */
function limitCamps<K extends string>(
  candidates: CampRun<K>[],
  limits: CampLimits,
  seasonOf: ((isoDate: string) => number) | undefined
): Interval<K>[][] {
  const season = (interval: Interval<K>) => (seasonOf ? seasonOf(interval.toDate) : 0);
  const campsIn = (days: number) => Math.ceil(days / limits.maxRunDays);

  type Part = { season: number; intervals: Interval<K>[]; run: CampRun<K> };
  const excess = (part: Part, intervals = part.intervals) =>
    intervals.reduce((sum, interval) => sum + interval.total - part.run.baseOf(interval) * interval.days, 0);

  const parts: Part[] = [];
  for (const run of candidates) {
    run.intervals.forEach((interval, i) => {
      if (i === 0 || season(interval) !== season(run.intervals[i - 1])) {
        parts.push({ season: season(interval), intervals: [], run });
      }
      parts[parts.length - 1].intervals.push(interval);
    });
  }

  // The strongest stretch of the part with at most maxDays days.
  const strongest = (part: Part, maxDays: number) => {
    let kept: Interval<K>[] = [];
    let keptExcess = -Infinity;
    for (let from = 0; from < part.intervals.length; from++) {
      for (let to = from + 1; to <= part.intervals.length; to++) {
        const slice = part.intervals.slice(from, to);
        if (daysOf(slice) > maxDays) break;
        const value = excess(part, slice);
        if (value > keptExcess) {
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
  const ordered = [...parts].sort((a, b) => excess(b) - excess(a));
  for (const extending of [false, true]) {
    for (const part of ordered) {
      const sofar = used.get(part.season) ?? { camps: 0, days: 0 };
      const before = kept.get(part) ?? [];
      if (extending ? before.length === 0 || before.length === part.intervals.length : before.length > 0) continue;
      // The camps and days this part may hold, its own so far included.
      const campsLeft = limits.maxCampsPerSeason - sofar.camps + campsIn(daysOf(before));
      const maxDays = Math.min(
        (extending ? campsLeft : Math.min(1, campsLeft)) * limits.maxRunDays,
        limits.maxDaysPerSeason - sofar.days + daysOf(before)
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
 * Training camps (about double training, up to 7 days, 2 a season) are skipped
 * too, so the pace describes normal training rather than whichever event a
 * window caught:
 *
 * - on decimal days, a run of CAMP_MIN_RUN_DAYS+ days each over
 *   CAMP_GAIN_RATIO x the window's normal day;
 * - on whole-number days (isWholeNumberCapture), the stretch of 1-3-day steps
 *   with the most gain above a normal day, at over CAMP_GAIN_RATIO x its rate
 *   (coarseCampRuns). Until 2026-11-24 these were never judged, so a camp on
 *   squad-overview days stayed in the pace and the camp allowance was added on
 *   top: a 16-year-old read 94% for about 75%;
 * - either kind held to the game's limits (limitCamps, CampContext).
 *
 * No-training days are judged only on 1-day steps between two decimal entries.
 * Squad-overview and profile days store integers, so most normal training
 * days show no change. Skipping those as "no training" while still counting
 * the gain when the number ticked up read a pace ~1.8x too high (0.7 points a
 * day over 7 skills: 25 of 56 days looked flat). Steps longer than
 * COARSE_MAX_STEP_DAYS (gaps, occasional profile visits) are never judged and
 * are measured endpoint to endpoint. A window ending on a whole-number day only
 * loses the fraction at its end (under a point per trained skill), reading
 * slightly low.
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
    intervals.push({
      toDate: window[i].date,
      days,
      gains,
      total: skillNames.reduce((sum, skill) => sum + gains[skill], 0),
      judgeable:
        days === 1 && !isWholeNumberCapture(window[i - 1]) && !isWholeNumberCapture(window[i]),
      wholeNumber: isWholeNumberCapture(window[i - 1]) && isWholeNumberCapture(window[i]),
    });
  }

  // "Daily" below always means judgeable: a 1-day step between decimal entries.
  const isDaily = (interval: Interval<K>) => interval.judgeable;
  const isFlat = (interval: Interval<K>) => isDaily(interval) && Math.abs(interval.total) < 0.01;

  const skip = new Set<Interval<K>>();

  // Mostly flat means not being trained at all - keep those days, so the
  // pace reads low rather than measuring whatever few days are left.
  const flatDays = intervals.filter(isFlat).length;
  if (flatDays <= NOT_TRAINING_SHARE * spanDays) {
    intervals.filter(isFlat).forEach((interval) => skip.add(interval));
  }

  // Camps: runs well above this window's normal day - judged day by day on
  // decimal days, as a stretch on whole-number days - held to the game's
  // camp limits.
  const trainedSkill = (interval: Interval<K>) =>
    skillNames.reduce((top, skill) => (interval.gains[skill] > interval.gains[top] ? skill : top));
  const normal = intervals.filter((interval) => isDaily(interval) && !isFlat(interval));
  const candidates: CampRun<K>[] = [];
  const overall = normal.length > 0 ? medianOf(normal.map((interval) => interval.total)) : null;
  if (overall !== null) {
    const bySkill = new Map<K, number>();
    if (options.perSkillCampBaseline) {
      skillNames.forEach((skill) => {
        const days = normal.filter((interval) => trainedSkill(interval) === skill);
        if (days.length >= PER_SKILL_MIN_DAYS) bySkill.set(skill, medianOf(days.map((d) => d.total)));
      });
    }
    // Each skill's median includes its camp days too, which pulls it up - but
    // camps are at most 14 of 56 days, so the median stays a normal day.
    const baseOf = (interval: Interval<K>) => bySkill.get(trainedSkill(interval)) ?? overall;
    let run: Interval<K>[] = [];
    const closeRun = () => {
      if (run.length >= CAMP_MIN_RUN_DAYS) candidates.push({ intervals: run, baseOf });
      run = [];
    };
    for (const interval of intervals) {
      if (isDaily(interval) && interval.total > CAMP_GAIN_RATIO * baseOf(interval)) run.push(interval);
      else closeRun();
    }
    closeRun();
  }
  // Whole-number stretches: against the decimal days' normal day when the
  // window has a week of them, else against their own.
  const limits = campContext.limits ?? DEFAULT_CAMP_LIMITS;
  candidates.push(
    ...coarseCampRuns(intervals, skip, normal.length >= 7 ? overall : null, limits.maxCampsPerSeason * limits.maxRunDays)
  );

  let skippedCampDays = 0;
  for (const camp of limitCamps(candidates, limits, campContext.seasonOf)) {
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
  camps: {
    /**
     * Camp days a season at most: the game's limit, which caps both the camps
     * detected in a season and the allowance a projection adds back.
     */
    maxDaysPerSeason: number;
    /** The longest one camp can be (default DEFAULT_CAMP_LIMITS: 7). */
    maxRunDays?: number;
    /** Camps a season at most (default 2). */
    maxCampsPerSeason?: number;
    /** How far back the player's own camp record is read. */
    lookbackDays: number;
  };
  cleaning?: CleaningOptions;
  /** The game season of a date (CampContext.seasonOf); without it the window is one season. */
  seasonOf?: (isoDate: string) => number;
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
 *   `seasonOf` the season of each day.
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
  const campContext: CampContext = {
    limits: {
      maxRunDays: options.camps.maxRunDays ?? DEFAULT_CAMP_LIMITS.maxRunDays,
      maxCampsPerSeason: options.camps.maxCampsPerSeason ?? DEFAULT_CAMP_LIMITS.maxCampsPerSeason,
      maxDaysPerSeason: options.camps.maxDaysPerSeason,
    },
    seasonOf: options.seasonOf,
  };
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
