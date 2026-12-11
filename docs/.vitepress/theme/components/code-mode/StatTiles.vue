<script setup lang="ts">
defineProps<{ items: { value: string; label: string }[] }>();
</script>

<template>
  <div role="list" class="my-6 grid gap-3 text-sm sm:grid-cols-3">
    <div v-for="item in items" :key="item.label" role="listitem" class="rounded-xl border bg-card px-5 py-4">
      <div class="text-3xl font-bold tracking-tight text-brand">{{ item.value }}</div>
      <div class="mt-1 text-muted-foreground">{{ item.label }}</div>
    </div>
  </div>
</template>
