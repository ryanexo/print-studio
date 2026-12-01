<script setup lang="ts">
import { ButtonGroup } from '@printstack/print-studio/ui'
import { computed, useId } from 'vue'

import { trans } from '../../locales/runtime'
import { vInputAttributes } from '../control-accessibility'
import { previewPageLabel, resolvePreviewPage } from './preview-pages'

/** 供 HTML 与 PDF 预览复用的首尾页、相邻页和可选页码输入。 */
const props = withDefaults(
  defineProps<{
    disabled?: boolean
    editable?: boolean
    page: number
    pages: number
    variant?: 'outline' | 'text'
  }>(),
  { variant: 'text' },
)
const emit = defineEmits<{ 'update:page': [page: number] }>()
const id = useId()
const pageLabel = computed(() => previewPageLabel(props.page, props.pages))
const previousActions = computed(() => [
  pageAction('firstPage', 1, props.page <= 1),
  pageAction('previousPage', props.page - 1, props.page <= 1),
])
const nextActions = computed(() => [
  pageAction('nextPage', props.page + 1, props.page >= props.pages),
  pageAction('lastPage', props.pages, props.page >= props.pages),
])

/** 用共享按钮组描述分页动作，目标页始终按最新页数校验。 */
function pageAction(key: string, page: number, disabled: boolean) {
  return {
    disabled,
    id: `${id}-${key}`,
    onClick: () => selectPage(page),
    text: trans(`client.printPreview.${key}`),
    variant: props.variant,
  }
}

/** 忽略禁用时的交互和无效数字，仅发出有效的页码变更。 */
function selectPage(value: number | string): void {
  if (props.disabled) {
    return
  }
  const page = resolvePreviewPage(value, props.pages)
  if (page !== undefined && page !== props.page) {
    emit('update:page', page)
  }
}
</script>

<template>
  <div class="@container min-w-0">
    <nav
      class="flex min-w-0 flex-wrap items-center justify-center gap-2 @xl:grid @xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] @xl:gap-x-3"
      :aria-label="trans('client.printPreview.navigation')"
    >
      <button-group
        class="@xl:justify-self-start"
        size="small"
        :actions="previousActions"
        :disabled="disabled"
      />
      <div
        class="flex min-w-0 items-center gap-2 whitespace-nowrap tabular-nums"
      >
        <t-input-number
          v-if="editable"
          v-input-attributes="{
            'aria-label': trans('client.printPreview.pageInput'),
            'aria-describedby': `${id}-total`,
          }"
          size="small"
          theme="normal"
          class="w-20"
          :value="page"
          :min="1"
          :max="pages"
          :decimal-places="0"
          :disabled="disabled"
          @change="selectPage"
        />
        <span v-else aria-live="polite">{{ pageLabel }}</span>
        <span
          v-if="editable"
          :id="`${id}-total`"
          :aria-label="
            trans('client.printPreview.pageTotal', { total: String(pages) })
          "
        >
          / {{ pages }}
        </span>
      </div>
      <button-group
        class="@xl:justify-self-end"
        size="small"
        :actions="nextActions"
        :disabled="disabled"
      />
    </nav>
  </div>
</template>
