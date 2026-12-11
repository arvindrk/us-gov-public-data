<script setup lang="ts">
import { Bot, Box, Filter, Landmark, Lock } from "@lucide/vue";
import DocFigure from "@/components/DocFigure.vue";
import FlowStep from "./FlowStep.vue";

defineProps<{
  /** Size of the raw tool response, for example "5,130 KB". */
  raw: string;
  /** Size of the script output, for example "194 bytes". */
  output: string;
}>();
</script>

<template>
  <DocFigure
    title="How a code mode call flows"
    description="The raw response stays on the server. Only the script's output reaches the model."
  >
    <div role="list" class="flex flex-col gap-5">
      <FlowStep
        :icon="Bot"
        :step="0"
        accent
        title="LLM calls code_mode"
        detail="It names a tool, its arguments and a short script."
      />
      <div class="relative flex flex-col gap-5">
        <div aria-hidden="true" class="absolute inset-x-0 -inset-y-2.5 rounded-lg border border-dashed bg-muted/50" />
        <div
          class="absolute -top-5 right-3 z-10 flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
        >
          <Lock aria-hidden="true" class="size-3" />
          Never enters the LLM context
        </div>
        <FlowStep
          :icon="Landmark"
          :step="1"
          title="Tool fetches from the government API"
          detail="The server runs the underlying tool as usual."
          :value="raw"
          value-label="raw response"
        />
        <FlowStep
          :icon="Box"
          :step="2"
          title="Response goes into a WASM sandbox"
          detail="The script reads it as DATA, with no file system or network."
        />
        <FlowStep
          :icon="Filter"
          :step="3"
          title="Script filters and extracts"
          detail="It counts, filters or picks fields, then prints the result."
          :value="output"
          value-label="script output"
        />
      </div>
      <FlowStep
        :icon="Bot"
        :step="4"
        accent
        last
        title="LLM receives the compact result"
        detail="Only the printed output takes up context."
      />
    </div>
  </DocFigure>
</template>
