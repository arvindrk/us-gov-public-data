<script setup lang="ts">
import { useId } from "vue";
import { Card } from "@/components/ui/card";

defineProps<{ title: string; description?: string }>();

const titleId = useId();
</script>

<template>
  <!-- Figures use plain boxes, not headings, paragraphs or lists: the docs prose styles would restyle those. -->
  <Card role="figure" :aria-labelledby="titleId" class="my-6 gap-0 overflow-hidden py-0 text-sm shadow-none">
    <div class="border-b px-5 py-4">
      <div :id="titleId" class="font-semibold">{{ title }}</div>
      <div v-if="description" class="mt-0.5 text-muted-foreground">{{ description }}</div>
    </div>
    <div class="p-5">
      <slot />
    </div>
  </Card>
</template>
