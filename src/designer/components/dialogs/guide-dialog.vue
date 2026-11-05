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

        <div class="flex flex-col gap-2.5 px-4 py-3">
          <label class="flex items-center gap-2 text-[11px]">
            <span class="w-14 text-right text-ink-dim">方向</span>
            <select
              v-model="form.orientation"
              class="field-input"
              :disabled="!!editingGuide"
            >
              <option value="horizontal">水平参考线</option>
              <option value="vertical">垂直参考线</option>
            </select>
          </label>
          <label
            class="flex items-center gap-2 text-[11px]"
            @keydown.enter="apply"
          >
            <span class="w-14 text-right text-ink-dim">位置</span>
            <input
              v-model.number="form.position"
              type="number"
              :min="0"
              :max="maxExtent"
              step="0.5"
              class="field-input"
              autofocus
            />
            <span class="text-ink-dim">mm</span>
          </label>
          <span class="text-[10px] text-ink-dim/60">
            距页面{{
              form.orientation === 'horizontal' ? '上' : '左'
            }}边缘的距离（0 - {{ maxExtent }} mm）
          </span>
        </div>

        <div class="flex justify-end gap-2 border-t border-edge px-4 py-3">
          <button class="dialog-btn" @click="store.closeDialog()">取消</button>
          <button class="dialog-btn dialog-btn-primary" @click="apply">
            {{ editingGuide ? '应用' : '添加' }}
          </button>
        </div>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue'

import type { Guide } from '@/core/types'

import { useEditorStore } from '@/designer/stores/editor-store'

import Icon from '../../ui/icon.vue'

const store = useEditorStore()

const form = reactive({
  orientation: 'horizontal' as Guide['orientation'],
  position: 0,
})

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
  return form.orientation === 'horizontal' ? page.height : page.width
})

watch(
  () => store.activeDialog.name,
  (name) => {
    if (name !== 'guide') {
      return
    }
    const guide = editingGuide.value
    if (guide) {
      form.orientation = guide.orientation
      form.position = guide.position
    } else {
      form.orientation = 'horizontal'
      // 默认放在页面中部（0.5mm 对齐）
      form.position = Math.round((maxExtent.value / 2) * 2) / 2
    }
  },
  { immediate: true },
)

function apply(): void {
  const page = targetPage.value
  if (!page) {
    store.closeDialog()
    return
  }
  const extent = form.orientation === 'horizontal' ? page.height : page.width
  const position = Math.min(extent, Math.max(0, Number(form.position) || 0))
  const guide = editingGuide.value
  if (guide) {
    store.moveGuide(page.id, guide.id, position)
  } else {
    store.addGuide(page.id, form.orientation, position)
  }
  store.pushHistory()
  store.closeDialog()
}
</script>

<style scoped>
.field-input {
  width: 100%;
  border-radius: 3px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  padding: 4px 8px;
  color: var(--color-ink);
  outline: none;
}

.field-input:focus {
  border-color: var(--color-accent);
}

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
