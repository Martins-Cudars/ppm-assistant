import {
  BasketballPlayer,
  BasketballPlayerInfo,
  BasketballSkills,
  BasketballTrainingQualities,
} from "@/sports/basketball/classes/BasketballPlayer";
import { readCellQuality, readTrainingSkill } from "@/base/trainingCells";
import {
  readCareerLongevity,
  readCellNumber,
  readPlayerLink,
} from "@/base/marketCells";

type BasketballPlayerWithId = {
  id: string;
  player: BasketballPlayer;
};

function parseNumber(value: string | null | undefined, fallback = 0): number {
  if (!value) {
    return fallback;
  }

  const parsed = parseInt(value);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function averageQuality(
  qualities: BasketballTrainingQualities | undefined
): number {
  if (!qualities) {
    return 0;
  }

  const values = Object.values(qualities);
  if (values.length === 0) {
    return 0;
  }

  return Math.floor(values.reduce((sum, value) => sum + value, 0) / values.length);
}

/**
 * `seasonDay` is the page's (getCurrentSeasonDay()), read once by the view
 * rather than from the DOM for every row.
 */
function createPlayer(
  seasonDay: number,
  baseInfo: BasketballPlayerInfo,
  skills: BasketballSkills,
  experience?: number,
  qualities?: BasketballTrainingQualities
): BasketballPlayer {
  return new BasketballPlayer(
    {
      ...baseInfo,
      averageTrainingRatio:
        qualities === undefined
          ? baseInfo.averageTrainingRatio
          : averageQuality(qualities),
    },
    new Date(),
    true,
    seasonDay,
    skills,
    experience ?? (baseInfo.age > 0 ? undefined : 0),
    qualities
  );
}

export function parseBasketballPlayerFromListRow(
  playerRow: HTMLTableRowElement,
  seasonDay: number
): BasketballPlayer {
  const playerColumns = playerRow.querySelectorAll("td");

  const skills: BasketballSkills = {
    shooting: parseNumber(playerColumns[8]?.textContent),
    blocking: parseNumber(playerColumns[9]?.textContent),
    passing: parseNumber(playerColumns[10]?.textContent),
    technical: parseNumber(playerColumns[11]?.textContent),
    speed: parseNumber(playerColumns[12]?.textContent),
    aggression: parseNumber(playerColumns[13]?.textContent),
    jumping: parseNumber(playerColumns[14]?.textContent),
  };

  return createPlayer(
    seasonDay,
    {
      // The profile link specifically: the cell's *first* link is the country
      // flag (country-profile.html?data=lva), which made every row's id a
      // country code - capture rejected them all and stored nothing.
      id:
        playerColumns[0]
          ?.querySelector('a[href*="player-profile"], a[href*="speletaja-profils"]')
          ?.getAttribute("href") ?? "unknown",
      name: playerColumns[0]?.textContent?.trim() ?? "Unknown",
      age: parseNumber(playerColumns[4]?.textContent),
      averageTrainingRatio: parseNumber(playerColumns[6]?.textContent),
      careerLongitivity: parseNumber(
        Array.from(playerColumns[7]?.textContent ?? "0")[0]
      ) as BasketballPlayerInfo["careerLongitivity"],
      overallRating: parseNumber(playerColumns[16]?.textContent),
      height: parseNumber(playerColumns[17]?.textContent),
    },
    skills,
    parseNumber(playerColumns[15]?.textContent),
    undefined
  );
}

/**
 * Cell (td) positions in a basketball market row, audited against the real
 * page: Name, Age, IzS (scouted icon), VidV (average), KI, the seven skills
 * (Met Blk Piesp Teh Atr Agr Lec, in that order) each as bare text plus a .kva
 * quality, Pie (experience), KR (overall rating), Aug (height).
 */
export const BASKETBALL_MARKET_COLUMNS = {
  name: 0,
  age: 1,
  careerLongevity: 4,
  skills: {
    shooting: 5,
    blocking: 6,
    passing: 7,
    technical: 8,
    speed: 9,
    aggression: 10,
    jumping: 11,
  } as Record<keyof BasketballSkills, number>,
  experience: 12,
  overallRating: 13,
  height: 14,
  cells: 15,
};

export type BasketballMarketColumns = typeof BASKETBALL_MARKET_COLUMNS;

/**
 * The advert box's row, UNVERIFIED for basketball (captured for hockey only):
 * assumed to have a colspan=2 name cell under a header-only star column like
 * hockey's, so the td positions are the main table's.
 */
export const BASKETBALL_ADVERT_COLUMNS: BasketballMarketColumns = {
  ...BASKETBALL_MARKET_COLUMNS,
};

/**
 * One market (or advert) row as a player, or null when the row isn't a player
 * row of this layout (wrong cell count, a skill without its quality). The id is
 * the number in the name link's data=, not the whole address.
 */
export function parseBasketballPlayerFromMarketRow(
  playerRow: HTMLTableRowElement,
  seasonDay: number,
  columns: BasketballMarketColumns = BASKETBALL_MARKET_COLUMNS,
  fallbackId = "unknown"
): BasketballPlayer | null {
  const cells = playerRow.querySelectorAll("td");
  if (cells.length !== columns.cells) return null;

  const link = readPlayerLink(cells[columns.name]);

  const skills = {} as BasketballSkills;
  const qualities = {} as BasketballTrainingQualities;
  for (const [key, index] of Object.entries(columns.skills)) {
    const quality = readCellQuality(cells[index]);
    if (quality === null) return null;
    skills[key as keyof BasketballSkills] = readTrainingSkill(cells[index]);
    qualities[key as keyof BasketballTrainingQualities] = quality;
  }

  return createPlayer(
    seasonDay,
    {
      id: link?.id ?? fallbackId,
      name: link?.name ?? "Unknown",
      age: readCellNumber(cells[columns.age]),
      careerLongitivity: readCareerLongevity(cells[columns.careerLongevity]),
      overallRating: readCellNumber(cells[columns.overallRating]),
      height: readCellNumber(cells[columns.height]),
      averageTrainingRatio: 0,
    },
    skills,
    readCellNumber(cells[columns.experience]),
    qualities
  );
}

export function parseBasketballPlayerFromLineupRow(
  playerRow: HTMLTableRowElement,
  seasonDay: number
): BasketballPlayerWithId {
  const playerColumns = playerRow.querySelectorAll("td");

  const player = createPlayer(
    seasonDay,
    {
      id:
        playerColumns[1]
          ?.querySelectorAll("a")[1]
          ?.getAttribute("href")
          ?.match(/\d/g)
          ?.join("") ?? "unknown",
      name: playerColumns[1]?.textContent?.trim() ?? "Unknown",
      age: parseNumber(playerColumns[3]?.textContent),
      careerLongitivity: 0,
      overallRating: parseNumber(playerColumns[12]?.textContent),
      height: parseNumber(playerColumns[13]?.textContent),
      averageTrainingRatio: 0,
    },
    {
      shooting: parseNumber(playerColumns[4]?.textContent),
      blocking: parseNumber(playerColumns[5]?.textContent),
      passing: parseNumber(playerColumns[6]?.textContent),
      technical: parseNumber(playerColumns[7]?.textContent),
      speed: parseNumber(playerColumns[8]?.textContent),
      aggression: parseNumber(playerColumns[9]?.textContent),
      jumping: parseNumber(playerColumns[10]?.textContent),
    }
  );

  return {
    id: player.id,
    player,
  };
}

export function parseBasketballPlayerFromTrainingRow(
  playerRow: HTMLTableRowElement,
  seasonDay: number
): BasketballPlayer | null {
  const playerColumns = playerRow.querySelectorAll("td");
  const playerQualities = playerRow.querySelectorAll(".kva");
  // Separator and sub-header rows have no qualities.
  if (playerQualities.length === 0) return null;

  const skills: BasketballSkills = {
    shooting: readTrainingSkill(playerColumns[8]),
    blocking: readTrainingSkill(playerColumns[9]),
    passing: readTrainingSkill(playerColumns[10]),
    technical: readTrainingSkill(playerColumns[11]),
    speed: readTrainingSkill(playerColumns[12]),
    aggression: readTrainingSkill(playerColumns[13]),
    jumping: readTrainingSkill(playerColumns[14]),
  };

  const qualities: BasketballTrainingQualities = {
    shooting: parseNumber(playerQualities[0]?.textContent),
    blocking: parseNumber(playerQualities[1]?.textContent),
    passing: parseNumber(playerQualities[2]?.textContent),
    technical: parseNumber(playerQualities[3]?.textContent),
    speed: parseNumber(playerQualities[4]?.textContent),
    aggression: parseNumber(playerQualities[5]?.textContent),
    jumping: parseNumber(playerQualities[6]?.textContent),
  };

  return createPlayer(
    seasonDay,
    {
      id: "training-row",
      name: "Training Player",
      // Two hidden leading cells put Vecums at td[4] and Aug (height) at td[7]
      // on this page; the skills start at td[8]. (The squad list has other
      // offsets: td[7] is career longevity there and height is td[17].)
      // A hardcoded height rated every guard as a 200 cm forward. A missing
      // height reads 0, which the height modifier would treat as a tiny
      // player, so it falls back to the old neutral 200.
      age: parseNumber(playerColumns[4]?.textContent),
      careerLongitivity: 0,
      overallRating: 0,
      height: parseNumber(playerColumns[7]?.textContent) || 200,
      averageTrainingRatio: 0,
    },
    skills,
    undefined,
    qualities
  );
}
