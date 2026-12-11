<script setup lang="ts">
import { Check, CornerDownRight } from "@lucide/vue";

defineProps<{
  /** The accent panel is the code mode side. */
  panels: { title: string; accent?: boolean; items: string[] }[];
}>();
</script>

<template>
  <div class="my-6 grid gap-3 text-sm sm:grid-cols-2">
    <div
      v-for="panel in panels"
      :key="panel.title"
      role="group"
      :aria-label="panel.title"
      class="rounded-xl border px-5 py-4"
      :class="panel.accent ? 'border-primary/40 bg-primary/5' : 'bg-card'"
    >
      <div class="font-semibold" :class="panel.accent && 'text-brand'">{{ panel.title }}</div>
      <div role="list" class="mt-3 flex flex-col gap-2.5">
        <div v-for="item in panel.items" :key="item" role="listitem" class="flex items-start gap-2.5">
          <span
            v-if="panel.accent"
            class="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
          >
            <Check aria-hidden="true" class="size-3" stroke-width="3" />
          </span>
          <CornerDownRight v-else aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span :class="!panel.accent && 'text-muted-foreground'">{{ item }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
