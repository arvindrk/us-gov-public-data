<script setup lang="ts">
import { Check, X } from "@lucide/vue";

withDefaults(
  defineProps<{
    /** Accessible name for the table. */
    label: string;
    rows: { label: string; hint?: string; before: string; after: string; afterNote?: string }[];
    before?: string;
    after?: string;
    /** Larger values, for a headline comparison. */
    large?: boolean;
  }>(),
  { before: "Without code mode", after: "With code mode" },
);

const columns = "grid-cols-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]";
</script>

<template>
  <!-- Built from boxes with table roles: the docs prose styles would restyle a real table. -->
  <div role="table" :aria-label="label" class="my-6 text-sm">
    <div role="row" class="hidden sm:grid" :class="columns">
      <div role="columnheader"><span class="sr-only">Measure</span></div>
      <div role="columnheader" class="flex items-end px-4 pb-3 font-medium text-muted-foreground">{{ before }}</div>
      <div
        role="columnheader"
        class="flex items-end rounded-t-xl border-x border-t border-primary/40 bg-primary/5 px-4 pt-4 pb-3 font-semibold text-brand"
      >
        {{ after }}
      </div>
    </div>

    <div
      v-for="(row, index) in rows"
      :key="row.label"
      role="row"
      class="mb-3 grid overflow-hidden rounded-xl border sm:mb-0 sm:overflow-visible sm:rounded-none sm:border-0"
      :class="columns"
    >
      <div
        role="rowheader"
        class="col-span-2 bg-muted px-4 py-2.5 sm:col-span-1 sm:flex sm:flex-col sm:justify-center sm:border-t sm:bg-transparent sm:py-4 sm:pl-0"
      >
        <div class="font-semibold">{{ row.label }}</div>
        <div v-if="row.hint" class="text-xs text-muted-foreground">{{ row.hint }}</div>
      </div>

      <div role="cell" class="flex items-start gap-2.5 border-t px-4 py-3 text-muted-foreground sm:items-center sm:py-4">
        <span class="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive sm:mt-0">
          <X aria-hidden="true" class="size-3" stroke-width="3" />
        </span>
        <span>
          <span aria-hidden="true" class="block text-xs sm:hidden">{{ before }}</span>
          <span class="font-medium tabular-nums" :class="large && 'text-xl sm:text-2xl'">{{ row.before }}</span>
        </span>
      </div>

      <div
        role="cell"
        class="flex items-start gap-2.5 border-t border-l bg-primary/5 px-4 py-3 sm:items-center sm:border-x sm:border-primary/40 sm:py-4"
        :class="index === rows.length - 1 && 'sm:rounded-b-xl sm:border-b'"
      >
        <span class="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground sm:mt-0">
          <Check aria-hidden="true" class="size-3" stroke-width="3" />
        </span>
        <span>
          <span aria-hidden="true" class="block text-xs text-muted-foreground sm:hidden">{{ after }}</span>
          <span class="font-bold text-brand tabular-nums" :class="large && 'text-xl sm:text-2xl'">{{ row.after }}</span>
          <span v-if="row.afterNote" class="block text-xs text-muted-foreground">{{ row.afterNote }}</span>
        </span>
      </div>
    </div>
  </div>
</template>
