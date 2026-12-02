import { renderTableCell, renderPotentialBadge } from "@/base/render";
import { SoccerPlayerPositionName } from "@/sports/soccer/classes/SoccerPlayer";
import { parseSoccerPlayerFromTrainingRow } from "@/sports/soccer/parsers/trainingRow";
import { getCurrentSeasonDay } from "@/utils/dom";

const viewTraining = () => {
  const table = document.getElementById("table-1");
  if (!table) return;

  const tableHeads = table.querySelectorAll("thead");
  const tableBody = table.querySelector("tbody");
  if (!tableBody) return;

  const playerRows = tableBody.querySelectorAll("tr");
  const seasonDay = getCurrentSeasonDay();

  tableHeads.forEach((head) => {
    head.querySelector("tr")?.appendChild(renderTableCell("Grd", "th1"));
  });

  playerRows.forEach((playerRow, index) => {
    const rowClass = index % 2 === 0 ? "tr1" : "tr0";

    const player = parseSoccerPlayerFromTrainingRow(
      playerRow as HTMLTableRowElement,
      index,
      seasonDay
    );
    if (!player) return;
    player.calculatePositions();
    player.calculatePositionTrainingQualities();

    const bestPosition = player.getBestPosition();
    const bestPotential =
      player.getPositionTrainingQuality(
        bestPosition.name as SoccerPlayerPositionName
      ) ??
      player.getBestPositionTrainingQuality();

    const potentialBadge = renderPotentialBadge(
      bestPotential.totalTrainingQuality,
      "small"
    );
    const potentialTd = document.createElement("td");
    potentialTd.classList.add(`${rowClass}td1`);
    potentialTd.classList.add("td-center");
    potentialTd.appendChild(potentialBadge);

    playerRow.appendChild(potentialTd);
  });
};

export default viewTraining;
