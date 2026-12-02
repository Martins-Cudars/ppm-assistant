import { getCurrentSeasonDay } from "@/utils/dom";
import { loadLeagueReference } from "@/base/scout/leagueRelativeSkill";
import { ratingSettings } from "@/sports/basketball/settings";
import {
  BASKETBALL_ADVERT_COLUMNS,
  BASKETBALL_MARKET_COLUMNS,
  parseBasketballPlayerFromMarketRow,
  type BasketballMarketColumns,
} from "@/sports/basketball/parsers/playerRows";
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

/**
 * The market's added columns, on the main table and on the advert box:
 * POS, SK, RATING, TRN, REL. The advert box is unverified for basketball.
 */
const viewMarket = () => {
  const league = loadLeagueReference("basketball");
  const table = document.getElementById("table-1");
  if (!table) {
    console.error("Table with id 'table-1' not found");
    return;
  }

  // Read once for the page, not per row.
  const seasonDay = getCurrentSeasonDay();

  const spec = (columns: BasketballMarketColumns, idPrefix: string): MarketSpec => ({
    labels: ["POS", "SK", "RATING", "TRN", "REL"],
    cells: columns.cells,
    buildCells: (row, index, rowClass) => {
      const player = parseBasketballPlayerFromMarketRow(
        row,
        seasonDay,
        columns,
        `${idPrefix}-${index}`
      );
      if (!player) return null;

      player.calculatePositions();
      player.calculatePositionTrainingQualities();

      const bestPosition = player.getBestPosition();
      let potential;
      try {
        potential = player.getCurrentPositionTrainingQuality();
      } catch {
        potential = player.getBestPositionTrainingQuality();
      }

      return buildMarketCells(row, rowClass, {
        position: bestPosition.name,
        skill: bestPosition.ratingWithXp,
        rating: renderComparison(bestPosition.ratingWithXp, ratingSettings),
        gradeBadge: renderPotentialBadge(potential.totalTrainingQuality, "small"),
        relative: renderPlayerRelativeSkill(player, bestPosition.ratingWithXp, league),
      });
    },
  });

  enhanceMarketTable(table, spec(BASKETBALL_MARKET_COLUMNS, "basketball-market"));
  enhanceMarketAdverts(spec(BASKETBALL_ADVERT_COLUMNS, "basketball-advert"));
};

export default viewMarket;
