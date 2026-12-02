import { SoccerPlayer } from "@/sports/soccer/classes/SoccerPlayer";
import type { SoccerSkills } from "@/sports/soccer/classes/SoccerPlayer";
import { readCellQuality, readTrainingSkill } from "@/base/trainingCells";
import {
  readCareerLongevity,
  readCellNumber,
  readPlayerLink,
} from "@/base/marketCells";

/**
 * Cell (td) positions in a soccer market row, audited against the real page:
 * Name, Age, VidV (average), KI (no scouted icon column here), the nine skills
 * (Vār Aizs Sas Uzb Sit Piesp Teh Ātr Gal) each as bare text plus a .kva
 * quality, Pie (experience), KR (overall rating), VP (side).
 */
export type SoccerMarketColumns = {
  name: number;
  age: number;
  careerLongevity: number;
  skills: Record<keyof SoccerSkills, number>;
  experience: number;
  overallRating: number;
  /** How many cells (td) the row has. */
  cells: number;
};

export const SOCCER_MARKET_COLUMNS: SoccerMarketColumns = {
  name: 0,
  age: 1,
  careerLongevity: 3,
  skills: {
    goalie: 4,
    defence: 5,
    midfield: 6,
    offence: 7,
    shooting: 8,
    passing: 9,
    technical: 10,
    speed: 11,
    heading: 12,
  },
  experience: 13,
  overallRating: 14,
  cells: 16,
};

/**
 * The advert box's row, UNVERIFIED for soccer (captured for hockey only):
 * assumed to have a colspan=2 name cell under a header-only star column like
 * hockey's, so the td positions are the main table's.
 */
export const SOCCER_ADVERT_COLUMNS: SoccerMarketColumns = { ...SOCCER_MARKET_COLUMNS };

/**
 * One market (or advert) row as a player with visible skills, or null when the
 * row isn't a player row of this layout. The id comes from the name link.
 */
export function parseSoccerPlayerFromMarketRow(
  playerRow: HTMLTableRowElement,
  columns: SoccerMarketColumns,
  seasonDay: number,
  fallbackId: string
): SoccerPlayer | null {
  const cells = playerRow.querySelectorAll("td");
  if (cells.length !== columns.cells) return null;

  const link = readPlayerLink(cells[columns.name]);

  const skills = {} as SoccerSkills;
  const qualities: Record<string, number> = {};
  for (const [key, index] of Object.entries(columns.skills)) {
    const quality = readCellQuality(cells[index]);
    if (quality === null) return null;
    skills[key as keyof SoccerSkills] = readTrainingSkill(cells[index]);
    qualities[key] = quality;
  }

  return new SoccerPlayer(
    {
      id: link?.id ?? fallbackId,
      name: link?.name ?? "Unknown",
      age: readCellNumber(cells[columns.age]),
      careerLongitivity: readCareerLongevity(cells[columns.careerLongevity]),
      overallRating: readCellNumber(cells[columns.overallRating]),
      averageTrainingRatio: 0,
    },
    new Date(),
    true,
    true,
    seasonDay,
    skills,
    readCellNumber(cells[columns.experience]),
    qualities
  );
}
