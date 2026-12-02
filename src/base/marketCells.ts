/**
 * Pure readers for the transfer-market tables (the main table and the advert
 * box), shared by hockey, soccer and basketball. No DOM calls beyond what a
 * cell's innerHTML / textContent offer, so they run in the node checks.
 */

export type MarketCell = {
  innerHTML: string;
  textContent: string | null;
  colSpan?: number;
};

const decode = (text: string) =>
  text
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

/**
 * The player's id and name from the name cell: the link whose address has a
 * numeric `data=` (the country flag's is `data=lva`). In the advert box that
 * link is the ad-system action URL, with the player's page inside its
 * `return_page` parameter (`...speletajs.html%3Fdata%3D22901533`). Null when
 * there is no such link.
 */
export function readPlayerLink(
  cell: { innerHTML: string } | undefined
): { id: string; name: string } | null {
  const html = cell?.innerHTML ?? "";
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = decode(match[1].match(/href\s*=\s*["']([^"']*)["']/i)?.[1] ?? "");
    const id = href.match(/(?:[?&]|%3F|%26)data(?:=|%3D)(\d+)/i)?.[1];
    if (!id) continue;
    const name = decode(match[2].replace(/<[^>]*>/g, "")).trim();
    if (name) return { id, name };
  }
  return null;
}

/** A cell's text as an integer, 0 when it isn't one. */
export function readCellNumber(cell: { textContent: string | null } | undefined): number {
  const parsed = parseInt(cell?.textContent ?? "");
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** Career longevity from a "2/6" cell, 0 when unreadable. */
export function readCareerLongevity(
  cell: { textContent: string | null } | undefined
): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  const digit = parseInt((cell?.textContent ?? "").trim().charAt(0));
  return (Number.isNaN(digit) || digit > 6 ? 0 : digit) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
}

/** Columns a row spans, counting colspan: it has to equal its header's cell count. */
export function rowGridWidth(cells: { colSpan?: number }[]): number {
  return cells.reduce((sum, cell) => sum + (cell.colSpan && cell.colSpan > 1 ? cell.colSpan : 1), 0);
}

/**
 * Whether a body row has the shape the parsers expect: `expectedCells` cells
 * and a grid as wide as its header. `nameSpan` is the name cell's colspan (2
 * in the advert box, where it sits under a star column).
 */
export function marketRowShapeMatches(
  cells: { colSpan?: number }[],
  expectedCells: number,
  headerCells: number,
  nameSpan = 1
): boolean {
  return (
    cells.length === expectedCells &&
    (cells[0]?.colSpan ?? 1) === nameSpan &&
    rowGridWidth(cells) === headerCells
  );
}
