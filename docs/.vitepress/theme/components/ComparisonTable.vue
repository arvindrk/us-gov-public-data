<script setup lang="ts">
import { Check, Minus, X } from "@lucide/vue";
import { Badge } from "@/components/ui/badge";

type Rating = "good" | "partial" | "poor";

interface Cell {
  text: string;
  rating: Rating;
}

defineProps<{
  /** Column headings: this project first, then the alternatives. */
  columns: [string, string, string];
  rows: { feature: string; cells: [Cell, Cell, Cell] }[];
}>();

const icons = { good: Check, partial: Minus, poor: X };
const ratingLabels: Record<Rating, string> = { good: "Yes", partial: "Partly", poor: "No" };
const grid = "sm:grid sm:grid-cols-[8.5rem_minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)]";
</script>

<template>
  <!-- Built from boxes with table roles: the docs prose styles would restyle a real table. -->
  <div role="table" aria-label="How it compares" class="my-6 text-sm">
    <div role="row" class="hidden" :class="grid">
      <div role="columnheader"><span class="sr-only">Feature</span></div>
      <div
        v-for="(column, index) in columns"
        :key="column"
        role="columnheader"
        class="flex flex-col items-start justify-end gap-2 px-4 pb-4"
        :class="
          index === 0
            ? 'rounded-t-xl border-x border-t border-primary/40 bg-primary/5 pt-4 font-semibold'
            : 'font-medium text-muted-foreground'
        "
      >
        <Badge v-if="index === 0">This project</Badge>
        {{ column }}
      </div>
    </div>

    <div
      v-for="(row, rowIndex) in rows"
      :key="row.feature"
      role="row"
      class="mb-3 overflow-hidden rounded-xl border sm:mb-0 sm:overflow-visible sm:rounded-none sm:border-0"
      :class="grid"
    >
      <div
        role="rowheader"
        class="bg-muted px-4 py-2.5 font-semibold sm:border-t sm:bg-transparent sm:py-4 sm:pl-0"
      >
        {{ row.feature }}
      </div>
      <div
        v-for="(cell, index) in row.cells"
        :key="index"
        role="cell"
        class="flex items-start gap-2.5 border-t px-4 py-3 sm:py-4"
        :class="[
          index === 0
            ? 'bg-primary/5 font-medium sm:border-x sm:border-primary/40'
            : 'text-muted-foreground',
          index === 0 && rowIndex === rows.length - 1 && 'sm:rounded-b-xl sm:border-b',
        ]"
      >
        <span
          class="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full"
          :class="cell.rating === 'good' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'"
        >
          <component :is="icons[cell.rating]" aria-hidden="true" class="size-3" stroke-width="3" />
          <span class="sr-only">{{ ratingLabels[cell.rating] }}:</span>
        </span>
        <span>
          <span aria-hidden="true" class="block text-xs font-normal text-muted-foreground sm:hidden">
            {{ columns[index] }}
          </span>
          {{ cell.text }}
        </span>
      </div>
    </div>
  </div>
</template>
