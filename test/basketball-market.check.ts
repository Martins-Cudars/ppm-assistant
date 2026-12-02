/**
 * Assertions for the basketball market page's row parser and grade - see test/README.md.
 *
 * Audited against the real market table: 15 cells, Name, Age, IzS, VidV, KI, seven
 * skills (Met Blk Piesp Teh Atr Agr Lec) as bare text + .kva, Pie, KR, Aug. The old
 * parser's indices were right; it took the whole href as the id and the view threw (no
 * training quality for the position) on a row without .kva, which stopped every later
 * row. The row is a real <tr> with the name replaced.
 */

import {
  BASKETBALL_MARKET_COLUMNS,
  parseBasketballPlayerFromMarketRow,
} from "@/sports/basketball/parsers/playerRows";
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
  '<td class="left_align tr1td1"><a href="https://basketball.powerplaymanager.com/lv/valsts-profils.html?data=cze"><img src="flag.png"></a>&nbsp;<a href="https://basketball.powerplaymanager.com/lv/speletaja-profils.html?data=3056577">Player</a></td><td class="tr1td2"> 21 </td><td class="tr1td1"><img src="https://www.powerplaymanager.com/basketball/_images/account/icons/scouted_none.png" width="16" height="16" border="0"></td><td class="tr1td2"> 79 </td><td class="tr1td1"><span>4/6</span></td><td class="tr1td2">141<span class="kva">71</span></td><td class="tr1td1">107<span class="kva">76</span></td><td class="tr1td2">182<span class="kva">89</span></td><td class="tr1td1">182<span class="kva">89</span></td><td class="tr1td2">228<span class="kva">87</span></td><td class="tr1td1">69<span class="kva">69</span></td><td class="tr1td2">63<span class="kva">72</span></td><td class="tr1td1"> 26 </td><td class="tr1td2"> 972 </td><td class="tr1td1"> 194 </td>';

const parse = (html = ROW_HTML) => {
  const p = parseBasketballPlayerFromMarketRow(stubRow(html), 1);
  if (!p) throw new Error("row not parsed");
  p.calculatePositions();
  p.calculatePositionTrainingQualities();
  return p;
};

check("id is the number in the player link's data= (speletaja-profils, not the flag, not the URL)", () => {
  const p = parse();
  eq(p.id, "3056577", "id");
  eq(p.name, "Player", "name");
});

check("age td[1] (padded text), KI td[4], experience td[12], OR td[13], height td[14]", () => {
  const p = parse();
  eq(p.age, 21, "age");
  eq(p.careerLongitivity, 4, "KI");
  eq(p.experience, 26, "experience");
  eq(p.overallRating, 972, "OR");
  eq(p.height, 194, "height");
});

check("seven skills (bare text) and .kva qualities in column order", () => {
  const p = parse();
  eq(
    JSON.stringify(p.skills),
    JSON.stringify({ shooting: 141, blocking: 107, passing: 182, technical: 182, speed: 228, aggression: 69, jumping: 63 }),
    "skills"
  );
  eq(
    JSON.stringify(p.trainingQualities),
    JSON.stringify({ shooting: 71, blocking: 76, passing: 89, technical: 89, speed: 87, aggression: 69, jumping: 72 }),
    "qualities"
  );
});

check("grade is the current position's: PG, quality 83, B", () => {
  const p = parse();
  eq(p.getBestPosition().name, "PG", "position");
  const current = p.getCurrentPositionTrainingQuality();
  eq(current.totalTrainingQuality, 83, "quality");
  eq(potentialGrade(current.totalTrainingQuality).label, "B", "grade");
});

check("a wrong cell count or a skill without its quality is null, not a throw", () => {
  const short = ROW_HTML.replace(/<td[^>]*>[^<]*<\/td>$/, "");
  eq(parseBasketballPlayerFromMarketRow(stubRow(short), 1, BASKETBALL_MARKET_COLUMNS, "f"), null, "short row");
  const noKva = ROW_HTML.replace('<span class="kva">71</span>', "");
  eq(parseBasketballPlayerFromMarketRow(stubRow(noKva), 1), null, "no quality");
});

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILED`);
if (failures > 0) process.exit(1);

