<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'
import type { SFormSchema, SFormValues } from '@/components/s-form'

import { ButtonGroup } from '@/components/button-group'
import { SForm } from '@/components/s-form'
import { PAGE_PRESETS } from '@/core/types'
import { useEditorContext } from '@/designer/context/editor-context'

import Icon from '../../ui/icon.vue'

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

const schema: SFormSchema = [
  { field: 'name', label: '名称', type: 'input' },
  {
    field: 'preset',
    label: '预设',
    props: {
      onChange: onPresetChange,
      options: [
        { label: '自定义', value: '' },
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
    label: '宽度',
    props: {
      max: 2000,
      min: 10,
      onChange: function (value: unknown) {
        return syncPreset(Number(value) || 210, values.value.height)
      },
      step: 1,
      suffix: 'mm',
      theme: 'normal',
    },
    type: 'inputNumber',
  },
  {
    field: 'height',
    label: '高度',
    props: {
      max: 2000,
      min: 10,
      onChange: function (value: unknown) {
        return syncPreset(values.value.width, Number(value) || 297)
      },
      step: 1,
      suffix: 'mm',
      theme: 'normal',
    },
    type: 'inputNumber',
  },
  { field: 'background', label: '背景', type: 'colorField' },
]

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
      name: page ? page.name : `页面 ${store.document.data.pages.length + 1}`,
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
    { id: 'cancel', text: '取消', theme: 'default', variant: 'outline' },
    {
      id: 'apply',
      text: editingPage.value ? '应用' : '添加',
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
  const name = String(values.value.name ?? '').trim() || '页面'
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
  <teleport to="body">
    <div
      v-if="store.ui.activeDialog.name === 'page'"
      class="fixed inset-0 z-[1050] flex items-center justify-center bg-black/60"
      @pointerdown.self="store.ui.closeDialog()"
    >
      <div
        class="w-[320px] rounded-[3px] border border-edge bg-panel shadow-2xl"
      >
        <div class="flex h-10 items-center border-b border-edge px-3">
          <span class="text-[12px] text-ink">
            {{ editingPage ? '页面设置' : '添加页面' }}
          </span>
          <div class="flex-1"></div>
          <button
            class="text-ink-dim hover:text-ink"
            @click="store.ui.closeDialog()"
          >
            <icon name="close" class="h-4 w-4" />
          </button>
        </div>

        <!-- 表单区：s-form schema 驱动（TDesign 控件 + 设计器扩展控件），修改经「应用」写回 -->
        <div class="px-4 py-3">
          <s-form v-model="values" :schema="schema" :form-props="formProps" />
        </div>

        <div class="flex justify-end gap-2 border-t border-edge px-4 py-3">
          <button-group :actions="footerActions" @click="onFooterClick" />
        </div>
      </div>
    </div>
  </teleport>
</template>
