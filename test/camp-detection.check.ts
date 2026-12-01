/**
 * Assertions for camp detection (src/base/gainCleaning.ts): camps on
 * whole-number (squad-overview) days, the game's camp limits, and the
 * 2026-11 report it fixes. See test/README.md for how to run these.
 *
 * The report (todo 57): a 16.4-year-old hockey player, OR 484, read 94% OR
 * Pace and a projection of ~1,290 at 20. His October camp fell on
 * squad-overview days, which were never judged, so the camp stayed in the
 * pace and the 14-day allowance was added on top. The user's own arithmetic
 * from his November log (about 1.35 OR a day) gives ~590-620 at 17 and
 * ~1,000-1,150 at 20. All history here is synthetic.
 */

import {
  CampContext,
  CampLimits,
  DEFAULT_CAMP_LIMITS,
  SeasonClock,
  cleanedGains,
  seasonClock,
  seasonOfDate,
} from "@/base/gainCleaning";
import * as hockey from "@/sports/hockey/growthPace";
import * as basketball from "@/sports/basketball/growthModel";
import { HockeySkills } from "@/sports/hockey/classes/HockeyPlayer";

let failures = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    console.log("PASS", name);
  } catch (e) {
    failures++;
    console.log("FAIL", name, "-", (e as Error).message);
  }
};
const eq = (a: unknown, b: unknown, m = "") => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
};
const within = (v: number | null | undefined, lo: number, hi: number, m: string) => {
  if (v == null || v < lo || v > hi) throw new Error(`${m}: expected ${lo}-${hi}, got ${v}`);
};

const TODAY = Date.parse("2026-11-25T12:00:00Z");
Date.now = () => TODAY;
const iso = (daysAgo: number) => new Date(TODAY - daysAgo * 86_400_000).toISOString().slice(0, 10);

type Skill = keyof HockeySkills;
const SKILLS: Skill[] = ["goalie", "defence", "offence", "shooting", "passing", "technical", "aggression"];

/** A deterministic pseudo-random source, so "noise" is the same on every run. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

interface Synthetic {
  /** Days of history, ending today. */
  days: number;
  /** One trained skill a day, in this order, with its normal daily gain. */
  rotation: [Skill, number][];
  /** Days ago that are camp days (double gain, or campFactor). */
  camp?: (daysAgo: number) => boolean;
  campFactor?: number;
  /** Each day's gain as a multiple of normal, instead of `camp`. */
  factor?: (daysAgo: number) => number;
  /** Train every skill of `rotation` every day, not one a day. */
  everyDay?: boolean;
  /** Days ago kept as decimal training-progress days; the rest are whole-number squad-overview days. */
  decimal?: (daysAgo: number) => boolean;
  /** Days ago with no capture (the squad overview not opened). */
  missing?: (daysAgo: number) => boolean;
  /** Spread of each day's gain around normal, e.g. 0.2 for +-20%. */
  noise?: number;
  seed?: number;
  final?: HockeySkills;
}

/** A synthetic history walked back from today's skills, one trained skill a day. */
function synthetic(options: Synthetic) {
  const next = random(options.seed ?? 1);
  const skills = { ...(options.final ?? { goalie: 21, defence: 166, offence: 44, shooting: 44, passing: 84, technical: 42, aggression: 83 }) };
  const rows = [];
  for (let daysAgo = 0; daysAgo <= options.days; daysAgo++) {
    const date = iso(daysAgo);
    const decimal = options.decimal?.(daysAgo) ?? false;
    if (daysAgo === 0 || daysAgo === options.days || !options.missing?.(daysAgo)) {
      const stored = Object.fromEntries(
        SKILLS.map((skill) => [skill, decimal ? Math.round(skills[skill] * 100) / 100 : Math.floor(skills[skill])])
      ) as HockeySkills;
      rows.push({ id: `p:${date}`, playerId: "p", date, skills: stored, source: decimal ? "TrainingProgress" : "PlayersList", capturedAt: "" });
    }
    const spread = options.noise ? 1 + options.noise * (2 * next() - 1) : 1;
    const multiple = options.factor?.(daysAgo) ?? (options.camp?.(daysAgo) ? (options.campFactor ?? 2) : 1);
    const trained = options.everyDay ? options.rotation : [options.rotation[daysAgo % options.rotation.length]];
    for (const [skill, gain] of trained) skills[skill] -= gain * spread * multiple;
  }
  return rows.reverse();
}

// The user's November log: one skill a day, defence 1.6-1.7, passing 1.5-1.6,
// aggression 1.1-1.3, technical 0.82-0.87.
const HIS_ROTATION: [Skill, number][] = [["defence", 1.65], ["passing", 1.55], ["aggression", 1.2], ["technical", 0.85]];
const between = (from: number, to: number) => (daysAgo: number) => daysAgo >= from && daysAgo <= to;

const HOCKEY: CampLimits = { maxRunDays: 7, maxCampsPerSeason: 2, maxDaysPerSeason: 14 };
const BASKETBALL: CampLimits = { maxRunDays: 5, maxCampsPerSeason: 2, maxDaysPerSeason: 10 };
/** The season clock of a season that began `daysAgo` days ago (that day is its day 1). */
const seasonStart = (daysAgo: number, daysPerSeason = 112): SeasonClock => ({
  today: iso(0),
  seasonDay: daysAgo + 1,
  daysPerSeason,
});
const cleaned = (rows: ReturnType<typeof synthetic>, context: CampContext) =>
  cleanedGains(rows, SKILLS, 56, {}, context);
const skipped = (rows: ReturnType<typeof synthetic>, context: CampContext) => cleaned(rows, context).skippedCampDays;

// --- The reported player ------------------------------------------------------------

// Decimal days to Oct 1, then whole-number days (each third day not captured),
// with the October camp: two back-to-back camps either side of the Oct 12 season start.
const EXACT_AGE = 16 + 45 / 112;
const reported = synthetic({
  days: 83,
  rotation: HIS_ROTATION,
  camp: between(40, 53),
  decimal: (daysAgo) => iso(daysAgo) <= "2026-10-01",
  missing: (daysAgo) => daysAgo % 3 === 1,
});

check("the reported player: OR pace reads his normal days, not the October camp", () => {
  const pace = hockey.measureOrPace(reported, EXACT_AGE)!;
  within(pace.skippedCampDays, 10, 14, "camp days skipped");
  within(pace.pace, 0.68, 0.78, "OR pace");
});

check("the reported player: OR ~590-620 at 17 and ~1,000-1,150 at 20, as the user works it out", () => {
  const points = hockey.orProjectionPoints(484, EXACT_AGE, hockey.measureOrPace(reported, EXACT_AGE), 21);
  const at = (age: number) => points.find((point) => point.x === age)?.y;
  within(at(17), 580, 625, "17");
  within(at(20), 1000, 1150, "20");
});

check("the reported player: the Report's skill pace and @25 skip the camp too", () => {
  const pace = hockey.measureGrowthPace(reported, EXACT_AGE, "D")!;
  within(pace.skippedCampDays, 10, 14, "camp days skipped");
  within(pace.pace, 0.65, 0.8, "skill pace");
  const final = reported[reported.length - 1].skills;
  within(hockey.projectOverallRating(final, EXACT_AGE, pace, 25), 1600, 1900, "OR @25");
});

// --- Camps on whole-number days -----------------------------------------------------
// A whole-number stretch is judged as a whole, so its edges can be a day or two
// off: the floors lag, and part of a camp's gain shows on the next capture.

const WHOLE = { days: 56, rotation: HIS_ROTATION, missing: (daysAgo: number) => daysAgo % 4 === 2 };

check("whole-number days: a 7-day camp is found and skipped", () => {
  const rows = synthetic({ ...WHOLE, camp: between(20, 26) });
  within(skipped(rows, { limits: HOCKEY, season: seasonStart(40) }), 6, 9, "camp days");
});

check("whole-number noise is not a camp: +-20% daily gains (his log varies ~5%), gaps, many seeds", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rows = synthetic({ ...WHOLE, noise: 0.2, seed, missing: (d) => (d + seed) % 3 === 0 });
    eq(skipped(rows, { limits: HOCKEY }), 0, `seed ${seed}`);
  }
});

check("whole-number noise is not a camp: a slow trainer's +1 ticks", () => {
  const slow: [Skill, number][] = [["defence", 0.35], ["passing", 0.3], ["aggression", 0.25], ["technical", 0.2]];
  for (let seed = 1; seed <= 40; seed++) {
    const rows = synthetic({ days: 56, rotation: slow, noise: 0.3, seed, missing: (d) => (d * seed) % 5 === 1 });
    eq(skipped(rows, { limits: HOCKEY }), 0, `seed ${seed}`);
  }
});

check("whole-number days: no gain for a week is no training, not a slow normal rate", () => {
  // Injured for 3 weeks, then back at his normal rate: no camp.
  const rows = synthetic({ ...WHOLE, rotation: HIS_ROTATION.map(([skill, gain]) => [skill, gain]) as [Skill, number][] });
  const injured = rows.map((row, i) => (i > 10 && i < 32 ? { ...row, skills: rows[10].skills } : row));
  const shifted = injured.map((row, i) =>
    i >= 32
      ? { ...row, skills: Object.fromEntries(SKILLS.map((k) => [k, Math.floor(row.skills[k] - (rows[31].skills[k] - rows[10].skills[k]))])) as HockeySkills }
      : row
  );
  eq(skipped(shifted, { limits: HOCKEY }), 0);
});

check("whole-number days: two 7-day camps at 1.8x in one window are both found", () => {
  // The rate outside one camp would include the other; the normal rate leaves both out.
  const rows = synthetic({ ...WHOLE, camp: (d) => between(8, 14)(d) || between(36, 42)(d), campFactor: 1.8 });
  within(skipped(rows, { limits: HOCKEY, season: seasonStart(50) }), 11, 16, "both camps");
});

check("a camp across the change from decimal to whole-number days is one camp", () => {
  // 3 decimal camp days, then 4 on whole-number days (21-27 days ago; decimal up to 24 days ago).
  const decimalTo = (from: number) => (daysAgo: number) => daysAgo >= from;
  const threeFour = synthetic({ ...WHOLE, missing: undefined, decimal: decimalTo(25), camp: (d) => between(21, 27)(d) || between(5, 11)(d) });
  within(skipped(threeFour, { limits: HOCKEY, season: seasonStart(50) }), 12, 15, "3 + 4 and a second 7-day camp: two camps");
  // A 7-day camp split 4 / 3 is one run, not two camps: with another 7-day
  // camp in the season, both stand (two short runs and the camp would be three).
  const fourFour = synthetic({
    ...WHOLE,
    missing: undefined,
    decimal: decimalTo(26),
    camp: (d) => between(23, 29)(d) || between(5, 11)(d),
  });
  within(skipped(fourFour, { limits: HOCKEY, season: seasonStart(50) }), 12, 15, "4 + 3 and a second camp");
  // An 8-day camp split 4 / 4 is one run of 8 (7 + 1), found across the change.
  const eight = synthetic({ ...WHOLE, missing: undefined, decimal: decimalTo(26), camp: between(22, 29) });
  within(skipped(eight, { limits: HOCKEY, season: seasonStart(50) }), 6, 9, "4 + 4");
});

check("whole-number days: a flat stretch is no training, a slow trainer's quiet days are not", () => {
  // 12 days with no change at all (injured), at his normal rate otherwise.
  const injured = cleaned(synthetic({ ...WHOLE, factor: (d) => (between(30, 41)(d) ? 0 : 1) }), { limits: HOCKEY });
  within(injured.skippedNoTrainingDays, 10, 13, "the injury skipped");
  const slow: [Skill, number][] = [["defence", 0.35], ["passing", 0.3], ["aggression", 0.25], ["technical", 0.2]];
  for (let seed = 1; seed <= 40; seed++) {
    const rows = synthetic({ days: 56, rotation: slow, noise: 0.3, seed, missing: (d) => (d * seed) % 5 === 1 });
    eq(cleaned(rows, { limits: HOCKEY }).skippedNoTrainingDays, 0, `slow trainer, seed ${seed}`);
  }
});

// --- The game's camp limits ---------------------------------------------------------
// On decimal days at an even daily gain, so detection is exact and only the
// limits decide.

const DECIMAL = { days: 56, rotation: [["defence", 1.4]] as [Skill, number][], decimal: () => true };

check("limits: a 7-day camp stands", () => {
  eq(skipped(synthetic({ ...DECIMAL, camp: between(20, 26) }), { limits: HOCKEY, season: seasonStart(50) }), 7);
});

check("limits: an 8-day run is two camps (7 + 1) alone in its season, capped to 7 after a camp", () => {
  const alone = synthetic({ ...DECIMAL, camp: between(20, 27) });
  eq(skipped(alone, { limits: HOCKEY, season: seasonStart(50) }), 8, "alone");
  const afterCamp = synthetic({ ...DECIMAL, camp: (d) => between(5, 11)(d) || between(25, 32)(d) });
  eq(skipped(afterCamp, { limits: HOCKEY, season: seasonStart(50) }), 14, "7 + 7 of the 8");
});

check("limits: a third camp in one season is dropped, not when a season start divides them", () => {
  const three = synthetic({ ...DECIMAL, camp: (d) => between(5, 9)(d) || between(20, 24)(d) || between(35, 39)(d) });
  eq(skipped(three, { limits: HOCKEY, season: seasonStart(55) }), 10, "two of three");
  eq(skipped(three, { limits: HOCKEY, season: seasonStart(15) }), 15, "split by a season start");
});

check("limits: 14 back-to-back days are two camps; 16 keep 14", () => {
  eq(skipped(synthetic({ ...DECIMAL, camp: between(20, 33) }), { limits: HOCKEY, season: seasonStart(50) }), 14);
  eq(skipped(synthetic({ ...DECIMAL, camp: between(20, 35) }), { limits: HOCKEY, season: seasonStart(50) }), 14);
});

check("limits: a stretch cut down to fit must still be a camp", () => {
  // 10 days a season: after a 7-day camp, 3 days are left - too few for a camp.
  const rows = synthetic({ ...DECIMAL, camp: (d) => between(5, 11)(d) || between(25, 30)(d) });
  eq(skipped(rows, { limits: { maxRunDays: 7, maxCampsPerSeason: 2, maxDaysPerSeason: 10 }, season: seasonStart(50) }), 7);
});

check("decimal days: a camp day just under the line between strong days stays in the run", () => {
  // 14 camp days; two of them reach only 1.55x the normal day (97% of the 1.6x line).
  const borderline = (d: number) => (d === 24 || d === 30 ? 1.55 : between(20, 33)(d) ? 2 : 1);
  eq(skipped(synthetic({ ...DECIMAL, factor: borderline }), { limits: HOCKEY, season: seasonStart(50) }), 14);
  // A day at 1.2x is a break: two runs of 6 and 7 (within the season's 2 camps, 13 days).
  const broken = (d: number) => (d === 26 ? 1.2 : between(20, 33)(d) ? 2 : 1);
  eq(skipped(synthetic({ ...DECIMAL, factor: broken }), { limits: HOCKEY, season: seasonStart(50) }), 13);
});

check("seasons from whole days: today's season day and date, whatever the time of day", () => {
  const clock = seasonClock(16 + 42 / 112, 112);
  eq([clock.today, clock.seasonDay], [iso(0), 42]);
  eq([seasonOfDate(clock, iso(41)), seasonOfDate(clock, iso(42))], [0, -1], "day 1 is 41 days ago");
  const morning = new Date(2026, 10, 25, 0, 30).getTime();
  const evening = new Date(2026, 10, 25, 23, 30).getTime();
  eq(seasonClock(16.375, 112, morning), seasonClock(16.375, 112, evening), "00:30 and 23:30");
  eq(seasonClock(17, 112).seasonDay, 112, "the last day of a season");
});

check("whole to decimal: a normal 4-day stretch after the switch, 7 skills changing, is not a camp", () => {
  // The last whole-number day floors 7 skills, so the stretch into decimal days
  // reads up to ~6 points high; every fraction from .0 to .9 at the switch.
  const all: [Skill, number][] = SKILLS.map((skill) => [skill, 0.2]);
  for (let shift = 0; shift < 10; shift++) {
    const final = Object.fromEntries(SKILLS.map((skill) => [skill, 100 + shift / 10])) as HockeySkills;
    const rows = synthetic({ days: 30, rotation: all, everyDay: true, final, decimal: (d) => d < 10 });
    eq(skipped(rows, { limits: HOCKEY }), 0, `fraction .${shift}`);
  }
});

check("decimal days alone keep the day-by-day rule, gaps and all", () => {
  // Every other day captured (2-day decimal steps), 8 days at 1.55x: under the
  // 1.6x day line, over the 1.5x stretch line. Not a camp on decimal days.
  const rows = synthetic({ ...DECIMAL, missing: (d) => d % 2 === 1, factor: (d) => (between(20, 27)(d) ? 1.55 : 1) });
  eq(skipped(rows, { limits: HOCKEY }), 0);
});

check("the normal rate from 3 blocks is the middle one, not their pool", () => {
  // 12 whole-number days in three 4-day blocks; the middle block is a camp.
  const rows = synthetic({ days: 12, rotation: [["defence", 1.4]], camp: between(4, 7) });
  eq(skipped(rows, { limits: HOCKEY }), 4);
});

check("a 1-day sliver of a camp across a season start is dropped, and doesn't use the new season's camp", () => {
  // A 7-day camp 36-30 days ago, the season starting 30 days ago; a 9-day run later that season.
  const rows = synthetic({ ...DECIMAL, camp: (d) => between(30, 36)(d) || between(6, 14)(d) });
  eq(skipped(rows, { limits: HOCKEY, season: seasonStart(30) }), 6 + 9);
});

check("an injury reads the same whatever the capture mix", () => {
  // 10 days without training, 41-32 days ago: all on whole-number days, or the
  // first 6 on decimal days and the rest after the switch to whole numbers.
  const injury = (d: number) => (between(32, 41)(d) ? 0 : 1);
  const whole = cleaned(synthetic({ ...WHOLE, missing: undefined, factor: injury }), { limits: HOCKEY });
  const mixed = cleaned(synthetic({ ...WHOLE, missing: undefined, factor: injury, decimal: (d) => d >= 36 }), { limits: HOCKEY });
  within(whole.skippedNoTrainingDays, 9, 11, "whole numbers");
  within(mixed.skippedNoTrainingDays, whole.skippedNoTrainingDays - 1, whole.skippedNoTrainingDays + 1, "decimal, then whole");
});

check("limits, basketball (2 x 5 days): a 6-day run after a 5-day camp keeps 5; 12 days keep 10", () => {
  const afterCamp = synthetic({ ...DECIMAL, camp: (d) => between(5, 9)(d) || between(25, 30)(d) });
  eq(skipped(afterCamp, { limits: BASKETBALL, season: seasonStart(50) }), 10, "5 + 5 of the 6");
  eq(skipped(synthetic({ ...DECIMAL, camp: between(20, 31) }), { limits: BASKETBALL, season: seasonStart(50) }), 10);
  eq(basketball.CAMP_LIMITS, BASKETBALL, "basketball's limits, and its allowance");
  eq(DEFAULT_CAMP_LIMITS, HOCKEY, "hockey's and soccer's");
  eq(hockey.hockeyGrowthConfig.camps.maxDaysPerSeason, 14, "hockey's allowance: 2 x 7");
});

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILURE(S)`);
if (failures > 0) process.exitCode = 1;
