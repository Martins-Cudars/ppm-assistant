import type { RatingSettings } from "@/types/Position";

export type StarTier = "empty" | "silver" | "gold" | "diamond";

export type RatingState = {
  /** Tier drawn in all five stars. */
  outer: StarTier;
  /** Tier drawn over the first `percentage` percent of the row. */
  inner: StarTier;
  percentage: number;
};

/** Tier thresholds and the percentage of the next tier. Pure, unit-tested. */
export const ratingState = (skill: number, settings: RatingSettings): RatingState => {
  const { low, medium, high } = settings;
  if (skill < low) {
    return { outer: "empty", inner: "silver", percentage: Math.min((skill / low) * 100, 100) };
  }
  if (skill < medium) {
    return {
      outer: "silver",
      inner: "gold",
      percentage: Math.min(((skill - low) / (medium - low)) * 100, 100),
    };
  }
  return {
    outer: "gold",
    inner: "diamond",
    percentage: Math.min(((skill - medium) / (high - medium)) * 100, 100),
  };
};

// Gradient stops copied from the old public/icons/star-*.svg files.
const FILLS: Record<StarTier, [string, string] | null> = {
  empty: null,
  silver: ["#C4C4C4", "#D9D9D9"],
  gold: ["#D1A83D", "#FFCF24"],
  diamond: ["#669DF0", "#306BC5"],
};

const STAR_PATH =
  "M250 24.236L305.177 194.055L305.402 194.746H306.129H484.686L340.23 299.699L339.642 300.127" +
  "L339.867 300.818L395.044 470.636L250.588 365.682L250 365.255L249.412 365.682L104.956 470.636" +
  "L160.133 300.818L160.358 300.127L159.77 299.699L15.3136 194.746H193.872H194.598L194.823 194.055" +
  "L250 24.236Z";

const STARS = 5;
const CELL = 500;

let instance = 0;
// Per-load token so two copies of this bundle in one tab cannot share ids.
const LOAD = Math.random().toString(36).slice(2, 7);

const row = (tier: StarTier, gradientPrefix: string, clip?: string): string => {
  // Filled stars have no outline. Empty stars have no fill, so they get a light grey
  // outline to stay visible; empty is only ever the outer row, never the clipped one.
  const stroke =
    tier === "empty" && !clip
      ? `stroke="#BDBDBD" vector-effect="non-scaling-stroke"`
      : `stroke="none"`;
  const fill = FILLS[tier] ? `url(#${gradientPrefix}${tier})` : "none";
  const stars = Array.from(
    { length: STARS },
    (_, i) =>
      `<path transform="translate(${i * CELL} 0)" d="${STAR_PATH}" fill="${fill}" ` +
      `${stroke}/>`
  ).join("");
  return clip ? `<g clip-path="url(#${clip})">${stars}</g>` : `<g>${stars}</g>`;
};

/**
 * One inline <svg> holding five stars: the outer tier everywhere, the inner tier
 * clipped to `percentage` percent of the row width. Sized by CSS (80x16 by default,
 * 40x8 in the lineup caption). Only empty stars have an outline (0.75px, 0.5px in
 * the lineup caption, set in CSS); it uses non-scaling-stroke so it keeps the same CSS
 * width at any viewBox scale, and the browser draws it at device resolution.
 * Gradient and clip ids are unique per call so several rows can share a page.
 */
export const ratingStarsSvg = (state: RatingState): string => {
  const id = `ppm-star-${LOAD}-${++instance}-`;
  const gradients = (["silver", "gold", "diamond"] as const)
    .filter((tier) => tier === state.outer || tier === state.inner)
    .map((tier) => {
      const [from, to] = FILLS[tier]!;
      return (
        `<radialGradient id="${id}${tier}" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" ` +
        `gradientTransform="translate(${CELL / 2} 271) rotate(90) scale(250)">` +
        `<stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></radialGradient>`
      );
    })
    .join("");
  const clipId = `${id}clip`;
  const width = (CELL * STARS * Math.max(0, Math.min(state.percentage, 100))) / 100;
  return (
    `<svg class="rating__stars" xmlns="http://www.w3.org/2000/svg" width="80" height="16" ` +
    `viewBox="0 0 ${CELL * STARS} ${CELL}" preserveAspectRatio="xMinYMid meet" aria-hidden="true">` +
    `<defs>${gradients}<clipPath id="${clipId}"><rect width="${width}" height="${CELL}"/></clipPath></defs>` +
    row(state.outer, id) +
    (width > 0 ? row(state.inner, id, clipId) : "") +
    `</svg>`
  );
};
