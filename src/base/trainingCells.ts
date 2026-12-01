/**
 * Readers for the training page's skill cells, shared by hockey and soccer.
 *
 * A skill cell is `[<span style="color:..">]148[</span>]<span class="kva">88</span><br>...`:
 * the skill (bare text, or wrapped in a coloured span or <strong>) comes before
 * the .kva training quality. Reading `span:first-child` is wrong for the bare
 * form - it matches the .kva span and returns the quality as the skill.
 */

const KVA = '<span class="kva">';

/** The skill: the first number in the cell's markup before the .kva span, tags (and the colours in their attributes) stripped. */
export function readTrainingSkill(cell: { innerHTML: string } | undefined): number {
  const html = cell?.innerHTML ?? "";
  const end = html.indexOf(KVA);
  const before = (end === -1 ? html : html.slice(0, end)).replace(/<[^>]*>/g, "");
  const parsed = parseInt(before.replace(/[^\d-]/g, ""));
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** A .kva element's text as a number. */
export function readQuality(el: { textContent: string | null } | undefined): number {
  const parsed = parseInt(el?.textContent ?? "");
  return Number.isNaN(parsed) ? 0 : parsed;
}
