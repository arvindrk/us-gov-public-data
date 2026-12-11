<script setup lang="ts">
import { withBase } from "vitepress";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

defineProps<{
  items: {
    /** Who asks, for example "Investigative journalists". */
    who: string;
    /** An example question, without quotation marks. */
    prompt: string;
    sources: { name: string; link: string }[];
  }[];
}>();
</script>

<template>
  <div role="list" class="my-6 grid gap-4 text-sm sm:grid-cols-2">
    <Card
      v-for="item in items"
      :key="item.prompt"
      role="listitem"
      class="gap-3 px-5 py-5 shadow-none transition-colors hover:border-primary/50"
    >
      <div class="text-xs font-semibold tracking-wide text-brand uppercase">{{ item.who }}</div>
      <div class="flex-1 leading-relaxed font-medium">“{{ item.prompt }}”</div>
      <div class="flex flex-wrap gap-1.5">
        <Badge v-for="source in item.sources" :key="source.name" as-child variant="secondary">
          <!-- Important utilities: the docs prose link styles would otherwise underline and recolour these. -->
          <a :href="withBase(source.link)" class="text-secondary-foreground! no-underline! hover:text-brand!">
            {{ source.name }}
          </a>
        </Badge>
      </div>
    </Card>
  </div>
</template>
