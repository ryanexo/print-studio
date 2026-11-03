<template>
  <div class="flex h-10 shrink-0 items-center gap-2 border-b border-edge bg-panel px-3">
    <template v-if="activeTool?.kind === 'select'">
      <span class="text-[11px] text-ink-dim">对齐</span>
      <align-grid class="!px-0 !pb-0" />
      <div class="h-5 w-px bg-edge"></div>
      <icon-button icon="dist-h" label="水平分布" @click="store.distributeSelection('h')" />
      <icon-button icon="dist-v" label="垂直分布" @click="store.distributeSelection('v')" />
      <div class="h-5 w-px bg-edge"></div>
      <check-toggle v-model="store.settings.snapToGrid" label="吸附网格" />
      <check-toggle v-model="store.settings.snapToGuides" label="吸附参考线" />
      <check-toggle v-model="store.settings.snapToElements" label="吸附元素" />
      <check-toggle v-model="store.settings.guidesLocked" label="锁定参考线" />
      <div class="h-5 w-px bg-edge"></div>
      <check-toggle v-model="store.settings.previewWithData" label="数据预览" />
      <span class="text-[10px] text-ink-dim/60">按数据源示例数据渲染绑定</span>
      <div class="h-5 w-px bg-edge"></div>
      <label class="flex items-center gap-1 text-[11px] text-ink-dim">
        网格
        <input
          v-model.number="store.settings.gridSize"
          type="number"
          :min="1"
          :max="50"
          class="w-12 rounded-sm border border-edge bg-panel-3 px-1 py-0.5 text-ink outline-none focus:border-accent"
        />
        mm
      </label>
    </template>

    <template v-else-if="activeTool?.kind === 'hand'">
      <span class="text-[11px] text-ink-dim">抓手工具：拖拽平移画布 · Ctrl + 滚轮缩放 · Ctrl + 0 适应窗口</span>
    </template>

    <template v-else-if="activeTool?.kind === 'element'">
      <icon :name="activeTool.icon" class="h-4 w-4 text-accent" />
      <span class="text-[11px] text-ink-dim">
        在页面上按下并拖拽绘制「{{ activeTool.label }}」，单击放置默认尺寸，Esc 取消
      </span>
    </template>

    <div class="flex-1"></div>

    <button
      class="option-btn"
      :class="{ 'opacity-40': !store.canUndo }"
      title="撤销 (Ctrl+Z)"
      :disabled="!store.canUndo"
      @click="store.undo()"
    >
      <icon name="undo" class="h-4 w-4" />
    </button>
    <button
      class="option-btn"
      :class="{ 'opacity-40': !store.canRedo }"
      title="重做 (Ctrl+Shift+Z)"
      :disabled="!store.canRedo"
      @click="store.redo()"
    >
      <icon name="redo" class="h-4 w-4" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { findToolById } from '@/designer/tools'
import { useEditorStore } from '@/designer/stores/editor-store'
import { computed } from 'vue'
import AlignGrid from '../../ui/align-grid.vue'
import Icon from '../../ui/icon.vue'
import IconButton from '../../ui/icon-button.vue'
import CheckToggle from './check-toggle.vue'

const store = useEditorStore()

const activeTool = computed(() => findToolById(store.activeTool))
</script>

<style scoped>
.option-btn {
  display: flex;
  height: 26px;
  width: 26px;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  color: var(--color-ink-dim);
}

.option-btn:hover:not(:disabled) {
  background: var(--color-panel-3);
  color: var(--color-ink);
}
</style>
