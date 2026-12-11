<script setup lang="ts">
import { computed } from "vue";
import DocFigure from "@/components/DocFigure.vue";

const props = defineProps<{
  /** Total tokens without code mode. */
  before: number;
  /** Total tokens with code mode. */
  after: number;
  /** Largest single call, already formatted, for example "1.3M". */
  largestBefore: string;
  largestAfter: string;
  scenarios: number;
}>();

const format = new Intl.NumberFormat("en-US").format;
const ratio = computed(() => Math.floor(props.before / props.after));
const rows = computed(() => [
  { label: "Without code mode", value: props.before, largest: props.largestBefore, accent: false },
  { label: "With code mode", value: props.after, largest: props.largestAfter, accent: true },
]);
</script>

<template>
  <DocFigure
    title="Token impact"
    :description="`Tokens entering the model across ${scenarios} benchmark scenarios, at about 4 characters per token.`"
  >
    <div class="grid items-center gap-x-10 gap-y-6 sm:grid-cols-[auto_1fr]">
      <div>
        <div class="text-5xl font-bold tracking-tight">{{ format(ratio) }}×</div>
        <div class="mt-1 text-muted-foreground">fewer tokens with code mode</div>
      </div>
      <div class="flex flex-col gap-5">
        <div v-for="row in rows" :key="row.label">
          <div class="flex items-baseline justify-between gap-4">
            <span class="font-medium">{{ row.label }}</span>
            <span class="font-mono">
              {{ format(row.value) }}
              <span class="text-muted-foreground">tokens</span>
            </span>
          </div>
          <div class="mt-2 h-2.5">
            <div
              class="h-full min-w-0.5 rounded-r-[4px]"
              :class="row.accent ? 'bg-primary' : 'bg-chart-muted'"
              :style="{ width: `${(row.value / before) * 100}%` }"
            />
          </div>
          <div class="mt-1.5 text-xs text-muted-foreground">Largest single call: {{ row.largest }} tokens</div>
        </div>
      </div>
    </div>
  </DocFigure>
</template>
