/**
 * Assertions for growthPace.ts - see test/README.md for how to run these.
 *
 * Two groups matter most:
 *
 * - The catch-up and non-bottleneck cases. Base rating is the position's
 *   bottleneck skill over its weight, so rating movement misreports training
 *   whenever the main skills are unbalanced - the reason pace is measured in
 *   skill points. A 15-year-old catching up defence read 97% by rating.
 * - "A balanced on-curve player at 100% lands on the curve": what makes the
 *   Proj column and the chart's dashed line mean what they say.
 */

import {
  GrowthPace,
  PACE_MIN_SPAN_DAYS,
  PACE_PROVISIONAL_MIN_DAYS,
  PACE_WINDOW_DAYS,
  POTENTIAL_AGE,
  hockeyGrowthConfig,
  expectedSeasonGain as hockeyExpectedSeasonGain,
  topExpAt as hockeyTopExpAt,
  agePaceFactor as hockeyAgePaceFactor,
  adjustedCurveGainBetween as hockeyAdjustedCurveGainBetween,
  measureGrowthPace as hockeyMeasureGrowthPace,
  JUNIOR_RATE_FACTORS as HOCKEY_JUNIOR_RATE_FACTORS,
  uncorrectedSeasonGain as hockeyUncorrectedSeasonGain,
} from "@/sports/hockey/growthPace";
import { createGrowthModel } from "@/base/growthModel";
import { relativeSkillReference } from "@/sports/hockey/relativeSkillReference";
import { smoothedSeasonGains } from "@/base/relativeSkillFit";
import { HockeySkills } from "@/sports/hockey/classes/HockeyPlayer";
import { SkillHistoryEntry } from "@/types/SkillHistory";

/**
 * The model's mechanics are checked against a fixed table, factors and XP
 * shares: hockey's hand-written table and the constants measured against it
 * until 4.1.0, which every hand-worked number below was derived from. Hockey
 * itself now runs on the top-5% line (src/sports/hockey/relativeSkillReference.ts);
 * the last checks below cover that wiring.
 */
const FIXTURE_TABLE = [
  { age: 15, skill: 120, exp: 0 },
  { age: 16, skill: 240, exp: 9 },
  { age: 17, skill: 346, exp: 19 },
  { age: 18, skill: 450, exp: 28 },
  { age: 19, skill: 551, exp: 39 },
  { age: 20, skill: 649, exp: 51 },
  { age: 21, skill: 746, exp: 63 },
  { age: 22, skill: 841, exp: 74 },
  { age: 23, skill: 938, exp: 88 },
  { age: 24, skill: 1016, exp: 102 },
  { age: 25, skill: 1093, exp: 116 },
  { age: 26, skill: 1171, exp: 130 },
  { age: 27, skill: 1248, exp: 146 },
  { age: 28, skill: 1306, exp: 162 },
  { age: 29, skill: 1365, exp: 178 },
  { age: 30, skill: 1423, exp: 195 },
  { age: 31, skill: 1461, exp: 213 },
  { age: 32, skill: 1500, exp: 232 },
  { age: 33, skill: 1538, exp: 250 },
  { age: 34, skill: 1577, exp: 269 },
  { age: 35, skill: 1596, exp: 287 },
  { age: 36, skill: 1573, exp: 306 },
  { age: 37, skill: 1542, exp: 324 },
  { age: 38, skill: 1506, exp: 343 },
  { age: 39, skill: 1456, exp: 361 },
  { age: 40, skill: 1400, exp: 380 },
  { age: 41, skill: 1335, exp: 398 },
  { age: 42, skill: 1260, exp: 417 },
  { age: 43, skill: 1175, exp: 435 },
  { age: 44, skill: 1080, exp: 454 },
  { age: 45, skill: 975, exp: 472 },
];
const {
  adjustedCurveGainBetween,
  agePaceFactor,
  curveGainBetween,
  dateAtAge,
  entryNearestDate,
  expectedSeasonGain,
  measureGrowthPace,
  overallFromSkills,
  projectOverallRating,
  projectPositionRating,
  projectExperience,
  projectPotential,
  topExpAt,
  projectionPoints,
  solveBalancedRating,
} = createGrowthModel({
  ...hockeyGrowthConfig,
  growthTable: FIXTURE_TABLE,
  // The fixture's own slope, as before smoothing, and no junior correction.
  referenceSlopeOverrides: undefined,
  juniorRateFactors: undefined,
  agePaceFactors: [
    { fromAge: 0, factor: 1.0 },
    { fromAge: 22, factor: 0.95 },
    { fromAge: 25, factor: 0.67 },
    { fromAge: 28, factor: 0.49 },
  ],
  xpShares: [
    { fromAge: 0, share: 0.45 },
    { fromAge: 22, share: 0.63 },
  ],
});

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
  if (a !== b) throw new Error(`${m} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
};

const near = (a: number | null | undefined, b: number, m = "", tolerance = 1e-6) => {
  if (a === null || a === undefined || Math.abs(a - b) > tolerance) {
    throw new Error(`${m} expected ~${b}, got ${a}`);
  }
};

// Dates relative to today: historyEntryAge() measures back from Date.now().
const daysAgo = (days: number) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
};

const skills = (s: Partial<HockeySkills>): HockeySkills => ({
  goalie: 0,
  defence: 0,
  offence: 0,
  shooting: 0,
  passing: 0,
  technical: 0,
  aggression: 0,
  ...s,
});

/** A defender's day: D rates as min(defence, passing / 0.5, aggression / 0.5). */
const dDay = (ago: number, defence: number, passing: number, aggression: number) => ({
  id: `1:${daysAgo(ago)}`,
  playerId: "1",
  date: daysAgo(ago),
  skills: skills({ defence, passing, aggression }),
  capturedAt: "2026-09-25T00:00:00.000Z",
});

/** A day with an overall rating but no skills - an unscouted profile visit. */
const ratingOnly = (ago: number): SkillHistoryEntry => ({
  id: `1:${daysAgo(ago)}`,
  playerId: "1",
  date: daysAgo(ago),
  overallRating: 999,
  capturedAt: "2026-09-25T00:00:00.000Z",
});

/** A pace to project from, without having to build a history for it. */
const paceOf = (
  position: string,
  pace: number,
  expectedPerSeason: number,
  rates: Partial<HockeySkills> = {},
  midAge = 18,
  campDaysPerSeason = 0
): GrowthPace => ({
  position,
  pointsPerSeason: 0,
  basePerSeason: pace * expectedPerSeason,
  bonusPerSeason: 0,
  gainPerSeason: pace * expectedPerSeason,
  ratingMovedPerSeason: 0,
  skillRates: skills(rates),
  expectedPerSeason,
  pace,
  // Projections spend main-skill points from basePace; with no bonus growth
  // the two are the same.
  basePace: pace,
  midAge,
  fromDate: daysAgo(20),
  toDate: daysAgo(0),
  spanDays: 20,
  measuredDays: 20,
  skippedNoTrainingDays: 0,
  skippedCampDays: 0,
  provisional: false,
  campDaysPerSeason,
  campDaysAssumed: false,
});

check("expected gain is the slope of the year the age falls in", () => {
  eq(expectedSeasonGain(18), 101, "18 -> 19");
  eq(expectedSeasonGain(18.99), 101, "still 18 -> 19");
  eq(expectedSeasonGain(17.99), 104, "17 -> 18");
});

check("expected gain is null from 35 on and outside the table", () => {
  eq(expectedSeasonGain(35), null, "35");
  eq(expectedSeasonGain(40), null, "40");
  eq(expectedSeasonGain(14), null, "14");
  eq(expectedSeasonGain(NaN), null, "NaN");
});

check("curve gain walks the table year by year and stops at 35", () => {
  near(curveGainBetween(18, 25), 1093 - 450, "whole ages");
  near(curveGainBetween(18.5, 19), 50.5, "part of a year");
  near(curveGainBetween(30, 40), 1596 - 1423, "capped at 35");
});

check("age factors: 1.00 up to 21, then 0.95, 0.67, 0.49", () => {
  eq(agePaceFactor(15), 1, "15");
  eq(agePaceFactor(21.99), 1, "21.99");
  eq(agePaceFactor(22), 0.95, "22");
  eq(agePaceFactor(24.99), 0.95, "24.99");
  eq(agePaceFactor(25), 0.67, "25");
  eq(agePaceFactor(28), 0.49, "28");
});

check("the age-adjusted curve weights each year by its factor", () => {
  // 18 -> 22 at 1.00 (101 + 98 + 97 + 95), then 22 -> 25 at 0.95 (97 + 78 + 77).
  near(adjustedCurveGainBetween(18, 25), 391 + 0.95 * 252);
  near(adjustedCurveGainBetween(18, 21), curveGainBetween(18, 21), "all at 1.00 before 22");
});

// --- Measuring pace ---------------------------------------------------------

check("balanced training: pace from points matches rating movement", () => {
  // +20 def, +10 pas, +10 agg over 40 days: base 400 -> 420.
  const result = measureGrowthPace([dDay(40, 400, 200, 200), dDay(0, 420, 210, 210)], 18.5, "D")!;
  near(result.pointsPerSeason, (40 / 40) * 112, "points");
  near(result.gainPerSeason, (20 / 40) * 112, "rating when balanced");
  near(result.ratingMovedPerSeason, result.basePerSeason, "rating moved the same");
  eq(result.expectedPerSeason, 101, "expected at midpoint age ~18.4");
  near(result.pace, result.gainPerSeason / 101, "pace");
  // A defender's bonus skills (shooting, technical, offence) didn't move.
  near(result.bonusPerSeason, 0, "no bonus growth");
  near(result.pace, result.basePace, "so pace is the base pace");
});

check("catch-up: a bottleneck being filled doesn't inflate pace", () => {
  // Modelled on a real 15-year-old: nearly all points into defence, the
  // bottleneck. Base 90 -> 119, but only 30.5 points went in.
  const result = measureGrowthPace([dDay(28, 90, 60, 60), dDay(0, 119, 61, 60.5)], 15.5, "D")!;
  near(result.ratingMovedPerSeason, (29 / 28) * 112, "rating moved ~1:1 with points");
  near(result.basePerSeason, (30.5 / 2 / 28) * 112, "pace counts 2 points per rating");
  eq(result.basePerSeason < 0.6 * result.ratingMovedPerSeason, true, "about half");
});

check("non-bottleneck: points into a surplus skill still count", () => {
  // Passing and aggression are the bottleneck (40 / 0.5 = 80); defence isn't.
  const result = measureGrowthPace([dDay(40, 100, 40, 40), dDay(0, 120, 40, 40)], 18.5, "D")!;
  near(result.ratingMovedPerSeason, 0, "rating flat");
  near(result.basePerSeason, (20 / 2 / 40) * 112, "pace still > 0");
});

/** A winger's day: W rates as min(offence, technical / 0.5, aggression / 0.5), bonus 0.45 x shooting. */
const wDay = (ago: number, offence: number, technical: number, aggression: number, shooting: number) => ({
  id: `1:${daysAgo(ago)}`,
  playerId: "1",
  date: daysAgo(ago),
  skills: skills({ offence, technical, aggression, shooting }),
  capturedAt: "2026-09-25T00:00:00.000Z",
});

// The top-player curve's skill is the position rating WITH bonus, so pace must
// count bonus growth - a base-only pace read every winger and centre low.
check("bonus growth counts: a winger training shooting", () => {
  // Base 400 -> 420 balanced (+40 points), shooting +20: 0.45 x 20 of bonus.
  const result = measureGrowthPace(
    [wDay(40, 400, 200, 200, 100), wDay(0, 420, 210, 210, 120)],
    18.5,
    "W"
  )!;
  near(result.basePerSeason, (20 / 40) * 112, "base");
  near(result.bonusPerSeason, 0.45 * (20 / 40) * 112, "bonus from shooting");
  near(result.gainPerSeason, result.basePerSeason + result.bonusPerSeason, "gain = base + bonus");
  near(result.pace! - result.basePace!, result.bonusPerSeason / 101, "pace adds the bonus");
});

check("a capped bonus can only grow with the base", () => {
  // Shooting 400 -> 0.45 x 400 = 180, far over the 0.6 x base cap: more
  // shooting buys nothing, so bonus growth is 0.6 x base growth.
  const result = measureGrowthPace(
    [wDay(40, 90, 45, 45, 380), wDay(0, 100, 50, 50, 400)],
    18.5,
    "W"
  )!;
  near(result.bonusPerSeason, 0.6 * result.basePerSeason, "capped");
});

check("no pace below the provisional minimum", () => {
  eq(
    measureGrowthPace(
      [dDay(PACE_PROVISIONAL_MIN_DAYS - 1, 400, 200, 200), dDay(0, 420, 210, 210)],
      18.5,
      "D"
    ),
    null
  );
});

check("between the two minimums the pace is provisional", () => {
  const result = measureGrowthPace(
    [dDay(PACE_MIN_SPAN_DAYS - 1, 400, 200, 200), dDay(0, 420, 210, 210)],
    18.5,
    "D"
  )!;
  eq(result.provisional, true, "provisional");
  eq(result.measuredDays, PACE_MIN_SPAN_DAYS - 1, "days");
  eq(measureGrowthPace([dDay(40, 400, 200, 200), dDay(0, 420, 210, 210)], 18.5, "D")!.provisional, false, "40 days is full");
});

// --- Day by day: no-training days and camps ---------------------------------

/**
 * A defender trained day by day: each value in `base` is that day's base gain
 * (defence +g, passing and aggression +g/2 - balanced, so base rises by g).
 * `shooting` adds shooting gains on given day indexes. Ends today.
 */
const dailyD = (base: number[], shooting: Record<number, number> = {}) => {
  let def = 400, pas = 200, agg = 200, sho = 50;
  const entries = [dDayWithShooting(base.length, def, pas, agg, sho)];
  base.forEach((g, i) => {
    def += g; pas += g / 2; agg += g / 2; sho += shooting[i] ?? 0;
    entries.push(dDayWithShooting(base.length - i - 1, def, pas, agg, sho));
  });
  return entries;
};
const dDayWithShooting = (ago: number, d: number, p: number, a: number, s: number) => ({
  ...dDay(ago, d, p, a),
  skills: skills({ defence: d, passing: p, aggression: a, shooting: s }),
});
const ones = (n: number) => new Array(n).fill(1);

check("a single no-training day is skipped", () => {
  const days = ones(30);
  days[10] = 0;
  const result = measureGrowthPace(dailyD(days), 18.5, "D")!;
  eq(result.skippedNoTrainingDays, 1, "skipped");
  eq(result.measuredDays, 29, "measured");
  near(result.basePerSeason, 112, "a full day's rate, not diluted");
});

check("a day that only trained other skills is kept", () => {
  // Main skills flat, but shooting grew: training went elsewhere, not absent.
  const days = ones(30);
  days[10] = 0;
  const result = measureGrowthPace(dailyD(days, { 10: 2 }), 18.5, "D")!;
  eq(result.skippedNoTrainingDays, 0, "not a no-training day");
  eq(result.measuredDays, 30, "measured");
});

check("mostly no training: nothing skipped, pace reads low", () => {
  // 20 of 30 days flat - the player isn't being trained, not injured.
  const days = ones(30).map((g, i) => (i % 3 === 0 ? g : 0));
  const result = measureGrowthPace(dailyD(days), 18.5, "D")!;
  eq(result.skippedNoTrainingDays, 0, "kept");
  eq(result.measuredDays, 30, "measured");
  near(result.basePerSeason, (10 / 30) * 112, "the real, low rate");
});

check("a training camp (5 days at double) is skipped", () => {
  const days = ones(40);
  [20, 21, 22, 23, 24].forEach((i) => (days[i] = 2));
  const result = measureGrowthPace(dailyD(days), 18.5, "D")!;
  eq(result.skippedCampDays, 5, "camp days");
  eq(result.measuredDays, 35, "measured");
  near(result.basePerSeason, 112, "normal training rate");
});

check("three good days in a row are not a camp", () => {
  const days = ones(40);
  [20, 21, 22].forEach((i) => (days[i] = 2));
  const result = measureGrowthPace(dailyD(days), 18.5, "D")!;
  eq(result.skippedCampDays, 0, "kept");
  eq(result.measuredDays, 40, "measured");
});

// --- Camp allowance -------------------------------------------------------------
// The game allows up to 14 camp days per player per season, until 22 here.
// Pace skips camps; projections add the player's own camp days back.

check("a player's camp days are read from his last season", () => {
  const withCamp = (length: number) => {
    const days = ones(120);
    for (let i = 50; i < 50 + length; i++) days[i] = 2;
    return measureGrowthPace(dailyD(days), 18.5, "D")!;
  };
  eq(withCamp(14).campDaysPerSeason, 14, "full camp");
  eq(withCamp(14).campDaysAssumed, false, "from history");
  eq(withCamp(5).campDaysPerSeason, 5, "short camp");
  eq(measureGrowthPace(dailyD(ones(120)), 18.5, "D")!.campDaysPerSeason, 0, "no camp");
});

check("without a season of history the full allowance is assumed", () => {
  const result = measureGrowthPace(dailyD(ones(60)), 15.5, "D")!;
  eq(result.campDaysPerSeason, 14, "assumed 14");
  eq(result.campDaysAssumed, true, "flagged");
});

check("camps add to every year before 22, and nothing after", () => {
  near(adjustedCurveGainBetween(18, 25, 14), 391 * (1 + 14 / 112) + 0.95 * 252, "18 -> 25");
  near(adjustedCurveGainBetween(22, 25, 14), adjustedCurveGainBetween(22, 25), "none from 22");
});

check("the projection includes the camp allowance", () => {
  const onCurve = skills({ defence: 450, passing: 225, aggression: 225 });
  eq(
    projectPositionRating(onCurve, 18, paceOf("D", 1, 101, {}, 18, 14), 25),
    Math.round(450 + 391 * (1 + 14 / 112) + 0.95 * 252)
  );
});

check("gaps in the history are kept, not judged", () => {
  // A 20-day gap, then 20 daily days: the gap can't be classified, so it counts.
  const daily = dailyD(ones(20));
  const result = measureGrowthPace([dDay(40, 380, 190, 190), ...daily], 18.5, "D")!;
  eq(result.measuredDays, 40, "measured");
  eq(result.skippedNoTrainingDays + result.skippedCampDays, 0, "nothing skipped");
});

check("no pace from a single usable day", () => {
  eq(measureGrowthPace([dDay(0, 420, 210, 210)], 18.5, "D"), null);
});

check("no pace for an unknown position", () => {
  eq(measureGrowthPace([dDay(40, 400, 200, 200), dDay(0, 420, 210, 210)], 18.5, "?"), null);
});

check("days without skills are ignored, not read as zero", () => {
  const result = measureGrowthPace(
    [dDay(40, 400, 200, 200), dDay(5, 420, 210, 210), ratingOnly(0)],
    18.5,
    "D"
  )!;
  eq(result.toDate, daysAgo(5), "window ends at the last day with skills");
  eq(result.fromDate, daysAgo(40), "from");
});

check("the window anchors on the latest day, not on the oldest", () => {
  const result = measureGrowthPace(
    [dDay(100, 300, 150, 150), dDay(40, 400, 200, 200), dDay(0, 420, 210, 210)],
    18.5,
    "D"
  )!;
  eq(result.fromDate, daysAgo(40), "oldest day in window");
  eq(PACE_WINDOW_DAYS >= 40 && PACE_WINDOW_DAYS < 100, true, "test assumes a 40-99 day window");
});

check("a stale player still gets a pace for the period they were seen", () => {
  const result = measureGrowthPace([dDay(120, 400, 200, 200), dDay(80, 420, 210, 210)], 18.5, "D")!;
  eq(result.toDate, daysAgo(80), "as-of date is the sighting, not today");
});

check("pace is null (with a raw rate) once the curve stops growing", () => {
  const result = measureGrowthPace([dDay(40, 400, 200, 200), dDay(0, 420, 210, 210)], 36, "D")!;
  eq(result.pace, null, "pace");
  eq(result.expectedPerSeason, null, "expected");
  eq(result.gainPerSeason > 0, true, "raw rate still reported");
  eq(result.basePace, null, "base pace too");
});

// --- Spending points --------------------------------------------------------

check("balanced skills: every rating point costs the weights' sum", () => {
  near(solveBalancedRating(skills({ defence: 450, passing: 225, aggression: 225 }), "D", 2 * 643), 1093);
});

check("the bottleneck is filled first, at its own rate", () => {
  // Passing is the bottleneck (50 / 0.5 = 100); the others sit at 200. Each
  // passing point is worth 2 rating points until it catches up.
  near(solveBalancedRating(skills({ defence: 200, passing: 50, aggression: 100 }), "D", 20), 140);
});

check("surplus skill counts as already paid for", () => {
  // Passing is ahead (80 / 0.5 = 160), so up to 160 only defence and aggression
  // cost anything: 1.5 points per rating point.
  near(
    solveBalancedRating(skills({ defence: 100, passing: 80, aggression: 50 }), "D", 10),
    100 + 10 / 1.5
  );
});

// --- Projecting ---------------------------------------------------------------

// The invariants the @25 columns and chart line rest on.
check("before 22 a balanced on-curve player at 100% stays on the curve", () => {
  const onCurve = skills({ defence: 450, passing: 225, aggression: 225 });
  eq(projectPositionRating(onCurve, 18, paceOf("D", 1, 101), 21), 746);
});

check("from 22 the projection follows the age-adjusted curve", () => {
  // 1093 on the plain curve; this team's players slow to 0.95 from 22.
  const onCurve = skills({ defence: 450, passing: 225, aggression: 225 });
  eq(projectPositionRating(onCurve, 18, paceOf("D", 1, 101), 25), Math.round(450 + 391 + 0.95 * 252));
});

check("a pace measured at an older age is read against that age's factor", () => {
  // 95% at 23 is a 1.00 pace for a 23-year-old here, so an on-curve player
  // keeps to the age-adjusted curve: 938 + (78 + 77) * 0.95.
  const onCurve = skills({ defence: 938, passing: 469, aggression: 469 });
  eq(
    projectPositionRating(onCurve, 23, paceOf("D", 0.95, 78, {}, 23), 25),
    Math.round(938 + 0.95 * 155)
  );
});

check("a 60% pace buys 60% of the curve's gain", () => {
  // 0.6 rather than 0.5: 0.5 lands on x.5, where the bisection's last bit
  // decides which way calculatePositions() rounds.
  const onCurve = skills({ defence: 450, passing: 225, aggression: 225 });
  eq(projectPositionRating(onCurve, 18, paceOf("D", 0.6, 101), 20), Math.round(450 + 0.6 * 199));
});

check("non-main skills keep their own rate and feed the bonus", () => {
  // W: offence 1, technical 0.5, aggression 0.5; bonus shooting 0.45.
  // One year at 100%: base 450 -> 551, shooting 100 -> 120 at +20/season,
  // bonus floor(0.45 * 120) = 54.
  const winger = skills({ offence: 450, technical: 225, aggression: 225, shooting: 100 });
  eq(projectPositionRating(winger, 18, paceOf("W", 1, 101, { shooting: 20 }), 19), 551 + 54);
});

check("projection stops at 35", () => {
  // Measured at 30 at that age's typical pace: 1423 + (1596 - 1423) * 0.49.
  const onCurve = skills({ defence: 1423, passing: 711.5, aggression: 711.5 });
  const pace = paceOf("D", 0.49, 38, {}, 30);
  eq(projectPositionRating(onCurve, 30, pace, 40), Math.round(1423 + 0.49 * 173), "value");
  eq(projectPositionRating(onCurve, 30, pace, 40), projectPositionRating(onCurve, 30, pace, 35), "capped");
});

check("no projection without a pace or skills, or at or past the target", () => {
  const onCurve = skills({ defence: 450, passing: 225, aggression: 225 });
  eq(projectPositionRating(onCurve, 18, null, 25), null, "no pace");
  eq(projectPositionRating(undefined, 18, paceOf("D", 1, 101), 25), null, "no skills");
  eq(projectPositionRating(onCurve, 25, paceOf("D", 1, 101), 25), null, "at target");
  eq(projectPositionRating(onCurve, 35, paceOf("D", 1, 101), 40), null, "at 35");
});

check("projection points start at the current rating and step by whole ages", () => {
  const onCurve = skills({ defence: 450, passing: 225, aggression: 225 });
  const points = projectionPoints(onCurve, 18, paceOf("D", 1, 101), 21);
  eq(points.map((p) => p.x).join(","), "18,19,20,21", "ages");
  eq(points.map((p) => p.y).join(","), "450,551,649,746", "on the curve");
  eq(projectionPoints(onCurve, 18, null, 21).length, 0, "empty without a pace");
});

// --- Overall rating and the @25 lookups -------------------------------------

check("overall rating is the sum of skills rounded down one by one", () => {
  // A real training-progress day: a plain sum gives 404.64, the game shows 403.
  const day = skills({
    goalie: 37,
    defence: 93.83,
    offence: 49,
    shooting: 55,
    passing: 55,
    technical: 47.81,
    aggression: 67,
  });
  eq(overallFromSkills(day), 403);
});

check("projected OR sums the projected skills", () => {
  // One year on the curve at 100%: def 450 -> 551, pas and agg 225 -> 275.5.
  const onCurve = skills({ defence: 450, passing: 225, aggression: 225 });
  eq(projectOverallRating(onCurve, 18, paceOf("D", 1, 101), 19), 551 + 275 + 275);
});

check("projected OR includes non-main skills at their own rate", () => {
  const winger = skills({ offence: 450, technical: 225, aggression: 225, shooting: 100 });
  eq(
    projectOverallRating(winger, 18, paceOf("W", 1, 101, { shooting: 20 }), 19),
    551 + 275 + 275 + 120
  );
});

check("no projected OR without a pace", () => {
  eq(projectOverallRating(skills({ defence: 450 }), 18, null, 25), null);
});

check("the date a player turned an age counts 112 days per season", () => {
  const expected = new Date(Date.now() - 1.5 * 112 * 86_400_000).toISOString().slice(0, 10);
  eq(dateAtAge(26.5, 25), expected);
});

check("the nearest day with skills is picked, within the tolerance", () => {
  const target = daysAgo(20);
  const entries = [dDay(30, 400, 200, 200), ratingOnly(23), dDay(15, 410, 205, 205)];
  eq(entryNearestDate(entries, target, 14)?.date, daysAgo(15), "5 days beats 10; OR-only skipped");
  eq(entryNearestDate(entries, target, 4), null, "nothing with skills within 4 days");
});

// --- XP and potential ------------------------------------------------------------

check("top-player XP comes from the table, interpolated between whole ages", () => {
  near(topExpAt(18), 28, "18");
  near(topExpAt(18.5), 33.5, "18.5");
  near(topExpAt(14), 0, "below the table");
  near(topExpAt(50), 472, "above the table");
});

check("future XP follows the squad share, which rises at 22", () => {
  // Own share 0.3 at 18; future years add the squad's 0.45 until 22, then 0.63.
  near(projectExperience(28 * 0.3, 18, 22), 28 * 0.3 + (74 - 28) * 0.45, "to 22");
  near(
    projectExperience(28 * 0.3, 18, 24),
    28 * 0.3 + (74 - 28) * 0.45 + (102 - 74) * 0.63,
    "to 24"
  );
});

// A high own share reflects playing time wherever the player was - a bought
// elite-team junior at 1.7x once projected a 5-diamond potential. It's kept
// as XP already earned, but future seasons add the squad's share.
check("a high own XP share no longer carries over", () => {
  near(projectExperience(51 * 0.8, 20, 23), 51 * 0.8 + (74 - 51) * 0.45 + (88 - 74) * 0.63);
});

check("a new player with no XP still gets the squad's typical XP", () => {
  near(projectExperience(0, 15, 16), 9 * 0.45);
});

check("potential is the projected rating at 32 with projected XP", () => {
  const onCurve = skills({ defence: 450, passing: 225, aggression: 225 });
  const pace = paceOf("D", 1, 101);
  const result = projectPotential(onCurve, 10, 18, pace, { rating: 450, ratingWithXp: 460 })!;
  eq(result.kind, "projected", "kind");
  eq(result.rating, projectPositionRating(onCurve, 18, pace, POTENTIAL_AGE), "rating at 32");
  near(result.xp, projectExperience(10, 18, POTENTIAL_AGE), "xp at 32");
  eq(result.ratingWithXp, Math.round(result.rating * (1 + result.xp / 500)), "with XP");
});

check("at or past 32 the potential is where the player is now", () => {
  const result = projectPotential(undefined, 200, 33, null, { rating: 1100, ratingWithXp: 1540 })!;
  eq(result.kind, "current", "kind");
  eq(result.ratingWithXp, 1540, "current value");
});

check("no potential without a pace", () => {
  eq(projectPotential(skills({ defence: 450 }), 10, 18, null, { rating: 1, ratingWithXp: 1 }), null);
});

check("hockey runs on the top-5% line: its smoothed rate, its XP, the re-measured factors", () => {
  const row = (age: number) => relativeSkillReference.find((r) => r.age === age)!;
  const smoothed = smoothedSeasonGains(relativeSkillReference);
  eq(hockeyExpectedSeasonGain(18.5), smoothed[18], "smoothed rate at 18");
  eq(hockeyExpectedSeasonGain(26.4), smoothed[26], "26: smoothed, not the line's 33-point step");
  if (!(smoothed[26] > row(27).skill - row(26).skill)) throw new Error("26 not smoothed");
  near(hockeyTopExpAt(28), row(28).exp, "XP at 28");
  eq(hockeyAgePaceFactor(21.9), 1.0, "21");
  eq(hockeyAgePaceFactor(22), 0.99, "22");
  eq(hockeyAgePaceFactor(26), 1.06, "25-27");
  eq(hockeyAgePaceFactor(30), 0.93, "28+");
});

// Hockey's junior correction (2026-11-24): the 100% rate at 15 is the
// smoothed line's x1.15, a step for the whole year; 16 and up unchanged.
check("hockey's rate at 15 is the smoothed line's x1.15; 16 and up unchanged", () => {
  const smoothed = smoothedSeasonGains(relativeSkillReference);
  eq(JSON.stringify(HOCKEY_JUNIOR_RATE_FACTORS), JSON.stringify({ 15: 1.15 }), "factors");
  if (!Number.isFinite(smoothed[15])) throw new Error("the line lacks 15");
  near(hockeyExpectedSeasonGain(15), smoothed[15] * 1.15, "15.0");
  near(hockeyExpectedSeasonGain(15.99), smoothed[15] * 1.15, "15.99: the whole year");
  eq(hockeyExpectedSeasonGain(16), smoothed[16], "16 unchanged");
  eq(hockeyExpectedSeasonGain(17.5), smoothed[17], "17 unchanged");
  eq(hockeyUncorrectedSeasonGain(15.5), smoothed[15], "the League / Elite shape keeps the line's own rate");
  eq(hockeyUncorrectedSeasonGain(16.5), smoothed[16], "16 the same both ways");
});

check("hockey: a 15-year-old's Pace and projection use the corrected rate", () => {
  const smoothed = smoothedSeasonGains(relativeSkillReference);
  // Balanced D training at the 16-year-old rate, every day for 56 days, from 15.1 to 15.6.
  const perDay = smoothed[16] / 112;
  const history = Array.from({ length: 57 }, (_, i) => {
    const d = 300 + perDay * i;
    return dDay(56 - i, d, d / 2, d / 2);
  });
  const pace = hockeyMeasureGrowthPace(history, 15.6, "D")!;
  if (!(pace.midAge < 16)) throw new Error("window not at 15");
  near(pace.expectedPerSeason, smoothed[15] * 1.15, "against the corrected rate", 1e-9);
  near(pace.basePace, smoothed[16] / (smoothed[15] * 1.15), "base pace on the 16 scale", 1e-3);
  // Projection: half of 15's corrected year, then 16 at its own rate (factor 1, no camps).
  near(hockeyAdjustedCurveGainBetween(15.5, 17), smoothed[15] * 1.15 * 0.5 + smoothed[16], "15.5 -> 17");
  near(hockeyAdjustedCurveGainBetween(16.5, 17), smoothed[16] * 0.5, "16.5 -> 17 unchanged");
});

check("juniorRateFactors: one place, the rate times the factor for the whole year, the rest untouched", () => {
  const base = { ...hockeyGrowthConfig, growthTable: FIXTURE_TABLE, referenceSlopeOverrides: undefined };
  const plain = createGrowthModel({ ...base, juniorRateFactors: undefined });
  const raised = createGrowthModel({ ...base, juniorRateFactors: { 15: 2, 14: 3 } });
  eq(raised.expectedSeasonGain(15.2), 240, "15: the fixture's 120 x 2");
  eq(raised.expectedSeasonGain(15.99), 240, "the whole year");
  eq(raised.uncorrectedSeasonGain(15.5), 120, "uncorrected: the table's own slope");
  eq(raised.expectedSeasonGain(16.5), plain.expectedSeasonGain(16.5), "16 untouched");
  eq(raised.expectedSeasonGain(14.5), null, "an age without a rate stays null, not NaN");
  near(raised.curveGainBetween(15.5, 17), 240 * 0.5 + 106, "the projections read it");
});

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILURE(S)`);
