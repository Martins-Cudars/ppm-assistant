import { loadLeagueReference } from "@/base/scout/leagueRelativeSkill";
import { ratingSettings } from "@/sports/hockey/settings";
import {
  renderComparison,
  renderPotentialBadge,
  renderPlayerRelativeSkill,
} from "@/base/render";
import {
  buildMarketCells,
  enhanceMarketAdverts,
  enhanceMarketTable,
  type MarketSpec,
} from "@/base/marketTable";
import { getCurrentSeasonDay } from "@/utils/dom";
import {
  HOCKEY_ADVERT_COLUMNS,
  HOCKEY_MARKET_COLUMNS,
  parseHockeyPlayerFromMarketRow,
  type HockeyMarketColumns,
} from "@/sports/hockey/parsers/marketRow";

/**
 * The market's added columns, on the main table and on the advert box:
 * Pos, Sk, Rating, Grd, Rel.
 */
const viewMarket = () => {
  const league = loadLeagueReference("hockey");
  const seasonDay = getCurrentSeasonDay();

  const table = document.getElementById("table-1");
  if (!table) {
    console.error("Table with id 'table-1' not found");
    return;
  }

  const spec = (columns: HockeyMarketColumns, idPrefix: string): MarketSpec => ({
    labels: ["Pos", "Sk", "Rating", "Grd", "Rel"],
    cells: columns.cells,
    buildCells: (row, index, rowClass) => {
      const player = parseHockeyPlayerFromMarketRow(
        row,
        columns,
        seasonDay,
        `${idPrefix}-${index}`
      );
      if (!player) return null;

      player.calculatePositions();
      player.calculatePositionTrainingQualities();

      const bestPosition = player.getBestPosition();
      // The grade at the position shown, like the profile and the training
      // page (not the best training quality over all positions).
      let potential;
      try {
        potential = player.getCurrentPositionTrainingQuality();
      } catch {
        potential = player.getBestPositionTrainingQuality();
      }

      return buildMarketCells(row, rowClass, {
        position: bestPosition.name,
        skill: bestPosition.ratingWithXp,
        rating: renderComparison(bestPosition.ratingWithXp, ratingSettings, bestPosition.name),
        gradeBadge: renderPotentialBadge(potential.totalTrainingQuality, "small"),
        relative: renderPlayerRelativeSkill(player, bestPosition.ratingWithXp, league),
      });
    },
  });

  enhanceMarketTable(table, spec(HOCKEY_MARKET_COLUMNS, "market-player"));
  enhanceMarketAdverts(spec(HOCKEY_ADVERT_COLUMNS, "market-advert"));
};

export default viewMarket;
