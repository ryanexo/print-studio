<script setup lang="ts">
/**
 * 批量应用模板对话框：起始页 / 结束页 / 模板 一键应用。
 * 范围内存在已应用非空白模板的页面时切换为危险色「确认覆盖」二次确认步；
 * 修改任意字段会退出确认态。执行 template.applyToPages（单条历史记录）。
 */
import { computed, h, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '../../../components/button-group'
import type { SFormSchema, SFormValues } from '../../../components/s-form'

import { BaseDialog } from '../../../components/base-dialog'
import { ButtonGroup } from '../../../components/button-group'
import { BLANK_TEMPLATE_ID, NO_TEMPLATE_ID } from '../../../core/document-model'
import { trans } from '../../../locales/runtime'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import DesignerForm from '../forms/designer-form.vue'
import Icon from '../ui/icon.vue'

const ctx = useEditorContext()
const store = ctx.store()

const values = ref<SFormValues>({
  endPage: 1,
  startPage: 1,
  templateId: BLANK_TEMPLATE_ID,
})

/** 已进入覆盖确认态（仅在存在非默认模板页面时出现） */
const confirmPending = ref(false)
const pageCount = computed(() => store.page.list.length)

const selectedPages = computed(() => {
  const range = pageRange()
  return store.page.list.filter((_page, index) => {
    return index >= range.from && index <= range.to
  })
})

const templateOptions = computed(() => {
  return [
    {
      label: trans('designer.templateBanner.noTemplateLabel'),
      value: NO_TEMPLATE_ID,
    },
    ...store.template.list.map((template) => {
      return { label: template.name, value: template.id }
    }),
  ]
})

/** 范围内已应用非空白模板的页面数（覆盖确认的触发条件） */
const overrideCount = computed(() => {
  return selectedPages.value.filter((page) => {
    return (
      store.template.effectiveTemplate(page) &&
      page.templateId !== values.value.templateId
    )
  }).length
})

const schema = computed<SFormSchema>(() => {
  return [
    {
      field: 'startPage',
      label: trans('designer.applyTemplateDialog.startPageLabel'),
      props: {
        integer: true,
        max: pageCount.value,
        min: 1,
        step: 1,
        theme: 'normal',
      },
      type: 'validatedNumber',
    },
    {
      field: 'endPage',
      label: trans('designer.applyTemplateDialog.endPageLabel'),
      props: {
        integer: true,
        max: pageCount.value,
        min: 1,
        step: 1,
        theme: 'normal',
      },
      type: 'validatedNumber',
    },
    {
      field: 'templateId',
      label: trans('designer.applyTemplateDialog.templateLabel'),
      props: { options: templateOptions.value },
      type: 'select',
    },
  ]
})

const footerActions = computed<ActionProps[]>(() => {
  const needConfirm = overrideCount.value > 0
  return [
    {
      id: 'cancel',
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'close' })] },
      text: trans('designer.applyTemplateDialog.cancelButton'),
      theme: 'default',
      variant: 'outline',
    },
    {
      id: 'apply',
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'check' })] },
      text: needConfirm
        ? trans('designer.applyTemplateDialog.confirmOverwriteButton', {
            count: overrideCount.value,
          })
        : trans('designer.applyTemplateDialog.applyButton'),
      theme: needConfirm ? 'danger' : 'primary',
      variant: 'base',
    },
  ]
})

/** 起止页收敛为有效的 1-based 闭区间 */
function pageRange(): { from: number; to: number } {
  const max = Math.max(1, pageCount.value)
  const start = clampPage(Number(values.value.startPage) || 1, max)
  const end = clampPage(Number(values.value.endPage) || 1, max)
  return { from: Math.min(start, end) - 1, to: Math.max(start, end) - 1 }
}

function clampPage(value: number, max: number): number {
  return Math.min(max, Math.max(1, Math.trunc(value)))
}

function onFooterClick(context: ButtonGroupClickContext): void {
  if (context.id === 'cancel') {
    store.ui.closeDialog()
  } else if (context.id === 'apply') {
    apply()
  }
}

function apply(): void {
  const count = selectedPages.value.length
  if (count === 0) {
    store.ui.toast(trans('designer.applyTemplateDialog.emptySelectionHint'))
    return
  }
  // 覆盖确认：第一击只进入确认态，第二击才真正应用
  if (overrideCount.value > 0 && !confirmPending.value) {
    confirmPending.value = true
    return
  }
  const pageIds = selectedPages.value.map((page) => {
    return page.id
  })
  ctx.commands.invoke(
    'template.apply',
    pageIds,
    String(values.value.templateId),
  )
  store.ui.toast(
    trans('designer.applyTemplateDialog.appliedMessage', { count }),
    'success',
  )
  store.ui.closeDialog()
}

useRestoredUiState('values', (restored) => {
  if (restored && store.ui.activeDialog.name === 'apply-template') {
    values.value = { ...values.value, ...restored }
  }
})

watch(
  () => {
    return store.ui.activeDialog.name
  },
  (name) => {
    if (name !== 'apply-template') {
      return
    }
    // 预设：从页面行进入时起止均指向该页；从模板行进入时预设该模板（范围全页）
    const presetPageId = store.ui.activeDialog.pageId
    const presetIndex = presetPageId
      ? store.page.getIndex(presetPageId)
      : store.page.activeIndex
    const from = presetIndex >= 0 ? presetIndex + 1 : 1
    const presetTemplateId = store.ui.activeDialog.applyTemplateTemplateId
    values.value = {
      endPage: presetTemplateId ? pageCount.value : from,
      startPage: from,
      templateId: presetTemplateId ?? BLANK_TEMPLATE_ID,
    }
    confirmPending.value = false
  },
  { immediate: true },
)

// 修改任意字段即退出覆盖确认态，避免带着过期意图确认
watch(
  values,
  () => {
    confirmPending.value = false
  },
  { deep: true },
)
</script>

<template>
  <base-dialog
    :key="store.ui.restoreRevision"
    :visible="store.ui.activeDialog.name === 'apply-template'"
    :title="trans('designer.applyTemplateDialog.dialogTitle')"
    :width="320"
    @close="store.ui.closeDialog()"
  >
    <designer-form v-model="values" :schema="schema" />
    <p
      v-if="overrideCount > 0"
      class="px-3 pt-1 text-compact leading-5"
      :class="confirmPending ? 'font-medium text-danger' : 'text-danger/90'"
    >
      {{
        confirmPending
          ? trans('designer.applyTemplateDialog.overwriteArmedHint')
          : trans('designer.applyTemplateDialog.overwriteWarning', {
              count: overrideCount,
            })
      }}
    </p>
    <template #footer>
      <button-group :actions="footerActions" @click="onFooterClick" />
    </template>
  </base-dialog>
</template>
