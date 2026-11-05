<template>
  <teleport to="body">
    <div
      v-if="store.activeDialog.name === 'guide'"
      class="fixed inset-0 z-[1050] flex items-center justify-center bg-black/60"
      @pointerdown.self="store.closeDialog()"
    >
      <div
        class="w-[300px] rounded-[3px] border border-edge bg-panel shadow-2xl"
      >
        <div class="flex h-10 items-center border-b border-edge px-3">
          <span class="text-[12px] text-ink">
            {{ editingGuide ? '参考线位置' : '新建参考线' }}
          </span>
          <div class="flex-1"></div>
          <button
            class="text-ink-dim hover:text-ink"
            @click="store.closeDialog()"
          >
            <icon name="close" class="h-4 w-4" />
          </button>
        </div>

        <!-- 表单区：s-form schema 驱动（方向 + 位置），修改经「应用」写回 -->
        <div class="px-4 py-3">
          <s-form
            ref="formRef"
            v-model="values"
            :schema="schema"
            :form-props="formProps"
          />
          <span class="text-[10px] text-ink-dim/60">
            距页面{{ positionHintSide }}边缘的距离（0 - {{ maxExtent }} mm）
          </span>
        </div>

        <div class="flex justify-end gap-2 border-t border-edge px-4 py-3">
          <button-group :actions="footerActions" @click="onFooterClick" />
        </div>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'
import type { SFormInstance, SFormSchema, SFormValues } from '@/components/s-form'
import type { Guide } from '@/core/types'

import { ButtonGroup } from '@/components/button-group'
import { SForm } from '@/components/s-form'
import { useEditorStore } from '@/designer/stores/editor-store'

import Icon from '../../ui/icon.vue'

const store = useEditorStore()

/**
 * 表单值：orientation 决定位置上限（见 maxExtent），
 * position 经「应用」clamp 后写回文档。
 */
const values = ref<SFormValues>({
  orientation: 'horizontal',
  position: 0,
})

const formProps = {
  colon: false,
  labelAlign: 'right' as const,
  labelWidth: 56,
  requiredMark: false,
  showErrorMessage: false,
}

const formRef = ref<null | SFormInstance>(null)

const editingGuide = computed(() => {
  const { guideId, pageId } = store.activeDialog
  if (!guideId) {
    return null
  }
  const page = store.document.pages.find((item) => item.id === pageId)
  return page?.guides.find((item) => item.id === guideId) ?? null
})

/** 目标页面（编辑模式取参考线所在页，新建模式取对话框指定的活动页） */
const targetPage = computed(() => {
  return (
    store.document.pages.find(
      (item) => item.id === store.activeDialog.pageId,
    ) ?? store.activePage
  )
})

const maxExtent = computed(() => {
  const page = targetPage.value
  if (!page) {
    return 0
  }
  return values.value.orientation === 'horizontal' ? page.height : page.width
})

const positionHintSide = computed(() => {
  return values.value.orientation === 'horizontal' ? '上' : '左'
})

/** schema 随编辑状态（方向锁定）与页面尺寸（位置上限）响应 */
const schema = computed<SFormSchema>(() => [
  {
    field: 'orientation',
    label: '方向',
    props: {
      disabled: Boolean(editingGuide.value),
      options: [
        { label: '水平参考线', value: 'horizontal' },
        { label: '垂直参考线', value: 'vertical' },
      ],
    },
    type: 'select',
  },
  {
    field: 'position',
    label: '位置',
    props: {
      max: maxExtent.value,
      min: 0,
      onEnter: apply,
      step: 0.5,
      suffix: 'mm',
      theme: 'normal',
    },
    type: 'inputNumber',
  },
])

watch(
  () => store.activeDialog.name,
  async (name) => {
    if (name !== 'guide') {
      return
    }
    const guide = editingGuide.value
    if (guide) {
      values.value = {
        orientation: guide.orientation,
        position: guide.position,
      }
    } else {
      // 默认放在页面中部（0.5mm 对齐）
      const page = targetPage.value
      const extent = page ? page.height : 0
      values.value = {
        orientation: 'horizontal',
        position: Math.round((extent / 2) * 2) / 2,
      }
    }
    await nextTick()
    focusPositionInput()
  },
  { immediate: true },
)

/** 打开即聚焦位置输入框（对齐原原生 autofocus 体验） */
function focusPositionInput(): void {
  const positionInput = formRef.value?.getFieldRef('position') as
    | undefined
    | { focus?: () => void }
  if (positionInput?.focus) {
    positionInput.focus()
  }
}

function apply(): void {
  const page = targetPage.value
  if (!page) {
    store.closeDialog()
    return
  }
  const orientation = values.value.orientation as Guide['orientation']
  const extent = orientation === 'horizontal' ? page.height : page.width
  const position = Math.min(
    extent,
    Math.max(0, Number(values.value.position) || 0),
  )
  const guide = editingGuide.value
  if (guide) {
    store.moveGuide(page.id, guide.id, position)
  } else {
    store.addGuide(page.id, orientation, position)
  }
  store.pushHistory()
  store.closeDialog()
}

const footerActions = computed<ActionProps[]>(() => [
  { id: 'cancel', text: '取消', theme: 'default', variant: 'outline' },
  {
    id: 'apply',
    text: editingGuide.value ? '应用' : '添加',
    theme: 'primary',
    variant: 'base',
  },
])

function onFooterClick(context: ButtonGroupClickContext): void {
  if (context.id === 'cancel') {
    store.closeDialog()
  } else if (context.id === 'apply') {
    apply()
  }
}
</script>
