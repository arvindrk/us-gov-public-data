<script setup lang="ts">
import type { Component } from "vue";
import {
  ArrowRight,
  ArrowUpRight,
  Cloud,
  FileCheck,
  Landmark,
  ListFilter,
  Network,
  Package,
  Zap,
} from "@lucide/vue";
import { useData, withBase } from "vitepress";
import { computed } from "vue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const icons = {
  cloud: Cloud,
  "file-check": FileCheck,
  landmark: Landmark,
  "list-filter": ListFilter,
  network: Network,
  package: Package,
  zap: Zap,
} satisfies Record<string, Component>;

interface Action {
  text: string;
  link: string;
}

interface Feature {
  icon: keyof typeof icons;
  title: string;
  details: string;
  link?: string;
}

/** The `landing` frontmatter block written by scripts/generate.mjs. */
interface Landing {
  badge: string;
  name: string;
  text: string;
  /** The hosted server's own page, linked ahead of the tagline. */
  site: Action;
  tagline: string;
  actions: Action[];
  features: Feature[];
}

const { frontmatter } = useData();
const landing = computed(() => frontmatter.value.landing as Landing | undefined);
</script>

<template>
  <template v-if="landing">
    <section class="relative isolate overflow-hidden">
      <div
        aria-hidden="true"
        class="grid-backdrop absolute inset-0 -z-10"
      />
      <div
        class="mx-auto flex max-w-[1152px] flex-col items-center px-6 pt-16 pb-14 text-center sm:px-12 md:pt-24 md:pb-16 lg:px-16"
      >
        <Badge variant="outline" class="animate-fade-up bg-background px-3 py-1">
          <span aria-hidden="true" class="size-1.5 rounded-full bg-primary" />
          {{ landing.badge }}
        </Badge>
        <h1 class="mt-6 max-w-4xl text-4xl font-bold tracking-tight text-balance sm:text-5xl md:text-6xl">
          <span class="block text-brand">{{ landing.name }}</span>
          <span class="block">{{ landing.text }}</span>
        </h1>
        <p
          class="animate-fade-up mt-6 max-w-2xl text-lg text-pretty text-muted-foreground [animation-delay:40ms]"
        >
          <a :href="landing.site.link" class="font-medium text-brand underline-offset-4 hover:underline">
            {{ landing.site.text }}
          </a>
          · {{ landing.tagline }}
        </p>
        <div class="animate-fade-up mt-8 flex flex-wrap justify-center gap-3 [animation-delay:80ms]">
          <Button
            v-for="(action, index) in landing.actions"
            :key="action.link"
            as-child
            size="lg"
            :variant="index === 0 ? 'default' : 'outline'"
            class="group"
          >
            <a :href="withBase(action.link)">
              {{ action.text }}
              <ArrowRight
                v-if="index === 0"
                aria-hidden="true"
                class="transition-transform group-hover:translate-x-0.5"
              />
            </a>
          </Button>
        </div>
      </div>
    </section>

    <section aria-labelledby="features-heading" class="mx-auto max-w-[1152px] px-6 sm:px-12 lg:px-16">
      <h2 id="features-heading" class="sr-only">Features</h2>
      <ul class="flex flex-wrap justify-center gap-4">
        <li
          v-for="(feature, index) in landing.features"
          :key="feature.title"
          class="animate-fade-up basis-full sm:basis-[calc((100%-1rem)/2)] lg:basis-[calc((100%-2rem)/3)]"
          :style="{ animationDelay: `${120 + index * 30}ms` }"
        >
          <component
            :is="feature.link ? 'a' : 'div'"
            :href="feature.link && withBase(feature.link)"
            class="group block h-full rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Card
              class="h-full shadow-none transition-[border-color,box-shadow,translate] duration-200 group-hover:border-primary/50"
              :class="feature.link && 'group-hover:-translate-y-0.5 group-hover:shadow-md'"
            >
              <CardHeader class="gap-3">
                <div class="flex items-start justify-between">
                  <div class="flex size-10 items-center justify-center rounded-lg border bg-muted text-brand">
                    <component :is="icons[feature.icon]" aria-hidden="true" class="size-5" />
                  </div>
                  <ArrowUpRight
                    v-if="feature.link"
                    aria-hidden="true"
                    class="size-4 text-muted-foreground transition-[color,translate] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand"
                  />
                </div>
                <CardTitle class="leading-snug">{{ feature.title }}</CardTitle>
                <CardDescription class="leading-relaxed">{{ feature.details }}</CardDescription>
              </CardHeader>
            </Card>
          </component>
        </li>
      </ul>
    </section>
  </template>
</template>
