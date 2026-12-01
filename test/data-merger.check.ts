/**
 * Assertions for services/dataMerger.ts against the training page's placeholder
 * values - see test/README.md. The hockey training page sends experience as an
 * age-based guess, overallRating 0 and preferredSide "U"; none of those may
 * overwrite what the profile or squad list captured.
 */

import { HockeyPlayer } from "@/sports/hockey/classes/HockeyPlayer";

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

const skills = { goalie: 10, defence: 40, offence: 300, shooting: 200, passing: 50, technical: 100, aggression: 90 };
const qualities = { goalie: 50, defence: 60, offence: 70, shooting: 80, passing: 60, technical: 70, aggression: 60 };

const base = (over: object) => ({
  id: "1", name: "P", age: 27, careerLongitivity: 2 as const, overallRating: 0,
  averageTrainingRatio: 0, preferredSide: "U" as const, ...over,
});

const run = async () => {
  // getCurrentSeasonDay reads the page; there is none in node.
  (globalThis as unknown as { document: unknown }).document = { querySelector: () => null };
  const { mergePlayerData } = await import("@/services/dataMerger");

  // A real profile/list record: known experience, real OR, real side.
  const profile = new HockeyPlayer(
    base({ overallRating: 640, preferredSide: "L" as const }),
    new Date(1000), "SCOUTED", true, 10, skills, 350, qualities, 0
  );
  // A training-page record: experience guessed from age, OR 0, side "U".
  const training = new HockeyPlayer(
    base({}), new Date(2000), "SCOUTED", true, 10, skills, undefined, qualities, 0
  );

  check("the training page's experience is marked as a guess", () => {
    eq(training.experienceKnown, false, "experienceKnown");
  });

  check("training record merged over a real profile record keeps experience, OR and side", () => {
    const m = mergePlayerData(profile, training);
    eq(m.experience, 350, "experience");
    eq(m.overallRating, 640, "overallRating");
    eq(m.preferredSide, "L", "preferredSide");
    eq(m.age, 27, "age from the newer record");
  });

  check("real incoming values still win", () => {
    const real = new HockeyPlayer(
      base({ overallRating: 700, preferredSide: "R" as const }),
      new Date(3000), "SCOUTED", true, 10, skills, 400, qualities, 0
    );
    const m = mergePlayerData(profile, real);
    eq(m.experience, 400, "experience");
    eq(m.overallRating, 700, "overallRating");
    eq(m.preferredSide, "R", "preferredSide");
  });

  console.log(failures === 0 ? "ALL PASS" : `${failures} FAILED`);
  if (failures > 0) process.exit(1);
};

run();
