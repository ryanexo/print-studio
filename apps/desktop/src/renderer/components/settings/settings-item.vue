<script setup lang="ts">
import type { VNode } from 'vue'

import { computed, inject, useId } from 'vue'

import { settingsLayoutKey } from './settings-layout'

/** 显示设置名称、说明或错误；控件、数据与交互由插槽调用方提供。 */
const props = defineProps<{
  controlId?: string
  description?: string
  error?: string
  label: string
  layout?: 'inline' | 'stacked'
}>()
defineSlots<{
  default?: (props: { descriptionIds?: string; labelId: string }) => VNode[]
  'label-actions'?: () => VNode[]
}>()

const sectionLayout = inject(settingsLayoutKey, undefined)
const layout = computed(() => props.layout ?? sectionLayout?.value ?? 'inline')
const id = useId()
const labelId = `${id}-label`
const descriptionId = `${id}-description`
const errorId = `${id}-error`
const descriptionIds = computed(() => {
  if (props.error) {
    return errorId
  }
  return props.description ? descriptionId : undefined
})
</script>

<template>
  <div
    class="grid min-w-0 px-4 py-3"
    data-component="settings-item"
    :data-layout="layout"
    :class="
      layout === 'stacked'
        ? 'gap-2'
        : 'min-h-13 gap-x-6 gap-y-2 @min-[38rem]:grid-cols-[minmax(0,1fr)_auto] @min-[38rem]:items-center'
    "
  >
    <div class="min-w-0">
      <div
        :class="$slots['label-actions'] && 'flex flex-wrap items-center gap-1'"
      >
        <label v-if="controlId" :id="labelId" :for="controlId">
          {{ label }}
        </label>
        <span v-else :id="labelId">{{ label }}</span>
        <slot name="label-actions" />
      </div>
      <p v-if="error" :id="errorId" class="mt-1 mb-0 text-xs text-danger">
        {{ error }}
      </p>
      <p
        v-else-if="description"
        :id="descriptionId"
        class="mt-1 mb-0 text-xs text-ink-muted"
      >
        {{ description }}
      </p>
    </div>
    <div
      class="max-w-full min-w-0"
      :class="layout === 'inline' ? '@min-[38rem]:justify-self-end' : undefined"
    >
      <slot :description-ids="descriptionIds" :label-id="labelId" />
    </div>
  </div>
</template>
