/**
 * Assertions for ratingState() / ratingStarsSvg() - see test/README.md.
 * Tier thresholds and percentages must match the old background-image code.
 */

import { ratingState, ratingStarsSvg } from "@/base/ratingStars";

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

const s = { low: 400, medium: 800, high: 1200 };

check("below low: empty -> silver", () => {
  const r = ratingState(100, s);
  eq(r.outer, "empty");
  eq(r.inner, "silver");
  eq(r.percentage, 25);
});
check("low boundary starts silver at 0%", () => {
  const r = ratingState(400, s);
  eq(r.outer, "silver");
  eq(r.percentage, 0);
});
check("between low and medium: silver -> gold", () => {
  const r = ratingState(600, s);
  eq(r.inner, "gold");
  eq(r.percentage, 50);
});
check("medium boundary starts gold at 0%", () => {
  const r = ratingState(800, s);
  eq(r.outer, "gold");
  eq(r.inner, "diamond");
  eq(r.percentage, 0);
});
check("at and above high: full diamond, capped at 100", () => {
  eq(ratingState(1200, s).percentage, 100);
  eq(ratingState(1500, s).percentage, 100);
});
check("svg ids are unique per call and clip width follows percentage", () => {
  const a = ratingStarsSvg(ratingState(600, s));
  const b = ratingStarsSvg(ratingState(600, s));
  const id = (x: string) => /id="(ppm-star-[a-z0-9]+-\d+-)silver"/.exec(x)![1];
  if (id(a) === id(b)) throw new Error("ids clash");
  if (!a.includes('<rect width="1250"')) throw new Error("clip width wrong");
  if (!a.includes('stroke="#ABABAB"') || !a.includes('stroke="#C7962A"'))
    throw new Error("each tier needs its own outline colour");
});
check("only empty stars get an outline, and it does not scale", () => {
  const svg = ratingStarsSvg(ratingState(100, s));
  if (!svg.includes('stroke="#BDBDBD" vector-effect="non-scaling-stroke"'))
    throw new Error("empty stars need a non-scaling outline");
});
check("0% draws no inner row", () => {
  const svg = ratingStarsSvg(ratingState(400, s));
  eq(svg.includes("clip-path="), false);
});

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILURE(S)`);
if (failures) process.exit(1);
