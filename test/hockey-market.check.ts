/**
 * Assertions for the hockey market page's row parser, grade and advert box - see
 * test/README.md.
 *
 * Audited against the real market table (15 cells: Name, Age, IzS, VidV, KI, seven
 * skills as bare text + .kva, Pie, KR, VP) and the real advert box (the same 15
 * cells; its name cell has colspan=2 under a header-only star column, and the id
 * is only inside the return_page URL). Before, the grade was the best training
 * quality over all positions (this winger read C 86 B+, his profile reads W 84 B),
 * the name was the whole cell (countdown and cost) and the side was hardcoded U.
 * Rows are real <tr>s with the name replaced. No DOM in node, so the DOM side of the
 * advert (header cells, the footer table left alone) is checked only by shape here.
 */

import {
  HOCKEY_ADVERT_COLUMNS,
  HOCKEY_MARKET_COLUMNS,
  parseHockeyPlayerFromMarketRow,
} from "@/sports/hockey/parsers/marketRow";
import { marketRowShapeMatches, readPlayerLink } from "@/base/marketCells";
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
  '<td class="name tr1td1"><a href="https://hockey.powerplaymanager.com/lv/valsts-profils.html?data=swe"><img src="flag.png"></a><a href="https://hockey.powerplaymanager.com/lv/speletajs.html?data=23684362" class="link_name">Player</a></td><td class="tr1td2">25</td><td class="tr1td1"><img src="https://www.powerplaymanager.com/hockey/_images/account/icons/scouted_none.png" width="16" height="16" border="0"></td><td class="tr1td2">80</td><td class="tr1td1"><span>2/6</span></td><td class="tr1td2">10<span class="kva">65</span></td><td class="tr1td1">17<span class="kva">55</span></td><td class="tr1td2">500<span class="kva">76</span></td><td class="tr1td1">201<span class="kva">95</span></td><td class="tr1td2">44<span class="kva">94</span></td><td class="tr1td1">234<span class="kva">89</span></td><td class="tr1td2">150<span class="kva">85</span></td><td class="tr1td1">41</td><td class="tr1td2">1156</td><td class="tr1td1">U</td>';

const ADVERT_ROW_HTML =
  '<td colspan="2" class="name tr1td1"><img src="flag.png"><a href="https://hockey.powerplaymanager.com/_action/action_ads_system.php?action=display&amp;id=1&amp;special=true&amp;token=x&amp;return_page=https%3A%2F%2Fhockey.powerplaymanager.com%2Flv%2Fspeletajs.html%3Fdata%3D22901533" target="_top" title="">Player</a></td><td class="tr1td2">38</td><td class="tr1td1"><img src="https://www.powerplaymanager.com/hockey/_images/account/icons/scouted_none.png" title="Neizpētīts" alt="Neizpētīts" width="16" height="16" border="0"></td><td class="tr1td2">84</td><td class="tr1td1"><span title="nav">0/6</span></td><td class="tr1td2">1<span class="kva">66</span></td><td class="tr1td1">1018<span class="kva">97</span></td><td class="tr1td2">1<span class="kva">71</span></td><td class="tr1td1">1<span class="kva">76</span></td><td class="tr1td2">489<span class="kva">79</span></td><td class="tr1td1">251<span class="kva" id="technique_quality">88</span></td><td class="tr1td2">482<span class="kva">69</span></td><td class="tr1td1">197</td><td class="tr1td2">2243</td><td class="tr1td1">L</td>';

// The box's second table: one row, the "advertise your player" text and a filler.
const FOOTER_ROW_HTML =
  '<td class="left_align tr1td1">Advertise your player in this position.</td><td class="tr1td2">&nbsp;</td>';

const ADVERT_HEADER_CELLS = 16; // star + the 15 of the main table

type Spanning = { colSpan: number }[];
const cellsOf = (html: string) => stubRow(html).querySelectorAll("td") as unknown as Spanning;

const parse = (html = ROW_HTML, columns = HOCKEY_MARKET_COLUMNS) => {
  const p = parseHockeyPlayerFromMarketRow(stubRow(html), columns, 1, "fallback");
  if (!p) throw new Error("row not parsed");
  p.calculatePositions();
  p.calculatePositionTrainingQualities();
  return p;
};

check("market row: id and name from the player link (not the flag, not the cell text)", () => {
  const p = parse();
  eq(p.id, "23684362", "id");
  eq(p.name, "Player", "name");
});

check("market row: age td[1], KI td[4], experience td[12], OR td[13], side td[14]", () => {
  const p = parse();
  eq(p.age, 25, "age");
  eq(p.careerLongitivity, 2, "KI");
  eq(p.experience, 41, "experience");
  eq(p.overallRating, 1156, "OR");
  eq(p.preferredSide, "U", "side");
});

check("market row: skills (bare text) and .kva qualities in column order", () => {
  const p = parse();
  eq(
    JSON.stringify(p.skills),
    JSON.stringify({ goalie: 10, defence: 17, offence: 500, shooting: 201, passing: 44, technical: 234, aggression: 150 }),
    "skills"
  );
  eq(
    JSON.stringify(p.trainingQualities),
    JSON.stringify({ goalie: 65, defence: 55, offence: 76, shooting: 95, passing: 94, technical: 89, aggression: 85 }),
    "qualities"
  );
});

check("market row: grade is the current position's W 84 B, not the best-of-all C 86 B+", () => {
  const p = parse();
  eq(p.getBestPosition().name, "W", "position");
  const current = p.getCurrentPositionTrainingQuality();
  eq(current.totalTrainingQuality, 84, "quality");
  eq(potentialGrade(current.totalTrainingQuality).label, "B", "grade");
  const best = p.getBestPositionTrainingQuality();
  eq(best.position, "C", "old best position");
  eq(best.totalTrainingQuality, 86, "old best quality");
});

check("market row: a wrong cell count or a skill without its quality is null, not a throw", () => {
  const short = ROW_HTML.replace(/<td[^>]*>[^<]*<\/td>$/, "");
  eq(parseHockeyPlayerFromMarketRow(stubRow(short), HOCKEY_MARKET_COLUMNS, 1, "f"), null, "short row");
  const noKva = ROW_HTML.replace('<span class="kva">65</span>', "");
  eq(parseHockeyPlayerFromMarketRow(stubRow(noKva), HOCKEY_MARKET_COLUMNS, 1, "f"), null, "no quality");
});

check("advert row: id from the return_page parameter, name from the link", () => {
  const p = parse(ADVERT_ROW_HTML, HOCKEY_ADVERT_COLUMNS);
  eq(p.id, "22901533", "id");
  eq(p.name, "Player", "name");
  eq(readPlayerLink({ innerHTML: '<a href="https://x/valsts-profils.html?data=cze">Flag</a>' }), null, "country link");
});

check("advert row: same td positions behind the colspan=2 name cell; skills and qualities (an id'd .kva reads)", () => {
  const p = parse(ADVERT_ROW_HTML, HOCKEY_ADVERT_COLUMNS);
  eq(p.age, 38, "age");
  eq(p.careerLongitivity, 0, "KI");
  eq(p.experience, 197, "experience");
  eq(p.overallRating, 2243, "OR");
  eq(p.preferredSide, "L", "side");
  eq(
    JSON.stringify(p.skills),
    JSON.stringify({ goalie: 1, defence: 1018, offence: 1, shooting: 1, passing: 489, technical: 251, aggression: 482 }),
    "skills"
  );
  eq(
    JSON.stringify(p.trainingQualities),
    JSON.stringify({ goalie: 66, defence: 97, offence: 71, shooting: 76, passing: 79, technical: 88, aggression: 69 }),
    "qualities"
  );
});

check("advert row: grade is the current position's", () => {
  const p = parse(ADVERT_ROW_HTML, HOCKEY_ADVERT_COLUMNS);
  const current = p.getCurrentPositionTrainingQuality();
  eq(p.getBestPosition().name, "D", "position");
  eq(current.totalTrainingQuality, 85, "quality");
  eq(potentialGrade(current.totalTrainingQuality).label, "B+", "grade");
});

check("advert shape: the player row matches (15 cells, name colspan=2, grid = 16 header cells)", () => {
  eq(marketRowShapeMatches(cellsOf(ADVERT_ROW_HTML), 15, ADVERT_HEADER_CELLS, 2), true, "advert row");
  eq(marketRowShapeMatches(cellsOf(ROW_HTML), 15, 15, 1), true, "main row against the main header");
  eq(marketRowShapeMatches(cellsOf(ROW_HTML), 15, ADVERT_HEADER_CELLS, 2), false, "main row is not an advert row");
});

check("advert footer table: no player row shape, so it gets no badge and no cells", () => {
  eq(marketRowShapeMatches(cellsOf(FOOTER_ROW_HTML), 15, ADVERT_HEADER_CELLS, 2), false, "footer");
  eq(parseHockeyPlayerFromMarketRow(stubRow(FOOTER_ROW_HTML), HOCKEY_ADVERT_COLUMNS, 1, "f"), null, "parse");
});

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILED`);
if (failures > 0) process.exit(1);

