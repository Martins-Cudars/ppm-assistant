import { renderTableCell, renderPotentialBadge } from "@/base/render";
import { HockeyPlayer } from "@/sports/hockey/classes/HockeyPlayer";
import { parseHockeyPlayerFromTrainingRow } from "@/sports/hockey/parsers/trainingRow";
import { getCurrentSeasonDay } from "@/utils/dom";
import { collectBatchPlayerData } from "@/services/dataCollector";

const viewTraining = () => {
  const table = document.getElementById("table-1");
  if (!table) return;

  const tableHeads = table.querySelectorAll("thead");

  const tableBody = table.querySelector("tbody");
  if (!tableBody) return;

  const playerRows = tableBody.querySelectorAll("tr");

  tableHeads.forEach((head) => {
    head.querySelector("tr")?.appendChild(renderTableCell("Grd", "th1"));
  });

  const players: HockeyPlayer[] = [];
  const seasonDay = getCurrentSeasonDay();

  playerRows.forEach((playerRow, index) => {
    const rowClass = index % 2 === 0 ? "tr1" : "tr0";

    const hockeyPlayer = parseHockeyPlayerFromTrainingRow(
      playerRow as HTMLTableRowElement,
      seasonDay
    );

    if (hockeyPlayer) {
      hockeyPlayer.calculatePositions();
      hockeyPlayer.calculatePositionTrainingQualities();
      // The current position, like the profile (not the best of all positions).
      // One bad row must not stop the other badges and the cache update.
      let bestPotential;
      try {
        bestPotential = hockeyPlayer.getCurrentPositionTrainingQuality();
      } catch {
        bestPotential = hockeyPlayer.getBestPositionTrainingQuality();
      }

      const potentialBadge = renderPotentialBadge(
        bestPotential.totalTrainingQuality,
        "small"
      );
      const potentialTd = document.createElement("td");
      potentialTd.classList.add(`${rowClass}td1`);
      potentialTd.classList.add("td-center");
      potentialTd.appendChild(potentialBadge);

      playerRow.appendChild(potentialTd);

      players.push(hockeyPlayer);
    }
  });

  // Collect and cache player data from training view
  if (players.length > 0) {
    collectBatchPlayerData(players, "PlayerTraining");
  }
};

export default viewTraining;
