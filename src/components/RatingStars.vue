<script setup lang="ts">
import { computed } from "vue";
import { RatingSettings } from "@/types/Position";
import { ratingState, ratingStarsSvg } from "@/base/ratingStars";

const props = defineProps<{
  skill: number;
  settings: RatingSettings;
}>();

const svg = computed(() => ratingStarsSvg(ratingState(props.skill, props.settings)));
</script>

<template>
  <span class="rating" v-html="svg"></span>
</template>

<style scoped>
/* The star row is an inline <svg> (see base/ratingStars.ts), not a tiled
   background image, so it stays crisp at fractional DPR and browser zoom.
   The 80x16 size matches the old row. */
.rating {
  display: inline-block;
  width: 80px;
  height: 16px;
  line-height: 0;
  vertical-align: middle;
}

.rating :deep(svg) {
  display: block;
  width: 80px;
  height: 16px;
  overflow: hidden;
}

.rating :deep(path) {
  stroke-width: 0.75px;
}
</style>
