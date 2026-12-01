import {
  BasketballPlayer,
  BasketballPlayerInfo,
  BasketballSkills,
  BasketballTrainingQualities,
} from "@/sports/basketball/classes/BasketballPlayer";
import { readTrainingSkill } from "@/base/trainingCells";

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

function extractTextSkill(cell: HTMLTableCellElement): number {
  return parseNumber(
    Array.from(cell.childNodes).reduce((text, node) => {
      return text + (node.nodeType === 3 ? node.textContent ?? "" : "");
    }, "")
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

export function parseBasketballPlayerFromMarketRow(
  playerRow: HTMLTableRowElement,
  seasonDay: number
): BasketballPlayer {
  const playerColumns = playerRow.querySelectorAll("td");
  const playerQualities = playerRow.querySelectorAll(".kva");

  const skills: BasketballSkills = {
    shooting: extractTextSkill(playerColumns[5] as HTMLTableCellElement),
    blocking: extractTextSkill(playerColumns[6] as HTMLTableCellElement),
    passing: extractTextSkill(playerColumns[7] as HTMLTableCellElement),
    technical: extractTextSkill(playerColumns[8] as HTMLTableCellElement),
    speed: extractTextSkill(playerColumns[9] as HTMLTableCellElement),
    aggression: extractTextSkill(playerColumns[10] as HTMLTableCellElement),
    jumping: extractTextSkill(playerColumns[11] as HTMLTableCellElement),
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
      id:
        playerColumns[0]?.querySelectorAll("a")[1]?.getAttribute("href") ?? "unknown",
      name: playerColumns[0]?.querySelectorAll("a")[1]?.textContent?.trim() ?? "Unknown",
      age: parseNumber(playerColumns[1]?.textContent),
      careerLongitivity: parseNumber(
        Array.from(playerColumns[4]?.querySelector("span")?.textContent ?? "0")[0]
      ) as BasketballPlayerInfo["careerLongitivity"],
      overallRating: parseNumber(playerColumns[13]?.textContent),
      height: parseNumber(playerColumns[14]?.textContent),
      averageTrainingRatio: 0,
    },
    skills,
    parseNumber(playerColumns[12]?.textContent),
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
