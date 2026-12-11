<script setup lang="ts">
import { useData } from "vitepress";
import DefaultTheme from "vitepress/theme";
import { defineAsyncComponent, nextTick, provide } from "vue";

// Split out so pages other than the home page never download it.
const HomeLanding = defineAsyncComponent(() => import("./components/HomeLanding.vue"));

const { isDark } = useData();

function canAnimate(): boolean {
  return (
    "startViewTransition" in document &&
    window.matchMedia("(prefers-reduced-motion: no-preference)").matches
  );
}

/** Reveals the new colour scheme as a circle growing from the toggle. */
provide("toggle-appearance", async ({ clientX: x, clientY: y }: MouseEvent) => {
  if (!canAnimate()) {
    isDark.value = !isDark.value;
    return;
  }

  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const clipPath = [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`];

  await document.startViewTransition(async () => {
    isDark.value = !isDark.value;
    await nextTick();
  }).ready;

  document.documentElement.animate(
    { clipPath: isDark.value ? clipPath.reverse() : clipPath },
    {
      duration: 300,
      easing: "ease-in",
      fill: "forwards",
      pseudoElement: `::view-transition-${isDark.value ? "old" : "new"}(root)`,
    },
  );
});
</script>

<template>
  <DefaultTheme.Layout>
    <template #home-hero-before>
      <HomeLanding />
    </template>
  </DefaultTheme.Layout>
</template>
