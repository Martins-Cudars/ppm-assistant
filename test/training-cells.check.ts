/**
 * Assertions for base/trainingCells.ts (the skill reader the hockey, soccer and
 * basketball training rows share) - see test/README.md.
 */

import { readCellQuality, readTrainingSkill } from "@/base/trainingCells";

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

const eq = (a: unknown, b: unknown, m = "") => {
  if (a !== b) throw new Error(`${m} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
};

const tail = '<br><span style="font-size: 0px; display: none;">a</span><div>50</div>';
const cell = (html: string) => ({ innerHTML: html });

check("bare text, span, <strong> and coloured-span skills", () => {
  eq(readTrainingSkill(cell(`104<span class="kva">88</span>${tail}`)), 104, "bare");
  eq(readTrainingSkill(cell(`<span>28</span><span class="kva">69</span>${tail}`)), 28, "span");
  eq(readTrainingSkill(cell(`<span style="color: ;"><strong>609</strong></span><span class="kva">69</span>${tail}`)), 609, "strong");
  eq(readTrainingSkill(cell(`<span style="color: #0000BB;">104</span><span class="kva">71</span>${tail}`)), 104, "colour digits in the attribute");
});

check("the first run of digits, not all digits joined ('148 (+1)')", () => {
  eq(readTrainingSkill(cell(`148 (+1)<span class="kva">88</span>${tail}`)), 148, "text");
  eq(readTrainingSkill(cell(`<span>148</span> <small>(+1)</small><span class="kva">88</span>${tail}`)), 148, "small");
});

check("a .kva span with extra attributes or classes is still found", () => {
  eq(readTrainingSkill(cell(`104<span id="q" class="kva hot" title="x">88</span>${tail}`)), 104, "attrs");
  eq(readTrainingSkill(cell(`104<span class='kva'>88</span>${tail}`)), 104, "single quotes");
});

check("without a .kva span it stops at the <br>, never reading the whole cell", () => {
  eq(readTrainingSkill(cell("104<br>77<div>50</div>")), 104, "br");
  eq(readTrainingSkill(cell("104 77 50")), 0, "no markers");
  eq(readTrainingSkill(undefined), 0, "no cell");
});

check("readCellQuality reads the .kva number, through tags and whitespace, null without one", () => {
  eq(readCellQuality(cell(`104<span class="kva">88</span>`)), 88, "plain");
  eq(readCellQuality(cell(`104<span class="kva"><b>88</b></span>`)), 88, "tag inside");
  eq(readCellQuality(cell(`104<span class="kva"> 88 </span>`)), 88, "spaces");
  eq(readCellQuality(cell(`104<span class="kva" id="q">88</span>`)), 88, "attrs");
  eq(readCellQuality(cell(`197`)), null, "no kva");
  eq(readCellQuality(cell(`104<span class="kva"></span>77`)), null, "empty kva does not read what follows");
});

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILED`);
if (failures > 0) process.exit(1);
