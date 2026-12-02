import { HockeyPlayer } from "@/sports/hockey/classes/HockeyPlayer";
import type { HockeySkills } from "@/sports/hockey/classes/HockeyPlayer";
import { readCellQuality, readTrainingSkill } from "@/base/trainingCells";
import {
  readCareerLongevity,
  readCellNumber,
  readPlayerLink,
} from "@/base/marketCells";

/**
 * Cell (td) positions in a hockey market row, audited against the real page:
 * Name, Age, IzS (scouted icon, always "none" on the market), VidV (average),
 * KI, the seven skills (Vār Aizs Uzb Met Piesp Teh Agr) each as bare text plus
 * a .kva quality, Pie (experience), KR (overall rating), VP (side). No hidden
 * cells, no .kva on Pie / KR / VP.
 */
export type HockeyMarketColumns = {
  name: number;
  age: number;
  careerLongevity: number;
  skills: Record<keyof HockeySkills, number>;
  experience: number;
  overallRating: number;
  side: number;
  /** How many cells (td) the row has. */
  cells: number;
};

export const HOCKEY_MARKET_COLUMNS: HockeyMarketColumns = {
  name: 0,
  age: 1,
  careerLongevity: 4,
  skills: {
    goalie: 5,
    defence: 6,
    offence: 7,
    shooting: 8,
    passing: 9,
    technical: 10,
    aggression: 11,
  },
  experience: 12,
  overallRating: 13,
  side: 14,
  cells: 15,
};

/**
 * The advert box's row (verified on the real DOM): its name cell has colspan=2
 * (it sits under a star column that exists only in the header), so every td
 * position is the main table's and the header is one cell wider.
 */
export const HOCKEY_ADVERT_COLUMNS: HockeyMarketColumns = { ...HOCKEY_MARKET_COLUMNS };

/**
 * One market (or advert) row as a player with visible skills, or null when the
 * row isn't a player row of this layout (wrong cell count, a skill without its
 * quality). The id comes from the name link; the advert's is inside its
 * return_page parameter.
 */
export function parseHockeyPlayerFromMarketRow(
  playerRow: HTMLTableRowElement,
  columns: HockeyMarketColumns,
  seasonDay: number,
  fallbackId: string
): HockeyPlayer | null {
  const cells = playerRow.querySelectorAll("td");
  if (cells.length !== columns.cells) return null;

  const link = readPlayerLink(cells[columns.name]);

  const skills = {} as HockeySkills;
  const qualities: Record<string, number> = {};
  for (const [key, index] of Object.entries(columns.skills)) {
    const quality = readCellQuality(cells[index]);
    if (quality === null) return null;
    skills[key as keyof HockeySkills] = readTrainingSkill(cells[index]);
    qualities[key] = quality;
  }

  const side = cells[columns.side]?.textContent?.trim();

  // Market skills are readable although the icon says unscouted, so the player
  // is "SCOUTED" for the relative-skill display.
  return new HockeyPlayer(
    {
      id: link?.id ?? fallbackId,
      name: link?.name ?? "Unknown",
      age: readCellNumber(cells[columns.age]),
      careerLongitivity: readCareerLongevity(cells[columns.careerLongevity]),
      overallRating: readCellNumber(cells[columns.overallRating]),
      averageTrainingRatio: 0,
      preferredSide: side === "L" || side === "R" ? side : "U",
    },
    new Date(),
    "SCOUTED",
    true,
    seasonDay,
    skills,
    readCellNumber(cells[columns.experience]),
    qualities
  );
}
