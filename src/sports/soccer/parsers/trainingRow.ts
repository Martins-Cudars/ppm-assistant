import {
  SoccerPlayer,
  type SoccerSkills,
} from "@/sports/soccer/classes/SoccerPlayer";
import { readQuality, readTrainingSkill } from "@/base/trainingCells";

type CareerLongevity = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * One row of the soccer training page. No hidden cells there. Columns: Name,
 * Pos, Age, ScP, CL, then the nine skills (Goa Def Mid Off Sho Pas Tec Spe
 * Hea) each with its .kva quality, Tre, TreP. Experience is not on the page, so
 * it falls back to the age-based guess (it doesn't change the grade).
 * Returns null for a row that is not a player.
 */
export function parseSoccerPlayerFromTrainingRow(
  playerRow: HTMLTableRowElement,
  index: number,
  seasonDay: number
): SoccerPlayer | null {
  const playerColumns = playerRow.querySelectorAll("td");
  const q = playerRow.querySelectorAll(".kva");
  // Separator and sub-header rows have no player link and no qualities.
  if (q.length === 0 || !playerColumns[0]?.querySelector('a[href*="speletajs"], a[href*="player"]')) {
    return null;
  }

  const skills: SoccerSkills = {
    goalie: readTrainingSkill(playerColumns[5]),
    defence: readTrainingSkill(playerColumns[6]),
    midfield: readTrainingSkill(playerColumns[7]),
    offence: readTrainingSkill(playerColumns[8]),
    shooting: readTrainingSkill(playerColumns[9]),
    passing: readTrainingSkill(playerColumns[10]),
    technical: readTrainingSkill(playerColumns[11]),
    speed: readTrainingSkill(playerColumns[12]),
    heading: readTrainingSkill(playerColumns[13]),
  };

  const qualities = {
    goalie: readQuality(q[0]),
    defence: readQuality(q[1]),
    midfield: readQuality(q[2]),
    offence: readQuality(q[3]),
    shooting: readQuality(q[4]),
    passing: readQuality(q[5]),
    technical: readQuality(q[6]),
    speed: readQuality(q[7]),
    heading: readQuality(q[8]),
  };
  const values = Object.values(qualities);

  return new SoccerPlayer(
    {
      id: `soccer-training-${index}`,
      name: "Unknown",
      age: parseInt(playerColumns[2]?.textContent ?? "") || 15,
      careerLongitivity: (parseInt(
        Array.from(playerColumns[4]?.textContent?.trim() ?? "0")[0]
      ) || 0) as CareerLongevity,
      overallRating: 0,
      averageTrainingRatio: Math.round(
        values.reduce((sum, value) => sum + value, 0) / values.length
      ),
    },
    new Date(),
    true,
    true,
    seasonDay,
    skills,
    undefined,
    qualities
  );
}
