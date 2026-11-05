<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'
import type { SFormSchema, SFormValues } from '@/components/s-form'

import { BaseDialog } from '@/components/base-dialog'
import { ButtonGroup } from '@/components/button-group'
import { SForm } from '@/components/s-form'
import { PAGE_PRESETS } from '@/core/types'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

const store = useEditorContext().store()

/**
 * 表单值：preset 为派生字段（与宽高联动，见 syncPreset / onPresetChange），
 * 其余字段「应用」时收敛写回文档。
 */
const values = ref<SFormValues>({
  background: '#ffffff',
  height: 297,
  name: '',
  preset: '',
  width: 210,
})

const formProps = {
  colon: false,
  labelAlign: 'right' as const,
  labelWidth: 56,
  requiredMark: false,
  showErrorMessage: false,
}

function toCombo(width: unknown, height: unknown): string {
  return `${Number(width) || 0}x${Number(height) || 0}`
}

/** 宽高变化后回推 preset 字段：命中预设显示预设，否则回到「自定义」 */
function syncPreset(width: unknown, height: unknown): void {
  const combo = `${width}x${height}`
  values.value = {
    ...values.value,
    preset: PAGE_PRESETS.some(function (item) {
      return toCombo(item.width, item.height) === combo
    })
      ? combo
      : '',
  }
}

function onPresetChange(value: unknown): void {
  const preset = PAGE_PRESETS.find(function (item) {
    return toCombo(item.width, item.height) === value
  })
  if (preset) {
    values.value = {
      ...values.value,
      height: preset.height,
      width: preset.width,
    }
  }
}

const schema = computed<SFormSchema>(function () {
  return [
    {
      field: 'name',
      label: trans('designer.pageDialog.nameLabel'),
      type: 'input',
    },
    {
      field: 'preset',
      label: trans('designer.pageDialog.presetLabel'),
      props: {
        onChange: onPresetChange,
        options: [
          { label: trans('designer.pageDialog.customPresetOption'), value: '' },
          ...PAGE_PRESETS.map(function (preset) {
            return {
              label: `${preset.label}（${preset.width} × ${preset.height} mm）`,
              value: toCombo(preset.width, preset.height),
            }
          }),
        ],
      },
      type: 'select',
    },
    {
      field: 'width',
      label: trans('designer.pageDialog.widthLabel'),
      props: {
        max: 2000,
        min: 10,
        onChange: function (value: unknown) {
          return syncPreset(Number(value) || 210, values.value.height)
        },
        step: 1,
        suffix: trans('designer.pageDialog.distanceUnit'),
        theme: 'normal',
      },
      type: 'inputNumber',
    },
    {
      field: 'height',
      label: trans('designer.pageDialog.heightLabel'),
      props: {
        max: 2000,
        min: 10,
        onChange: function (value: unknown) {
          return syncPreset(values.value.width, Number(value) || 297)
        },
        step: 1,
        suffix: trans('designer.pageDialog.distanceUnit'),
        theme: 'normal',
      },
      type: 'inputNumber',
    },
    {
      field: 'background',
      label: trans('designer.pageDialog.backgroundLabel'),
      type: 'colorField',
    },
  ]
})

const editingPage = computed(function () {
  const pageId = store.ui.activeDialog.pageId
  return pageId ? (store.page.get(pageId) ?? null) : null
})

watch(
  function () {
    return store.ui.activeDialog.name
  },
  function (name) {
    if (name !== 'page') {
      return
    }
    const page = editingPage.value
    const width = page ? page.width : 210
    const height = page ? page.height : 297
    values.value = {
      background: page ? page.background : '#ffffff',
      height,
      name: page
        ? page.name
        : trans('designer.pageDialog.numberedPageName', {
            pageNumber: store.document.data.pages.length + 1,
          }),
      preset: '',
      width,
    }
    // 命中预设的宽高回显预设项
    const preset = PAGE_PRESETS.find(function (item) {
      return toCombo(item.width, item.height) === toCombo(width, height)
    })
    if (preset) {
      values.value.preset = toCombo(preset.width, preset.height)
    }
  },
  { immediate: true },
)

const footerActions = computed<ActionProps[]>(function () {
  return [
    {
      id: 'cancel',
      text: trans('designer.pageDialog.cancelButton'),
      theme: 'default',
      variant: 'outline',
    },
    {
      id: 'apply',
      text: editingPage.value
        ? trans('designer.pageDialog.applyButton')
        : trans('designer.pageDialog.addButton'),
      theme: 'primary',
      variant: 'base',
    },
  ]
})

function onFooterClick(context: ButtonGroupClickContext): void {
  if (context.id === 'cancel') {
    store.ui.closeDialog()
  } else if (context.id === 'apply') {
    apply()
  }
}

function apply(): void {
  const width = Math.min(2000, Math.max(10, Number(values.value.width) || 210))
  const height = Math.min(
    2000,
    Math.max(10, Number(values.value.height) || 297),
  )
  const name =
    String(values.value.name ?? '').trim() ||
    trans('designer.pageDialog.defaultPageName')
  const background = String(values.value.background || '#ffffff')
  if (editingPage.value) {
    store.page.update(editingPage.value.id, { background, height, name, width })
  } else {
    store.page.add(width, height, name, { background })
  }
  store.ui.closeDialog()
}
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'page'"
    :title="
      editingPage
        ? trans('designer.pageDialog.editTitle')
        : trans('designer.pageDialog.createTitle')
    "
    :width="320"
    @close="store.ui.closeDialog()"
  >
    <s-form v-model="values" :schema="schema" :form-props="formProps" />
    <template #footer>
      <button-group :actions="footerActions" @click="onFooterClick" />
    </template>
  </base-dialog>
</template>
