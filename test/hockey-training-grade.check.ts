/**
 * Assertions for the hockey training page's row parser and grade - see test/README.md.
 *
 * Audited against the real page (no hidden cells; Name, Pos, Age, ScP, CL, seven
 * skills with their .kva qualities, Tre, TreP). The old view read age from td[3]
 * (the scouted icon, so NaN) instead of td[2], hardcoded career longevity to 3 and
 * the scouting status to UNSCOUTED, and graded with the best training quality
 * over all positions instead of the current position's, as the profile does. This
 * 27-year-old winger has a 94 goalie quality, so the page showed G 88 (B+) where
 * the profile reads W 84 (B). The row is one real <tr>, name and flag trimmed.
 */

import { parseHockeyPlayerFromTrainingRow } from "@/sports/hockey/parsers/trainingRow";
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
  '<td class="name tr0td1" style="width: 200px;"><a href="https://hockey.powerplaymanager.com/lv/valsts-profils.html?data=lva"><img src="flag.png"></a> <a href="https://hockey.powerplaymanager.com/lv/speletajs.html?data=23601837" class="link_name">Player</a></td><td class="tr0td2">LW3</td><td class="tr0td1">27</td><td class="tr0td2"><img src="https://www.powerplaymanager.com/hockey/_images/account/icons/scouted_yes.png" title="Izpētīts" alt="Izpētīts" width="16" height="14" border="0"></td><td class="tr0td1"><span title="vājš">2/6</span></td><td class="tr0td2">83<span class="kva">94</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">&nbsp;</div></td><td class="tr0td1">40<span class="kva">54</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">&nbsp;</div></td><td class="tr0td2"><span style="color: ;"><strong>609</strong></span><span class="kva">69</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">100</div></td><td class="tr0td1">456<span class="kva">90</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">75</div></td><td class="tr0td2">55<span class="kva">66</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">&nbsp;</div></td><td class="tr0td1"><span style="color: firebrick;">304</span><span class="kva">99</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">50</div></td><td class="tr0td2"><span style="color: firebrick;">304</span><span class="kva">95</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">50</div></td><td class="tr0td1">0.39</td><td class="tr0td2"><select></select></td>';

const parse = () => {
  const p = parseHockeyPlayerFromTrainingRow(stubRow(ROW_HTML), 1);
  if (!p) throw new Error("row not parsed");
  p.calculatePositions();
  p.calculatePositionTrainingQualities();
  return p;
};

check("skills in column order (plain, <strong> and coloured-span cells)", () => {
  eq(
    JSON.stringify(parse().skills),
    JSON.stringify({ goalie: 83, defence: 40, offence: 609, shooting: 456, passing: 55, technical: 304, aggression: 304 }),
    "skills"
  );
});

check("qualities in .kva order", () => {
  eq(
    JSON.stringify(parse().trainingQualities),
    JSON.stringify({ goalie: 94, defence: 54, offence: 69, shooting: 90, passing: 66, technical: 99, aggression: 95 }),
    "qualities"
  );
});

check("id from the player link, age from Vecums (td[2]), KI from td[4], scouted from td[3]", () => {
  const p = parse();
  eq(p.id, "23601837", "id");
  eq(p.age, 27, "age");
  eq(p.careerLongitivity, 2, "KI");
  eq(p.scoutingStatus, "SCOUTED", "scouting");
});

check("grade is the current position's: W, quality 84, B (best-of-all-positions G 88 B+ was wrong)", () => {
  const p = parse();
  const current = p.getCurrentPositionTrainingQuality();
  eq(p.getBestPosition().name, "W", "position");
  eq(current.totalTrainingQuality, 84, "quality");
  eq(potentialGrade(current.totalTrainingQuality).label, "B", "grade");
  const best = p.getBestPositionTrainingQuality();
  eq(best.position, "G", "old best position");
  eq(best.totalTrainingQuality, 88, "old best quality");
});

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILED`);
if (failures > 0) process.exit(1);
