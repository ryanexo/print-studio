<script setup lang="ts">
withDefaults(defineProps<{ description?: string; title: string }>(), {
  description: '',
})
</script>

<template>
  <div class="flex items-center justify-between gap-3">
    <div>
      <h2 class="m-0 text-[14px] font-semibold">{{ title }}</h2>
      <p v-if="description" class="mt-1 mb-0 text-[12px] text-ink-muted">
        {{ description }}
      </p>
    </div>
    <slot />
  </div>
</template>
