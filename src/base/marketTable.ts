import { renderTableCell } from "@/base/render";
import { marketRowShapeMatches, rowGridWidth } from "@/base/marketCells";

/**
 * What a sport's market view adds to a table, shared by the main market table
 * and the advert box (the paid "featured player" box above it).
 */
export type MarketSpec = {
  /** Header cell labels, appended to every header row (thead and tfoot). */
  labels: string[];
  /** The td count of a player row (the advert's header is one cell wider: a star column). */
  cells: number;
  /**
   * The cells to append to one player row, or null when the row doesn't parse.
   * Must not touch the DOM: a table's header only grows when every row built.
   * `rowClass` is "tr1" / "tr0", read from the row's own cells so an advert row
   * matches its stripe.
   */
  buildCells: (row: HTMLTableRowElement, index: number, rowClass: string) => HTMLTableCellElement[] | null;
};

/** 1 or 2: the tone a cell's class ends in (th1 / tr0td2 -> 2). */
const toneOf = (cell: Element | null | undefined): number | null => {
  const match = cell?.className.match(/(?:th|td)([12])\b/);
  return match ? Number(match[1]) : null;
};

/** The row's stripe class ("tr1" / "tr0") from its first cell, else by position. */
const stripeOf = (row: Element, index: number): string =>
  row.querySelector("td")?.className.match(/\b(tr[01])td[12]\b/)?.[1] ?? (index % 2 === 0 ? "tr1" : "tr0");

/**
 * Append the labels to one header row, alternating the two header tones from
 * the row's last cell so the new cells continue its stripe (a plain footer
 * row, whose cells have no tone class, gets plain cells).
 */
const appendHeaderCells = (row: Element, labels: string[]) => {
  const last = row.lastElementChild;
  let tone = toneOf(last);
  labels.forEach((label) => {
    if (tone === null) {
      const cell = renderTableCell(label, "th1");
      cell.removeAttribute("class");
      row.appendChild(cell);
      return;
    }
    tone = tone === 1 ? 2 : 1;
    row.appendChild(renderTableCell(label, `th${tone}`));
  });
};

/**
 * Append the sport's cells to a table's header and footer rows, but only to
 * rows that are as wide as the body (`columns`, colspans counted). A narrower
 * or wider row (a pager, a legend, a grouping row) has its last cell widened
 * instead so it still spans the table.
 */
const addHeaderCells = (table: Element, labels: string[], columns: number) => {
  table.querySelectorAll("thead tr, tfoot tr").forEach((row) => {
    if (row.children.length === 0) return;
    if (rowGridWidth(Array.from(row.children) as HTMLTableCellElement[]) === columns) {
      appendHeaderCells(row, labels);
    } else {
      const last = row.lastElementChild as HTMLTableCellElement;
      last.colSpan = (last.colSpan || 1) + labels.length;
    }
  });
};

/**
 * Enhance the main market table. A row that doesn't parse gets an empty
 * spacer cell instead, so the rest still line up with the header.
 */
export const enhanceMarketTable = (table: Element, spec: MarketSpec) => {
  const rows = Array.from(table.querySelector("tbody")?.querySelectorAll("tr") ?? []);
  addHeaderCells(table, spec.labels, spec.cells);

  rows.forEach((row, index) => {
    let cells: HTMLTableCellElement[] | null = null;
    try {
      cells = spec.buildCells(row, index, stripeOf(row, index));
    } catch (error) {
      console.error("[PPM Assistant] Market row skipped:", error);
    }
    if (cells) {
      cells.forEach((cell) => row.appendChild(cell));
    } else {
      const spacer = document.createElement("td");
      spacer.colSpan = spec.labels.length;
      row.appendChild(spacer);
    }
  });
};

/**
 * Enhance the advert box's player table(s). All-or-nothing per table: unless
 * the header, every row's shape and every row's parse agree, the table is left
 * exactly as it was. Never throws - a failure here must not stop the main
 * table's enhancement.
 *
 * The advert's name cell has colspan=2 under a star column that only the header
 * has, so a row's grid is one wider than its td count. The box's second table
 * (the "advertise your player" footer row) has no thead and is never
 * parsed or given a badge; when the player table grew, its last cell is
 * widened by the same number of columns so it still spans.
 */
export const enhanceMarketAdverts = (spec: MarketSpec) => {
  try {
    document.querySelectorAll("div.ppm_ads_box_market").forEach((box) => {
      const tables = Array.from(box.querySelectorAll("table"));
      const enhanced = tables.filter((table) => enhanceAdvertTable(table, spec));
      if (enhanced.length === 0) return;
      // Only the box's own other tables (not the player table, not nested ones).
      Array.from(box.children)
        .filter((el): el is HTMLTableElement => el.tagName === "TABLE" && !enhanced.includes(el as HTMLTableElement))
        .filter((table) => !table.querySelector(":scope > thead"))
        .forEach((table) => widenFooterTable(table, spec.labels.length));
    });
  } catch (error) {
    console.error("[PPM Assistant] Market adverts skipped:", error);
  }
};

const enhanceAdvertTable = (table: Element, spec: MarketSpec): boolean => {
  try {
    const headRow = table.querySelector("thead tr");
    const rows = Array.from(table.querySelector("tbody")?.querySelectorAll("tr") ?? []);
    if (!headRow || rows.length === 0) return false;

    const headerCells = headRow.children.length;
    const built: HTMLTableCellElement[][] = [];
    for (const [index, row] of rows.entries()) {
      const tds = Array.from(row.querySelectorAll("td"));
      if (!marketRowShapeMatches(tds, spec.cells, headerCells, 2)) return false;
      const cells = spec.buildCells(row as HTMLTableRowElement, index, stripeOf(row, index));
      if (!cells || cells.length !== spec.labels.length) return false;
      built.push(cells);
    }

    addHeaderCells(table, spec.labels, spec.cells + 1);
    rows.forEach((row, index) => built[index].forEach((cell) => row.appendChild(cell)));
    return true;
  } catch (error) {
    console.error("[PPM Assistant] Market advert table skipped:", error);
    return false;
  }
};

/** Keep the footer table spanning: its last cell takes the added columns. */
const widenFooterTable = (table: Element, added: number) => {
  table.querySelectorAll(":scope > tbody > tr, :scope > tr").forEach((row) => {
    const last = row.lastElementChild as HTMLTableCellElement | null;
    if (last) last.colSpan = (last.colSpan || 1) + added;
  });
};

/**
 * The `${rowClass}td1` / `td2` classes for the `count` cells appended to a row,
 * continuing the stripe from the row's last cell (a plain row starts at td1).
 */
export const appendedCellClasses = (
  row: Element,
  rowClass: string,
  count: number
): string[] => {
  let tone = toneOf(row.lastElementChild);
  return Array.from({ length: count }, () => {
    tone = tone === 1 ? 2 : 1;
    return `${rowClass}td${tone}`;
  });
};

/**
 * The five cells every sport appends to a player row, in header order: the
 * best position, its rating with experience, that rating compared with the
 * league, the training-quality badge, and the relative skill.
 */
export const buildMarketCells = (
  row: Element,
  rowClass: string,
  parts: {
    position: string;
    skill: number;
    rating: HTMLElement;
    gradeBadge: HTMLElement;
    relative: HTMLElement;
  }
): HTMLTableCellElement[] => {
  const classes = appendedCellClasses(row, rowClass, 5);
  const cell = (index: number, ...content: (string | HTMLElement)[]) => {
    const td = document.createElement("td");
    td.classList.add(classes[index]);
    content.forEach((part) =>
      typeof part === "string" ? (td.textContent = part) : td.appendChild(part)
    );
    return td;
  };
  const grade = cell(3, parts.gradeBadge);
  grade.classList.add("td-center");
  return [
    cell(0, parts.position),
    cell(1, String(parts.skill)),
    cell(2, parts.rating),
    grade,
    cell(4, parts.relative),
  ];
};
