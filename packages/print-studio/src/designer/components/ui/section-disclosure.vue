<script setup lang="ts">
import { useId } from 'vue'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import Icon from './icon.vue'

/**
 * 表单子区的可展开标题，支持摘要和独立操作按钮。
 *
 * @example
 * ```vue
 * <section-disclosure v-model:open="expanded" title="边框">
 *   <border-fields />
 * </section-disclosure>
 * ```
 */
const bem = useClassPrefix()
const contentId = useId()
const open = defineModel<boolean>('open', { default: false })
defineProps<{
  summary?: string
  title: string
}>()
</script>

<template>
  <div
    data-component="section-disclosure"
    class="min-w-0"
    :class="bem('section-disclosure')"
  >
    <div
      data-part="section-disclosure__header"
      class="flex min-w-0 items-center gap-2 rounded-(--td-radius-default) bg-panel-2 px-2 text-ink [font:var(--td-font-body-medium)]"
    >
      <button
        type="button"
        data-part="section-disclosure__toggle"
        class="flex min-h-(--td-comp-size-m) min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-(--td-radius-default) border-0 bg-transparent p-0 text-left [font:inherit] focus-visible:outline-2 focus-visible:outline-(--color-focus-border)"
        :aria-controls="contentId"
        :aria-expanded="open"
        @click="open = !open"
      >
        <span class="min-w-0 truncate" :title="title">{{ title }}</span>
        <span
          v-if="summary || $slots.summary"
          data-part="section-disclosure__summary"
          class="min-w-0 flex-1 truncate text-compact text-ink-dim"
          :title="summary"
        >
          <slot name="summary">{{ summary }}</slot>
        </span>
        <icon
          name="chevron-down"
          class="ml-auto size-4 shrink-0 text-ink-dim"
          :class="{ 'rotate-180': open }"
          aria-hidden="true"
        />
      </button>
      <div v-if="$slots.actions" class="flex shrink-0 items-center gap-1">
        <slot name="actions" />
      </div>
    </div>
    <div
      v-show="open"
      :id="contentId"
      data-part="section-disclosure__content"
      class="pt-2"
    >
      <slot />
    </div>
  </div>
</template>
