import { HockeyPlayer } from "@/sports/hockey/classes/HockeyPlayer";
import type { ScoutingStatus } from "@/sports/hockey/classes/HockeyPlayer";
import { readQuality, readTrainingSkill } from "@/base/trainingCells";

/**
 * One row of the hockey training page, or null without a player id. No hidden
 * cells there. Columns: Name, Pos, Age (td[2]), ScP (td[3], the scouted icon),
 * CL (td[4]), then the seven skills (Goa Def Off Sho Pas Tec Agr) each with its
 * .kva quality, Tre, TreP. Experience, OR and preferred side are not on the
 * page; experience falls back to the age-based guess (it doesn't change the
 * grade).
 */
export function parseHockeyPlayerFromTrainingRow(
  playerRow: HTMLTableRowElement,
  seasonDay: number
): HockeyPlayer | null {
  const playerColumns = playerRow.querySelectorAll("td");
  const q = playerRow.querySelectorAll(".kva");

  const nameLink = playerColumns[0]?.querySelector(
    "a.link_name"
  ) as HTMLAnchorElement | null;
  const id = nameLink?.href.split("data=")[1]?.split("-")[0] || "unknown";
  if (id === "unknown") return null;

  const scoutingSrc =
    (playerColumns[3]?.querySelector("img") as HTMLImageElement | null)?.src ?? "";
  const scoutingStatus: ScoutingStatus = scoutingSrc.includes("scouted_yes.png")
    ? "SCOUTED"
    : scoutingSrc.includes("scouted_no.png")
      ? "IN_PROGRESS"
      : "UNSCOUTED";

  const qualities = {
    goalie: readQuality(q[0]),
    defence: readQuality(q[1]),
    offence: readQuality(q[2]),
    shooting: readQuality(q[3]),
    passing: readQuality(q[4]),
    technical: readQuality(q[5]),
    aggression: readQuality(q[6]),
  };
  const values = Object.values(qualities);

  return new HockeyPlayer(
    {
      id,
      name: nameLink?.textContent?.trim() || "Unknown",
      age: parseInt(playerColumns[2]?.textContent ?? "") || 0,
      careerLongitivity: (parseInt(
        Array.from(playerColumns[4]?.textContent?.trim() ?? "0")[0]
      ) || 0) as 0 | 1 | 2 | 3 | 4 | 5 | 6,
      overallRating: 0, // not on the training page
      averageTrainingRatio: Math.round(
        values.reduce((sum, value) => sum + value, 0) / values.length
      ),
      preferredSide: "U", // not on the training page
    },
    new Date(),
    scoutingStatus,
    true,
    seasonDay,
    {
      goalie: readTrainingSkill(playerColumns[5]),
      defence: readTrainingSkill(playerColumns[6]),
      offence: readTrainingSkill(playerColumns[7]),
      shooting: readTrainingSkill(playerColumns[8]),
      passing: readTrainingSkill(playerColumns[9]),
      technical: readTrainingSkill(playerColumns[10]),
      aggression: readTrainingSkill(playerColumns[11]),
    },
    undefined,
    qualities,
    0
  );
}
