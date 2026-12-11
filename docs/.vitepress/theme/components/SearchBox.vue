<script setup lang="ts">
// Stands in for VitePress's search dialog (aliased in config.ts) so it can animate out before it unmounts.
import VPLocalSearchBox from "vitepress/dist/client/theme-default/components/VPLocalSearchBox.vue";

const emit = defineEmits<{ close: [] }>();

async function close() {
  const dialog = document.querySelector<HTMLElement>(".VPLocalSearchBox");
  if (dialog) {
    dialog.dataset.closing = "";
    const exiting = [...dialog.querySelectorAll(".backdrop, .shell")].flatMap(part => part.getAnimations());
    await Promise.allSettled(exiting.map(animation => animation.finished));
  }
  emit("close");
}
</script>

<template>
  <VPLocalSearchBox @close="close" />
</template>
