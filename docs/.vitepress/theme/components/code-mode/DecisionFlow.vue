<script setup lang="ts">
import { Bot, Check, ChevronRight, CornerDownRight, Diamond } from "@lucide/vue";
import DocFigure from "@/components/DocFigure.vue";
import { Badge } from "@/components/ui/badge";

/** Each question exits sideways to a direct tool call, or continues down to the next step. */
const questions = [
  { text: "Is the response larger than 10 KB?", exit: "No", next: "Yes" },
  { text: "Does the model need to read and interpret all of it?", exit: "Yes", next: "No" },
];
</script>

<template>
  <DocFigure title="Code mode or a direct call?" description="Two questions decide it.">
    <div class="flex flex-col items-start">
      <Badge variant="outline" class="px-3 py-1">
        <Bot aria-hidden="true" />
        LLM needs data
      </Badge>
      <span aria-hidden="true" class="ml-6 h-5 w-px bg-border" />

      <template v-for="question in questions" :key="question.text">
        <div class="flex w-full items-center">
          <div class="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg border bg-background px-3 py-2 font-medium">
            <Diamond aria-hidden="true" class="size-4 shrink-0 text-brand" />
            {{ question.text }}
          </div>
          <div class="flex shrink-0 items-center text-muted-foreground">
            <span aria-hidden="true" class="h-px w-3 bg-border sm:w-6" />
            <span class="rounded-full border bg-card px-2 py-0.5 text-xs font-medium">{{ question.exit }}</span>
            <span aria-hidden="true" class="h-px w-3 bg-border sm:w-6" />
            <ChevronRight aria-hidden="true" class="-ml-1.5 size-3.5" />
          </div>
          <div class="flex min-h-11 max-w-[38%] items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-secondary-foreground">
            <CornerDownRight aria-hidden="true" class="size-4 shrink-0 text-muted-foreground" />
            Call the tool directly
          </div>
        </div>
        <div class="relative ml-6 h-12 w-px bg-border">
          <span
            class="absolute top-1/2 left-1/2 -translate-1/2 rounded-full border bg-card px-2 py-0.5 text-xs font-medium text-muted-foreground"
          >
            {{ question.next }}
          </span>
        </div>
      </template>

      <div class="flex min-h-11 items-center gap-2 rounded-lg bg-primary px-3 py-2 font-medium text-primary-foreground">
        <Check aria-hidden="true" class="size-4 shrink-0" />
        Use code_mode
      </div>
    </div>
  </DocFigure>
</template>
