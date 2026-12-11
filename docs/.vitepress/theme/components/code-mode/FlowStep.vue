<script setup lang="ts">
import type { Component } from "vue";

defineProps<{
  icon: Component;
  title: string;
  detail: string;
  /** Position in the flow, used to time the pulse that travels down the connectors. */
  step: number;
  value?: string;
  valueLabel?: string;
  accent?: boolean;
  last?: boolean;
}>();
</script>

<template>
  <div role="listitem" class="relative flex items-start gap-4 px-4">
    <span
      v-if="!last"
      aria-hidden="true"
      class="absolute top-9 -bottom-5 left-[calc(1rem+1.125rem)] w-px overflow-hidden bg-border"
    >
      <span
        class="block h-full w-full animate-flow bg-linear-to-b from-transparent via-primary to-transparent motion-reduce:hidden"
        :style="{ animationDelay: `${step * 0.5}s` }"
      />
    </span>
    <div
      class="flex size-9 shrink-0 items-center justify-center rounded-lg border"
      :class="accent ? 'border-transparent bg-primary text-primary-foreground' : 'bg-background'"
    >
      <component :is="icon" aria-hidden="true" class="size-4" />
    </div>
    <div class="min-w-0 flex-1 pt-0.5">
      <div class="font-medium">{{ title }}</div>
      <div class="text-muted-foreground">{{ detail }}</div>
    </div>
    <div v-if="value" class="shrink-0 pt-0.5 text-right">
      <div class="font-mono font-semibold">{{ value }}</div>
      <div class="text-xs text-muted-foreground">{{ valueLabel }}</div>
    </div>
  </div>
</template>
