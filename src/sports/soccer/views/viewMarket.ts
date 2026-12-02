import { loadLeagueReference } from "@/base/scout/leagueRelativeSkill";
import { ratingSettings } from "@/sports/soccer/settings";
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
  SOCCER_ADVERT_COLUMNS,
  SOCCER_MARKET_COLUMNS,
  parseSoccerPlayerFromMarketRow,
  type SoccerMarketColumns,
} from "@/sports/soccer/parsers/marketRow";

/**
 * The market's added columns, on the main table and on the advert box:
 * Pos, Sk, Rating, Grd, Rel. The advert box is unverified for soccer.
 */
const viewMarket = () => {
  const league = loadLeagueReference("soccer");
  const seasonDay = getCurrentSeasonDay();

  const table = document.getElementById("table-1");
  if (!table) throw new Error("Table not found");

  const spec = (columns: SoccerMarketColumns, idPrefix: string): MarketSpec => ({
    labels: ["Pos", "Sk", "Rating", "Grd", "Rel"],
    cells: columns.cells,
    buildCells: (row, index, rowClass) => {
      const player = parseSoccerPlayerFromMarketRow(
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
        rating: renderComparison(bestPosition.ratingWithXp, ratingSettings),
        gradeBadge: renderPotentialBadge(potential.totalTrainingQuality, "small"),
        relative: renderPlayerRelativeSkill(player, bestPosition.ratingWithXp, league),
      });
    },
  });

  enhanceMarketTable(table, spec(SOCCER_MARKET_COLUMNS, "soccer-market"));
  enhanceMarketAdverts(spec(SOCCER_ADVERT_COLUMNS, "soccer-advert"));
};

export default viewMarket;
