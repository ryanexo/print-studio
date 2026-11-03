<template>
  <teleport to="body">
    <div v-if="store.activeDialog.name === 'page'" class="fixed inset-0 z-[1050] flex items-center justify-center bg-black/60" @pointerdown.self="store.closeDialog()">
      <div class="w-[320px] rounded-lg border border-edge bg-panel shadow-2xl">
        <div class="flex h-10 items-center border-b border-edge px-3">
          <span class="text-[12px] text-ink">{{ editingPage ? '页面设置' : '添加页面' }}</span>
          <div class="flex-1"></div>
          <button class="text-ink-dim hover:text-ink" @click="store.closeDialog()">
            <icon name="close" class="h-4 w-4" />
          </button>
        </div>

        <div class="flex flex-col gap-2.5 px-4 py-3">
          <label class="flex items-center gap-2 text-[11px]">
            <span class="w-14 text-right text-ink-dim">名称</span>
            <input v-model="form.name" type="text" class="field-input" />
          </label>
          <label class="flex items-center gap-2 text-[11px]">
            <span class="w-14 text-right text-ink-dim">预设</span>
            <select v-model="presetValue" class="field-input">
              <option value="">自定义</option>
              <option v-for="preset in PAGE_PRESETS" :key="preset.label" :value="`${preset.width}x${preset.height}`">
                {{ preset.label }}（{{ preset.width }} × {{ preset.height }} mm）
              </option>
            </select>
          </label>
          <label class="flex items-center gap-2 text-[11px]">
            <span class="w-14 text-right text-ink-dim">宽度</span>
            <input v-model.number="form.width" type="number" :min="10" :max="2000" step="1" class="field-input" />
            <span class="text-ink-dim">mm</span>
          </label>
          <label class="flex items-center gap-2 text-[11px]">
            <span class="w-14 text-right text-ink-dim">高度</span>
            <input v-model.number="form.height" type="number" :min="10" :max="2000" step="1" class="field-input" />
            <span class="text-ink-dim">mm</span>
          </label>
          <label class="flex items-center gap-2 text-[11px]">
            <span class="w-14 text-right text-ink-dim">背景</span>
            <field-color v-model="form.background" />
          </label>
        </div>

        <div class="flex justify-end gap-2 border-t border-edge px-4 py-3">
          <button class="dialog-btn" @click="store.closeDialog()">取消</button>
          <button class="dialog-btn dialog-btn-primary" @click="apply">
            {{ editingPage ? '应用' : '添加' }}
          </button>
        </div>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
import { PAGE_PRESETS } from '@/core/types'
import { useEditorStore } from '@/designer/stores/editor-store'
import { computed, reactive, watch } from 'vue'
import FieldColor from '../fields/field-color.vue'
import Icon from '../../ui/icon.vue'

const store = useEditorStore()

const form = reactive({
  name: '',
  width: 210,
  height: 297,
  background: '#ffffff',
})

const editingPage = computed(() => {
  const pageId = store.activeDialog.pageId
  return pageId ? store.document.pages.find(page => page.id === pageId) ?? null : null
})

const presetValue = computed({
  get() {
    return `${form.width}x${form.height}`
  },
  set(value) {
    const preset = PAGE_PRESETS.find(item => `${item.width}x${item.height}` === value)
    if (preset) {
      form.width = preset.width
      form.height = preset.height
    }
  },
})

watch(
  () => store.activeDialog.name,
  (name) => {
    if (name !== 'page') {
      return
    }
    const page = editingPage.value
    form.name = page ? page.name : `页面 ${store.document.pages.length + 1}`
    form.width = page ? page.width : 210
    form.height = page ? page.height : 297
    form.background = page ? page.background : '#ffffff'
  },
  { immediate: true },
)

function apply(): void {
  const width = Math.min(2000, Math.max(10, Number(form.width) || 210))
  const height = Math.min(2000, Math.max(10, Number(form.height) || 297))
  const name = form.name.trim() || '页面'
  if (editingPage.value) {
    store.updatePage(editingPage.value.id, { name, width, height, background: form.background || '#ffffff' })
  }
  else {
    store.addPage(width, height, name)
  }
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
