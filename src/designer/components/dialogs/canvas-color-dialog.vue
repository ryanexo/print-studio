<script setup lang="ts">
import { reactive, watch } from 'vue'

import { useEditorContext } from '@/designer/context/editor-context'
import { FALLBACK_CANVAS_COLOR } from '@/designer/ui/canvas-background'

import Icon from '../../ui/icon.vue'
import FieldColor from '../fields/field-color.vue'

const store = useEditorContext().store()

const form = reactive({
  color: FALLBACK_CANVAS_COLOR,
})

/** 打开时 seed 当前色：自定义预设用自定义色，固定预设取预设色（token 色回退兜底值），便于在当前色基础上微调 */
watch(
  function () {
    return store.ui.activeDialog.name
  },
  function (name) {
    if (name !== 'canvas-color') {
      return
    }
    if (store.view.canvasBackgroundPreset === 'custom') {
      form.color = store.view.customCanvasColor
      return
    }
    const color = store.view.canvasBackground
    form.color = color.startsWith('var(') ? FALLBACK_CANVAS_COLOR : color
  },
  { immediate: true },
)

function apply(): void {
  const color = form.color.trim()
  if (color === '') {
    store.ui.closeDialog()
    return
  }
  store.view.setCanvasBackground('custom', color)
  store.ui.closeDialog()
}
</script>

<template>
  <teleport to="body">
    <div
      v-if="store.ui.activeDialog.name === 'canvas-color'"
      class="fixed inset-0 z-[1050] flex items-center justify-center bg-black/60"
      @pointerdown.self="store.ui.closeDialog()"
    >
      <div
        class="w-[300px] rounded-[3px] border border-edge bg-panel shadow-2xl"
      >
        <div class="flex h-10 items-center border-b border-edge px-3">
          <span class="text-[12px] text-ink">自定义画布颜色</span>
          <div class="flex-1"></div>
          <button
            class="text-ink-dim hover:text-ink"
            @click="store.ui.closeDialog()"
          >
            <icon name="close" class="h-4 w-4" />
          </button>
        </div>

        <div class="flex flex-col gap-2.5 px-4 py-3">
          <label
            class="flex items-center gap-2 text-[11px]"
            @keydown.enter="apply"
          >
            <span class="w-14 shrink-0 text-right text-ink-dim">颜色</span>
            <field-color v-model="form.color" />
          </label>
          <span class="text-[10px] text-ink-dim/60">
            页面外虚无区域的背景色（同 PS
            pasteboard），确定后立即生效并跨会话记忆
          </span>
        </div>

        <div class="flex justify-end gap-2 border-t border-edge px-4 py-3">
          <button class="dialog-btn" @click="store.ui.closeDialog()">
            取消
          </button>
          <button class="dialog-btn dialog-btn-primary" @click="apply">
            确定
          </button>
        </div>
      </div>
    </div>
  </teleport>
</template>

<style scoped>
.dialog-btn {
  border-radius: 4px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  padding: 4px 14px;
  font-size: 12px;
  color: var(--color-ink);
}

.dialog-btn:hover {
  border-color: var(--color-accent);
}

.dialog-btn-primary {
  background: var(--color-accent);
  border-color: var(--color-accent);
  color: #fff;
}
</style>
