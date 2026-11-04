<template>
  <label
    class="flex cursor-pointer select-none items-center gap-1 text-[11px]"
    :class="model ? 'text-ink' : 'text-ink-dim'"
  >
    <!-- 原生 checkbox 保持可访问性：点击 label 任意位置 / 聚焦后空格都能切换 -->
    <input v-model="model" type="checkbox" class="sr-only" />
    <span
      class="flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border"
      :class="
        model
          ? 'border-accent bg-accent text-white'
          : 'border-edge-2 bg-panel-3'
      "
    >
      <svg
        v-if="model"
        viewBox="0 0 12 12"
        class="h-2.5 w-2.5"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
      >
        <path d="M2.5 6.5l2.5 2.5 4.5-5" />
      </svg>
    </span>
    {{ label }}
  </label>
</template>

<script setup lang="ts">
defineProps<{
  label: string
}>()

const model = defineModel<boolean>()
</script>
