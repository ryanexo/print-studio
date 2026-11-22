<script setup lang="ts">
import { computed, onScopeDispose } from 'vue'
import { PrintDesigner } from '@printstack/print-studio/vue'

import { createSharedWorkspace } from '../snippets/context'

const { studio, dispose } = createSharedWorkspace()

const pageCount = computed(() => studio.page.list.length)
const activePageName = computed(
  () => studio.page.active?.data?.name || '未命名',
)
const dirtyLabel = computed(() => (studio.document.dirty ? '是' : '否'))
const canUndoLabel = computed(() => (studio.history.canUndo ? '是' : '否'))
const canRedoLabel = computed(() => (studio.history.canRedo ? '是' : '否'))
const selectionCount = computed(() => studio.selection.ids.length)

function addText() {
  const page = studio.page.active
  if (!page) {
    return
  }
  page.elements.add({ type: 'text', x: 30, y: 30, width: 100, height: 12 })
}

function undo() {
  studio.history.undo()
}

onScopeDispose(() => dispose())
</script>

<template>
  <main class="state-demo pg-page">
    <div class="pg-toolbar">
      <button class="pg-button" type="button" @click="addText">添加文本</button>
      <button class="pg-button" type="button" @click="undo">撤销</button>
      <span class="pg-toolbar__spacer" />
      <p class="pg-status" role="status">
        <span class="pg-status__dot" />
        右侧面板实时反映 studio 查询属性
      </p>
    </div>
    <div class="state-demo__layout">
      <div class="pg-designer-frame state-demo__designer">
        <PrintDesigner :studio="studio" />
      </div>
      <aside class="state-demo__panel">
        <h2 class="state-demo__title">工作区状态</h2>
        <dl class="state-demo__list">
          <div class="state-demo__row">
            <dt>页面数</dt>
            <dd>{{ pageCount }}</dd>
          </div>
          <div class="state-demo__row">
            <dt>当前页</dt>
            <dd class="state-demo__value--text">{{ activePageName }}</dd>
          </div>
          <div class="state-demo__row">
            <dt>未保存</dt>
            <dd data-testid="state-dirty">{{ dirtyLabel }}</dd>
          </div>
          <div class="state-demo__row">
            <dt>可撤销</dt>
            <dd data-testid="state-can-undo">{{ canUndoLabel }}</dd>
          </div>
          <div class="state-demo__row">
            <dt>可重做</dt>
            <dd data-testid="state-can-redo">{{ canRedoLabel }}</dd>
          </div>
          <div class="state-demo__row">
            <dt>选中元素</dt>
            <dd data-testid="state-selection">{{ selectionCount }} 个</dd>
          </div>
        </dl>
        <p class="state-demo__hint">
          页面对应的源码是
          <code>playground/snippets/context.ts</code>
          ：业务代码通过
          <code>computed</code>
          读取查询属性即可实时更新。
        </p>
      </aside>
    </div>
  </main>
</template>

<style scoped>
.state-demo__layout {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 10px;
}

.state-demo__designer {
  min-width: 0;
}

.state-demo__panel {
  flex: none;
  box-sizing: border-box;
  width: 224px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--pg-panel);
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  overflow: auto;
}

.state-demo__title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}

.state-demo__list {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.state-demo__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 26px;
  padding: 0 8px;
  border-radius: var(--pg-radius-small);
}

.state-demo__row:nth-child(odd) {
  background: var(--pg-bg-raised);
}

.state-demo__row dt {
  color: var(--pg-text-secondary);
}

.state-demo__row dd {
  margin: 0;
  font-family: var(--pg-mono);
  font-weight: 600;
}

.state-demo__value--text {
  font-family: var(--pg-font);
  font-weight: 400;
}

.state-demo__hint {
  margin: auto 0 0;
  color: var(--pg-text-tertiary);
  font-size: 12px;
  line-height: 1.7;
}

.state-demo__hint code {
  font-family: var(--pg-mono);
  color: var(--pg-text-secondary);
}
</style>
