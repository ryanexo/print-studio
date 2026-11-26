<script setup lang="ts">
import type { VNode } from 'vue'

import { useId } from 'vue'

/** 设置行左侧显示名称与说明，右侧提供与名称关联的控件。 */
defineProps<{
  controlId?: string
  detailId?: string
  error?: boolean
  hint?: string
  label: string
  labelId?: string
}>()
defineSlots<{
  default?: (props: { detailId?: string; labelId: string }) => VNode[]
}>()
const id = useId()
</script>

<template>
  <div
    data-component="settings-row"
    class="grid min-h-13 min-w-0 gap-x-6 gap-y-2 px-4 py-3 @min-[38rem]:grid-cols-[minmax(0,1fr)_auto] @min-[38rem]:items-center"
  >
    <div class="min-w-0">
      <label v-if="controlId" :id="labelId ?? id" :for="controlId">
        {{ label }}
      </label>
      <span v-else :id="labelId ?? id">{{ label }}</span>
      <p
        v-if="hint"
        :id="detailId ?? `${id}-detail`"
        class="mt-1 mb-0 text-xs"
        :class="error ? 'text-danger' : 'text-ink-muted'"
      >
        {{ hint }}
      </p>
    </div>
    <div class="max-w-full min-w-0 @min-[38rem]:justify-self-end">
      <slot
        :label-id="labelId ?? id"
        :detail-id="hint ? (detailId ?? `${id}-detail`) : undefined"
      />
    </div>
  </div>
</template>
