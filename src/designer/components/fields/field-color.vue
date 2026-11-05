<template>
  <div class="flex items-center gap-1">
    <input
      type="color"
      class="h-6 w-7 shrink-0 rounded-sm"
      :value="swatchValue"
      :title="isNone ? '当前无颜色' : model"
      @input="model = ($event.target as HTMLInputElement).value"
      @change="$emit('commit')"
    />
    <t-input
      v-model="model"
      class="w-full min-w-0"
      size="small"
      @blur="$emit('commit')"
    />
    <button
      v-if="allowNone"
      type="button"
      class="h-6 w-6 shrink-0 rounded-sm border border-edge bg-panel-3 text-[10px] text-ink-dim hover:border-accent hover:text-ink"
      title="无颜色（透明）"
      @click="setNone"
    >
      ×
    </button>
  </div>
</template>

<script setup lang="ts">
import { Input as TInput } from 'tdesign-vue-next'
import { computed } from 'vue'

defineProps<{
  allowNone?: boolean
}>()

const emit = defineEmits<{
  commit: []
}>()

const model = defineModel<string>()

const isNone = computed(() => {
  const value = model.value?.trim().toLowerCase()
  return !value || value === 'transparent' || value === 'none'
})

const swatchValue = computed(() => {
  const value = model.value
  return typeof value === 'string' && /^#[0-9a-fA-F]{3,6}$/.test(value)
    ? value
    : '#ffffff'
})

function setNone(): void {
  model.value = 'transparent'
  emit('commit')
}
</script>
