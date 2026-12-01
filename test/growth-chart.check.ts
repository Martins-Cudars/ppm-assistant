/**
 * Assertions for the profile growth charts' tooltip (src/components/growthChart.ts),
 * shared by hockey, soccer and basketball: a real Chart.js chart, built from
 * profileChartConfig() with a stub canvas, hovered at an age. See
 * test/README.md for how to run these.
 *
 * The case that matters: a 16.4-year-old hockey player's OR view (the
 * 2026-11 report). In "index" mode the tooltip at 17 paired the lines by
 * array position, so it showed "History (OR): 376" (his third history point)
 * and "Projected: 851" (the projection's point at 18). Every value the
 * tooltip shows must belong to the hovered age.
 */

import type { Chart, TooltipItem } from "chart.js";
import { profileChartConfig } from "@/components/growthChart";
import { orDatasets, orProjectionDataset, orReferenceDataset } from "@/components/growthMetric";
import * as hockey from "@/sports/hockey/growthPace";
import { relativeOrReference } from "@/sports/hockey/relativeSkillReference";
import { historyPoints } from "@/sports/hockey/skillHistoryChart";
import { SkillHistoryEntry } from "@/types/SkillHistory";
import { HockeySkills } from "@/sports/hockey/classes/HockeyPlayer";

let failures = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    console.log("PASS", name);
  } catch (e) {
    failures++;
    console.log("FAIL", name, "-", (e as Error).message);
  }
};
const ok = (condition: boolean, m: string) => {
  if (!condition) throw new Error(m);
};

const TODAY = Date.parse("2026-11-25T12:00:00Z");
Date.now = () => TODAY;
const iso = (daysAgo: number) => new Date(TODAY - daysAgo * 86_400_000).toISOString().slice(0, 10);

/**
 * A synthetic history shaped like the reported player's: 1.6 OR a day from
 * 351 at 15.66 to 484 today (16.4), skills on every day.
 */
const EXACT_AGE = 16 + 45 / 112;
const history: SkillHistoryEntry[] = Array.from({ length: 84 }, (_, i) => {
  const daysAgo = 83 - i;
  const or = 484 - 1.6 * daysAgo;
  const skills: HockeySkills = {
    goalie: 21,
    defence: 166 - (484 - or),
    offence: 44,
    shooting: 44,
    passing: 84,
    technical: 42,
    aggression: 83,
  };
  return { id: `p:${iso(daysAgo)}`, playerId: "p", date: iso(daysAgo), skills, capturedAt: "" };
});

// --- A real chart on a stub canvas -------------------------------------------------

/** A 2D context that accepts every call: Chart.js lays out and hit-tests without drawing. */
function stubCanvas(): HTMLCanvasElement {
  const canvas = { width: 800, height: 400, style: {} } as unknown as HTMLCanvasElement;
  const context = new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) =>
      key in target
        ? target[key]
        : key === "measureText"
          ? () => ({ width: 10 })
          : key === "canvas"
            ? canvas
            : () => undefined,
    set: (target, key, value) => {
      target[key] = value;
      return true;
    },
  });
  (canvas as unknown as { getContext: () => unknown }).getContext = () => context;
  return canvas;
}

async function orChart(): Promise<Chart> {
  const { default: ChartJs } = await import("chart.js/auto");
  const pace = hockey.measureOrPace(history, EXACT_AGE);
  const projection = orProjectionDataset(
    hockey.orProjectionPoints(484, EXACT_AGE, pace, 45),
    pace?.pace != null ? { value: pace.pace, provisional: pace.provisional } : null
  );
  ok(projection !== null, "the fixture has an OR projection");
  const config = profileChartConfig({
    datasets: [
      orReferenceDataset(relativeOrReference),
      ...orDatasets({ exactAge: EXACT_AGE, current: 484, history: historyPoints(history, EXACT_AGE, "or") }),
      projection!,
    ],
    range: { min: 15, max: 21 },
    metric: "or",
    onLegendClick: () => undefined,
  });
  config.options!.responsive = false;
  config.options!.animation = false;
  return new ChartJs(stubCanvas(), config);
}

/** The tooltip's lines when the mouse is at (age, OR), through Chart.js's own tooltip. */
function tooltipAt(chart: Chart, age: number, or: number): TooltipItem<"line">[] {
  const x = chart.scales.x.getPixelForValue(age);
  const y = chart.scales.y.getPixelForValue(or);
  const tooltip = chart.tooltip!;
  tooltip.handleEvent({ type: "mousemove", x, y, native: null } as never, false, true);
  return tooltip.dataPoints as TooltipItem<"line">[];
}

const describe = (items: TooltipItem<"line">[]) =>
  items.map((item) => `${item.dataset.label}@${(item.raw as { x: number }).x}=${(item.raw as { y: number }).y}`).join(", ");

const chart = await orChart();

check("tooltip at 17: the top-5% line and the projection at 17, no history", () => {
  const items = tooltipAt(chart, 17.03, 700);
  const labels = items.map((item) => item.dataset.label);
  ok(items.length === 2, `two lines: ${describe(items)}`);
  ok(items.every((item) => (item.raw as { x: number }).x === 17), `every value at 17: ${describe(items)}`);
  ok(!labels.includes("History (OR)"), `no history at 17: ${describe(items)}`);
  ok(labels.some((label) => label?.startsWith("Projected at own pace (OR")), `the projection: ${describe(items)}`);
});

check("tooltip at 20: the top-5% line and the projection at 20, no history", () => {
  const items = tooltipAt(chart, 19.98, 1200);
  ok(items.length === 2, `two lines: ${describe(items)}`);
  ok(items.every((item) => (item.raw as { x: number }).x === 20), `every value at 20: ${describe(items)}`);
});

check("tooltip at 15: only the top-5% line, not today's OR or the projection's start", () => {
  const items = tooltipAt(chart, 15.02, 400);
  ok(items.length === 1 && items[0].dataset.label === "Top 5% (OR)", describe(items));
});

check("tooltip on a history point: that point alone", () => {
  const point = historyPoints(history, EXACT_AGE, "or")[2];
  const items = tooltipAt(chart, point.x, point.y);
  ok(items.length === 1 && items[0].dataset.label === "History (OR)", describe(items));
  ok((items[0].raw as { y: number }).y === point.y, describe(items));
});

check("tooltip at today: today's OR and the projection's start, both at his age", () => {
  const items = tooltipAt(chart, EXACT_AGE, 484);
  ok(items.length >= 2, describe(items));
  ok(items.every((item) => (item.raw as { x: number }).x === EXACT_AGE), describe(items));
  ok(items.every((item) => (item.raw as { y: number }).y === 484), describe(items));
});

chart.destroy();

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILURE(S)`);
if (failures > 0) process.exitCode = 1;
