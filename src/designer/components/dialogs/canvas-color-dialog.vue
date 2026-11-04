<template>
  <teleport to="body">
    <div
      v-if="store.activeDialog.name === 'canvas-color'"
      class="fixed inset-0 z-[1050] flex items-center justify-center bg-black/60"
      @pointerdown.self="store.closeDialog()"
    >
      <div
        class="w-[300px] rounded-[3px] border border-edge bg-panel shadow-2xl"
      >
        <div class="flex h-10 items-center border-b border-edge px-3">
          <span class="text-[12px] text-ink">自定义画布颜色</span>
          <div class="flex-1"></div>
          <button
            class="text-ink-dim hover:text-ink"
            @click="store.closeDialog()"
          >
            <icon name="close" class="h-4 w-4" />
          </button>
        </div>

        <!-- 表单区：s-form schema 驱动（colorField 行内取色），修改实时反映到本地值 -->
        <div class="px-4 py-3" @keydown.enter="apply">
          <s-form v-model="values" :schema="schema" :form-props="formProps" />
          <span class="text-[10px] text-ink-dim/60">
            页面外虚无区域的背景色（同 PS
            pasteboard），确定后立即生效并跨会话记忆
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
import { computed, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'
import type { SFormSchema, SFormValues } from '@/components/s-form'

import { ButtonGroup } from '@/components/button-group'
import { SForm } from '@/components/s-form'
import { useEditorStore } from '@/designer/stores/editor-store'
import { FALLBACK_CANVAS_COLOR } from '@/designer/ui/canvas-background'

import Icon from '../../ui/icon.vue'

const store = useEditorStore()

const values = ref<SFormValues>({
  color: FALLBACK_CANVAS_COLOR,
})

const formProps = {
  colon: false,
  labelAlign: 'right' as const,
  labelWidth: 56,
  requiredMark: false,
  showErrorMessage: false,
}

const schema: SFormSchema = [
  { field: 'color', label: '颜色', type: 'colorField' },
]

/** 打开时 seed 当前色：自定义预设用自定义色，固定预设取预设色（token 色回退兜底值），便于在当前色基础上微调 */
watch(
  () => store.activeDialog.name,
  (name) => {
    if (name !== 'canvas-color') {
      return
    }
    if (store.canvasBackgroundPreset === 'custom') {
      values.value = { color: store.customCanvasColor }
      return
    }
    const color = store.canvasBackground
    values.value = {
      color: color.startsWith('var(') ? FALLBACK_CANVAS_COLOR : color,
    }
  },
  { immediate: true },
)

function apply(): void {
  const color = String(values.value.color ?? '').trim()
  if (color === '') {
    store.closeDialog()
    return
  }
  store.setCanvasBackground('custom', color)
  store.closeDialog()
}

const footerActions = computed<ActionProps[]>(() => [
  { id: 'cancel', text: '取消', theme: 'default', variant: 'outline' },
  {
    id: 'confirm',
    text: '确定',
    theme: 'primary',
    variant: 'base',
  },
])

function onFooterClick(context: ButtonGroupClickContext): void {
  if (context.id === 'cancel') {
    store.closeDialog()
  } else if (context.id === 'confirm') {
    apply()
  }
}
</script>
