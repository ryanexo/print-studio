<script setup lang="ts">
/** 标题、说明和操作；titleId 用于关联所属区域。 */
withDefaults(
  defineProps<{ description?: string; title: string; titleId?: string }>(),
  { description: '', titleId: undefined },
)
</script>

<template>
  <div class="flex items-center justify-between gap-3">
    <div>
      <h2 :id="titleId" class="m-0 text-[14px] font-semibold">{{ title }}</h2>
      <p v-if="description" class="mt-1 mb-0 text-[12px] text-ink-muted">
        {{ description }}
      </p>
    </div>
    <slot />
  </div>
</template>
