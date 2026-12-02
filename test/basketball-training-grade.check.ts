/**
 * Assertions for the basketball training page's grade - see test/README.md.
 *
 * The page graded each row from a player with a hardcoded 200 cm height and
 * aggression/jumping qualities swapped, so a 165 cm point guard (Aris Kastanis,
 * profile: PG quality 88, grade B+) read B as a forward. There is no DOM in the
 * checks, so the row is a stub (test/rowStub.ts).
 */

import { BasketballPlayer } from "@/sports/basketball/classes/BasketballPlayer";
import { parseBasketballPlayerFromTrainingRow } from "@/sports/basketball/parsers/playerRows";
import { potentialGrade } from "@/base/utilities";
import { stubRow } from "./rowStub";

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

// Aris Kastanis (15, 165 cm), skills in column order Met Blk Piesp Teh Atr Agr Lec.
// The .kva value is the quality; the small number under it is the training ratio.
const skills = { shooting: 51, blocking: 57, passing: 59, technical: 59, speed: 64, aggression: 49, jumping: 51 };
const qualities = {
  shooting: 87, blocking: 95, passing: 93, technical: 89, speed: 94, aggression: 76, jumping: 60,
};

const gradeOf = (player: BasketballPlayer) => {
  player.calculatePositions();
  player.calculatePositionTrainingQualities();
  const best = player.getCurrentPositionTrainingQuality();
  return { position: player.getBestPosition().name, quality: best.totalTrainingQuality, grade: potentialGrade(best.totalTrainingQuality).label };
};

const buildPlayer = (height: number) =>
  new BasketballPlayer(
    { id: "x", name: "Aris", age: 15, careerLongitivity: 0, overallRating: 0, height, averageTrainingRatio: 0 },
    new Date(), true, 1, skills, undefined, qualities
  );

// His real <tr> from the training page (name, flag, select and other players trimmed).
// td[1] and td[2] are display:none, which is why Vecums is td[4] and Aug td[7].
const skillCell = (skill: number, quality: number, ratio: number, cls: string) =>
  `<td nowrap="true" class="${cls}"><span>${skill}</span><span class="kva">${quality}</span><br>` +
  `<span style="font-size: 0px; display: none;">a</span>` +
  `<div align="center" style="font-size: 9px; color: #9AAB00;">${ratio}</div></td>`;

const ROW_HTML =
  `<td class="left_align tr0td1"><a href="x">Aris</a></td>` +
  `<td style="display: none" class="tr0td2">PG</td><td style="display: none" class="tr0td1"></td>` +
  `<td class="tr0td2"></td><td class="tr0td1">15</td>` +
  `<td class="tr0td2"><img alt="x"></td><td class="tr0td1"><span title="perfekts">6/6</span></td>` +
  `<td class="tr0td2">165</td>` +
  skillCell(51, 87, 60, "tr0td1") + skillCell(57, 95, 20, "tr0td2") + skillCell(59, 93, 100, "tr0td1") +
  skillCell(59, 89, 80, "tr0td2") + skillCell(64, 94, 80, "tr0td1") + skillCell(49, 76, 20, "tr0td2") +
  skillCell(51, 60, 20, "tr0td1") +
  `<td class="tr0td2">1.20</td><td class="tr0td1"><select name="3102115"></select></td>`;

// No DOM in node: rowStub answers the td / .kva queries from the row HTML.
const trainingRow = () => stubRow(ROW_HTML);

check("165 cm Aris: current position PG, quality 88, grade B+", () => {
  const r = gradeOf(buildPlayer(165));
  eq(r.position, "PG", "position");
  eq(r.quality, 88, "quality");
  eq(r.grade, "B+", "grade");
});

check("the old 200 cm height rates him as a forward at a lower grade", () => {
  const r = gradeOf(buildPlayer(200));
  if (r.position === "PG") throw new Error("expected a non-PG position at 200 cm");
});

check("training row parser reads the skills and qualities in column order", () => {
  const p = parseBasketballPlayerFromTrainingRow(trainingRow(), 1)!;
  eq(JSON.stringify(p.skills), JSON.stringify(skills), "skills");
  eq(JSON.stringify(p.qualities), JSON.stringify(qualities), "qualities");
});

check("training row parser reads height from Aug and age from Vecums", () => {
  const p = parseBasketballPlayerFromTrainingRow(trainingRow(), 1)!;
  eq(p.height, 165, "height");
  eq(p.age, 15, "age");
});

check("training row end to end matches the profile grade", () => {
  const r = gradeOf(parseBasketballPlayerFromTrainingRow(trainingRow(), 1));
  eq(r.position, "PG", "position");
  eq(r.quality, 88, "quality");
  eq(r.grade, "B+", "grade");
});

check("a missing height falls back to the neutral 200, not 0", () => {
  const row = stubRow(ROW_HTML.replace('<td class="tr0td2">165</td>', '<td class="tr0td2"></td>'));
  const p = parseBasketballPlayerFromTrainingRow(row, 1);
  eq(p?.height, 200, "height");
});

check("a row with no .kva cells (separator) is not a player", () => {
  eq(parseBasketballPlayerFromTrainingRow(stubRow('<td colspan="17">-</td>'), 1), null, "row");
});

check("a coloured skill span and a .kva span with extra attributes still read", () => {
  const html = ROW_HTML.replace(
    '<span>51</span><span class="kva">87</span>',
    '<span style="color: #0000BB;">51</span><span class="kva x" id="q">87</span>'
  );
  const p = parseBasketballPlayerFromTrainingRow(stubRow(html), 1);
  eq(p?.skills?.shooting, 51, "shooting");
});

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILED`);
if (failures > 0) process.exit(1);
