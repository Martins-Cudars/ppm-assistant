/**
 * Readers for the training page's skill cells, shared by hockey and soccer.
 *
 * A skill cell is `[<span style="color:..">]148[</span>]<span class="kva">88</span><br>...`:
 * the skill (bare text, or wrapped in a coloured span or <strong>) comes before
 * the .kva training quality. Reading `span:first-child` is wrong for the bare
 * form - it matches the .kva span and returns the quality as the skill.
 */

/** The opening tag of the .kva span: class list contains kva, other attributes allowed. */
const KVA_SPAN = /<span\b[^>]*\sclass\s*=\s*["'](?:[^"']*\s)?kva(?:\s[^"']*)?["'][^>]*>/i;

/**
 * The skill: the first run of digits in the cell's markup before the .kva span
 * (or before the <br> when there is none), tags and the colours in their
 * attributes stripped. Never the whole cell, which also holds the quality and
 * the training ratio.
 */
export function readTrainingSkill(cell: { innerHTML: string } | undefined): number {
  const html = cell?.innerHTML ?? "";
  const kva = html.search(KVA_SPAN);
  const end = kva !== -1 ? kva : html.search(/<br\b/i);
  if (end === -1) return 0;
  const before = html.slice(0, end).replace(/<[^>]*>/g, "");
  const parsed = parseInt(before.match(/-?\d+/)?.[0] ?? "");
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** A .kva element's text as a number. */
export function readQuality(el: { textContent: string | null } | undefined): number {
  const parsed = parseInt(el?.textContent ?? "");
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * The training quality in one skill cell: the number inside its .kva span, or
 * null when the cell has none (the advert box has none on Pie / KR / VP, and a
 * layout change must not read as quality 0).
 */
export function readCellQuality(cell: { innerHTML: string } | undefined): number | null {
  const html = cell?.innerHTML ?? "";
  const open = html.match(KVA_SPAN);
  if (!open || open.index === undefined) return null;
  const rest = html.slice(open.index + open[0].length);
  const close = rest.search(/<\/span>/i);
  const inner = close === -1 ? rest : rest.slice(0, close);
  const parsed = parseInt(inner.replace(/<[^>]*>/g, "").trim());
  return Number.isNaN(parsed) ? null : parsed;
}
