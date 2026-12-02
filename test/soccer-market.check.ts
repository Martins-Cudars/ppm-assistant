/**
 * Assertions for the soccer market page's row parser and grade - see test/README.md.
 *
 * Audited against the real market table: 16 cells, Name, Age, VidV, KI (no scouted
 * icon column here), nine skills as bare text + .kva, Pie, KR, VP. The old view
 * had the right positions but gave every player the fake id "soccer-market-N", took
 * the whole name cell (countdown and cost) as the name and graded at the best
 * training quality over all positions. The row is a real <tr> with the name replaced.
 */

import {
  SOCCER_MARKET_COLUMNS,
  parseSoccerPlayerFromMarketRow,
} from "@/sports/soccer/parsers/marketRow";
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

const ROW_HTML =
  '<td class="left_align tr1td1"><a href="https://soccer.powerplaymanager.com/lv/valsts-profils.html?data=isr"><img src="flag.png"></a>&nbsp;<a href="https://soccer.powerplaymanager.com/lv/speletajs.html?data=30306707">Player</a></td><td class="tr1td2">32</td><td class="tr1td1">75</td><td class="tr1td2"><span>0/6</span></td><td class="tr1td1">649<span class="kva">94</span></td><td class="tr1td2">35<span class="kva">82</span></td><td class="tr1td1">29<span class="kva">59</span></td><td class="tr1td2">29<span class="kva">54</span></td><td class="tr1td1">50<span class="kva">55</span></td><td class="tr1td2">188<span class="kva">77</span></td><td class="tr1td1">413<span class="kva">88</span></td><td class="tr1td2">413<span class="kva">93</span></td><td class="tr1td1">252<span class="kva">90</span></td><td class="tr1td2">147</td><td class="tr1td1">2058</td><td class="tr1td2">R</td>';

const parse = (html = ROW_HTML) => {
  const p = parseSoccerPlayerFromMarketRow(stubRow(html), SOCCER_MARKET_COLUMNS, 1, "fallback");
  if (!p) throw new Error("row not parsed");
  p.calculatePositions();
  p.calculatePositionTrainingQualities();
  return p;
};

check("id and name from the player link (speletajs, not the flag)", () => {
  const p = parse();
  eq(p.id, "30306707", "id");
  eq(p.name, "Player", "name");
});

check("age td[1], KI td[3], experience td[13], OR td[14]", () => {
  const p = parse();
  eq(p.age, 32, "age");
  eq(p.careerLongitivity, 0, "KI");
  eq(p.experience, 147, "experience");
  eq(p.overallRating, 2058, "OR");
});

check("nine skills (bare text) and .kva qualities in column order", () => {
  const p = parse();
  eq(
    JSON.stringify(p.skills),
    JSON.stringify({ goalie: 649, defence: 35, midfield: 29, offence: 29, shooting: 50, passing: 188, technical: 413, speed: 413, heading: 252 }),
    "skills"
  );
  eq(
    JSON.stringify(p.trainingQualities),
    JSON.stringify({ goalie: 94, defence: 82, midfield: 59, offence: 54, shooting: 55, passing: 77, technical: 88, speed: 93, heading: 90 }),
    "qualities"
  );
});

check("grade is the current position's: GK, quality 90, A", () => {
  const p = parse();
  eq(p.getBestPosition().name, "GK", "position");
  const current = p.getCurrentPositionTrainingQuality();
  eq(current.totalTrainingQuality, 90, "quality");
  eq(potentialGrade(current.totalTrainingQuality).label, "A", "grade");
});

check("a wrong cell count or a skill without its quality is null, not a throw", () => {
  const short = ROW_HTML.replace(/<td[^>]*>[^<]*<\/td>$/, "");
  eq(parseSoccerPlayerFromMarketRow(stubRow(short), SOCCER_MARKET_COLUMNS, 1, "f"), null, "short row");
  const noKva = ROW_HTML.replace('<span class="kva">94</span>', "");
  eq(parseSoccerPlayerFromMarketRow(stubRow(noKva), SOCCER_MARKET_COLUMNS, 1, "f"), null, "no quality");
});

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILED`);
if (failures > 0) process.exit(1);

