/**
 * Assertions for the soccer training page's row parser - see test/README.md.
 *
 * Audited against the real page (no hidden cells; Name, Pos, Age, ScP, CL, nine
 * skills with their .kva qualities, Tre, TreP). The old reader took
 * `span:first-child` for a skill, which for a bare-text cell (`104<span class="kva">88</span>`)
 * is the .kva span, so the quality was read as the skill; the age was hardcoded
 * to 15 and the career longevity to 0. The grade of this row did not change
 * (the positions held), so this guards the indices and the skill reader.
 * The row is one real <tr>, name and flag trimmed.
 */

import { parseSoccerPlayerFromTrainingRow } from "@/sports/soccer/parsers/trainingRow";
import { readTrainingSkill } from "@/base/trainingCells";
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
  '<td class="left_align tr1td1" style="width: 200px;"><a href="https://soccer.powerplaymanager.com/lv/valsts-profils.html?data=lva"><img src="flag.png"></a>&nbsp;<a href="https://soccer.powerplaymanager.com/lv/speletajs.html?data=30969087">Player</a></td><td class="tr1td2"><span style="font-size:9px;">SUB</span></td><td class="tr1td1">18</td><td class="tr1td2"><img src="https://www.powerplaymanager.com/soccer/_images/account/icons/scouted_yes.png" title="Izpētīts" alt="Izpētīts" width="16" height="14" border="0"></td><td class="tr1td1"><span title="perfekts">6/6</span></td><td class="right_align tr1td2" nowrap="true"><span>28</span><span class="kva">69</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">&nbsp;</div></td><td class="right_align tr1td1" nowrap="true" style="border: 1px darkgreen solid;" title="+1.08"><span style="font-weight: bold;">208</span><span class="kva">79</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">100</div></td><td class="right_align tr1td2" nowrap="true"><span>26</span><span class="kva">72</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">&nbsp;</div></td><td class="right_align tr1td1" nowrap="true"><span>31</span><span class="kva">61</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">&nbsp;</div></td><td class="right_align tr1td2" nowrap="true">104<span class="kva">88</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">50</div></td><td class="right_align tr1td1" nowrap="true"><span style="color: #0000BB;">104</span><span class="kva">90</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">50</div></td><td class="right_align tr1td2" nowrap="true"><span style="color: #0000BB;">104</span><span class="kva">71</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">50</div></td><td class="right_align tr1td1" nowrap="true"><span style="color: #0000BB;">104</span><span class="kva">71</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">50</div></td><td class="right_align tr1td2" nowrap="true"><span style="color: #0000BB;">104</span><span class="kva">88</span><br><span style="font-size: 0px; display: none;">a</span><div align="center" style="font-size: 9px; color: #9AAB00;">50</div></td><td class="tr1td1">1.08</td><td class="tr1td2"><select></select></td>';

const row = () => stubRow(ROW_HTML);

check("skills in column order, bare-text cells read as the skill not the quality", () => {
  const p = parseSoccerPlayerFromTrainingRow(row(), 0, 1)!;
  eq(
    JSON.stringify(p.skills),
    JSON.stringify({ goalie: 28, defence: 208, midfield: 26, offence: 31, shooting: 104, passing: 104, technical: 104, speed: 104, heading: 104 }),
    "skills"
  );
});

check("the bare-text skill cell no longer returns its .kva quality", () => {
  const shootingCell = row().querySelectorAll("td")[9] as HTMLTableCellElement;
  eq(readTrainingSkill(shootingCell), 104, "shooting (the quality is 88)");
});

check("qualities in .kva order", () => {
  const p = parseSoccerPlayerFromTrainingRow(row(), 0, 1)!;
  eq(
    JSON.stringify(p.trainingQualities),
    JSON.stringify({ goalie: 69, defence: 79, midfield: 72, offence: 61, shooting: 88, passing: 90, technical: 71, speed: 71, heading: 88 }),
    "qualities"
  );
});

check("age from Vecums (td[2]) and career longevity from KI (td[4])", () => {
  const p = parseSoccerPlayerFromTrainingRow(row(), 0, 1)!;
  eq(p.age, 18, "age");
  eq(p.careerLongitivity, 6, "KI");
});

check("current position CD, quality 79, grade C+", () => {
  const p = parseSoccerPlayerFromTrainingRow(row(), 0, 1)!;
  p.calculatePositions();
  p.calculatePositionTrainingQualities();
  const best = p.getBestPosition();
  const q = p.getPositionTrainingQuality(best.name as never) ?? p.getBestPositionTrainingQuality();
  eq(best.name, "CD", "position");
  eq(q.totalTrainingQuality, 79, "quality");
  eq(potentialGrade(q.totalTrainingQuality).label, "C+", "grade");
});

check("separator and sub-header rows (no player link, no .kva) are not players", () => {
  eq(parseSoccerPlayerFromTrainingRow(stubRow('<td colspan="16">-</td>'), 0, 1), null, "separator");
  const noKva = ROW_HTML.replace(/<span class="kva">\d+<\/span>/g, "");
  eq(parseSoccerPlayerFromTrainingRow(stubRow(noKva), 0, 1), null, "no qualities");
});

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILED`);
if (failures > 0) process.exit(1);
