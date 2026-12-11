<script setup lang="ts">
import { computed, ref } from "vue";
import DocFigure from "@/components/DocFigure.vue";

interface Scenario {
  name: string;
  /** Tool response size as written in the docs, for example "5.0 MB". */
  before: string;
  /** Code mode output size, for example "194 B". */
  after: string;
  /** Measured reduction, for example "99.9%". The rounded sizes above cannot reproduce it. */
  reduction: string;
}

const props = defineProps<{
  scenarios: Scenario[];
  /** Combined sizes across every scenario. */
  total: Omit<Scenario, "name">;
}>();

const UNITS: Record<string, number> = { B: 1, KB: 1024, MB: 1024 ** 2 };
const AXIS_MIN = 10;
const AXIS_MAX = 10 * UNITS.MB;
const TICKS = [
  { bytes: AXIS_MIN, label: "10 B" },
  { bytes: UNITS.KB, label: "1 KB" },
  { bytes: 100 * UNITS.KB, label: "100 KB" },
  { bytes: AXIS_MAX, label: "10 MB" },
];

function toBytes(size: string): number {
  const match = /^([\d.]+)\s*(B|KB|MB)$/.exec(size.trim());
  return match ? Number(match[1]) * UNITS[match[2]] : Number.NaN;
}

/** Position along the logarithmic axis, as a percentage. */
function position(bytes: number): number {
  const span = Math.log10(AXIS_MAX) - Math.log10(AXIS_MIN);
  return ((Math.log10(bytes) - Math.log10(AXIS_MIN)) / span) * 100;
}

const rows = computed(() =>
  props.scenarios
    .map(scenario => ({ ...scenario, beforeBytes: toBytes(scenario.before), afterBytes: toBytes(scenario.after) }))
    .filter(row => row.beforeBytes > 0 && row.afterBytes > 0)
    .sort((a, b) => b.beforeBytes - a.beforeBytes)
    .map(row => ({ ...row, from: position(row.afterBytes), to: position(row.beforeBytes) })),
);

const active = ref<(typeof rows.value)[number]>();
</script>

<template>
  <DocFigure
    title="Response size before and after code mode"
    description="One row per benchmark scenario, largest response first. Sizes are on a logarithmic scale."
  >
    <div class="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
      <span class="inline-flex items-center gap-1.5">
        <span class="size-2.5 rounded-full bg-primary" />
        Code mode output
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span class="size-2.5 rounded-full border-2 border-chart-muted" />
        Tool response
      </span>
    </div>

    <div class="mt-3" @mouseleave="active = undefined">
      <div
        v-for="row in rows"
        :key="row.name"
        tabindex="0"
        class="group grid rounded-md px-2 outline-none hover:bg-muted/60 focus-visible:bg-muted/60 sm:grid-cols-[13rem_1fr] sm:gap-x-4"
        @mouseenter="active = row"
        @focus="active = row"
        @blur="active = undefined"
      >
        <div class="pt-2 text-[0.8125rem] leading-snug sm:py-2">{{ row.name }}</div>
        <div class="relative mx-1.5 h-7 sm:h-auto sm:min-h-8">
          <span
            v-for="tick in TICKS"
            :key="tick.label"
            aria-hidden="true"
            class="absolute inset-y-0 w-px bg-border"
            :style="{ left: `${position(tick.bytes)}%` }"
          />
          <span
            class="absolute top-1/2 h-0.5 -translate-y-1/2 bg-chart-muted/50"
            :style="{ left: `${row.from}%`, width: `${row.to - row.from}%` }"
          />
          <span
            class="absolute top-1/2 size-2.5 -translate-1/2 rounded-full border-2 border-chart-muted bg-card ring-2 ring-card transition-transform group-hover:scale-125 group-focus-visible:scale-125"
            :style="{ left: `${row.to}%` }"
          />
          <span
            class="absolute top-1/2 size-2.5 -translate-1/2 rounded-full bg-primary ring-2 ring-card transition-transform group-hover:scale-125 group-focus-visible:scale-125"
            :style="{ left: `${row.from}%` }"
          />
        </div>
      </div>

      <div aria-hidden="true" class="grid px-2 sm:grid-cols-[13rem_1fr] sm:gap-x-4">
        <div class="hidden sm:block" />
        <div class="relative mx-1.5 mt-1.5 h-4 text-xs text-muted-foreground tabular-nums">
          <span
            v-for="(tick, index) in TICKS"
            :key="tick.label"
            class="absolute whitespace-nowrap"
            :class="index === 0 ? '' : index === TICKS.length - 1 ? '-translate-x-full' : '-translate-x-1/2'"
            :style="{ left: `${position(tick.bytes)}%` }"
          >
            {{ tick.label }}
          </span>
        </div>
      </div>
    </div>

    <div aria-live="polite" class="mt-4 rounded-md border bg-muted/50 px-3 py-2 text-xs">
      <template v-if="active">
        <span class="font-mono font-semibold">{{ active.before }} → {{ active.after }}</span>
        <span class="text-muted-foreground"> · {{ active.reduction }} smaller · {{ active.name }}</span>
      </template>
      <template v-else>
        <span class="font-mono font-semibold">{{ total.before }} → {{ total.after }}</span>
        <span class="text-muted-foreground"> · {{ total.reduction }} smaller · all {{ rows.length }} scenarios combined. Hover or focus a row for its numbers.</span>
      </template>
    </div>
  </DocFigure>
</template>
