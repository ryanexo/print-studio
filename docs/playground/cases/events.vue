<script setup lang="ts">
import { onScopeDispose, ref } from 'vue'
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })
const logs = ref<string[]>([])

function appendLog(line: string) {
  logs.value = [...logs.value, line]
}

const offNamed = [
  studio.events.on('document:changed', () => {
    appendLog('document:changed 文档内容已变化')
  }),
  studio.events.on('history:changed', (state) => {
    appendLog(
      `history:changed 可撤销 ${state.canUndo} / 可重做 ${state.canRedo}`,
    )
  }),
  studio.events.on('page:added', ({ pageId }) => {
    appendLog(`page:added ${pageId}`)
  }),
]
const offWildcard = studio.events.on('*', (type) => {
  appendLog(`* ${type}`)
})

function addPage() {
  studio.page.create({ name: `页面 ${studio.page.list.length + 1}` })
}

function addText() {
  const page = studio.page.active
  if (!page) {
    return
  }
  page.elements.add({ type: 'text', x: 10, y: 10, width: 80, height: 12 })
}

function undo() {
  studio.history.undo()
}

function clearLogs() {
  logs.value = []
}

onScopeDispose(() => {
  for (const off of offNamed) {
    off()
  }
  offWildcard()
  studio.dispose()
})
</script>

<template>
  <main class="ps-events-demo ps-pg-page">
    <div class="ps-pg-toolbar">
      <button class="ps-pg-button" type="button" @click="addPage">
        新增页面
      </button>
      <button class="ps-pg-button" type="button" @click="addText">
        添加文本
      </button>
      <button class="ps-pg-button" type="button" @click="undo">撤销</button>
      <span class="ps-pg-toolbar__spacer" />
      <button
        class="ps-pg-button ps-pg-button--ghost"
        type="button"
        @click="clearLogs"
      >
        清空日志
      </button>
    </div>
    <p class="ps-pg-status" role="status">
      <span class="ps-pg-status__dot" />
      页面、文本与撤销操作会触发下方事件日志
    </p>
    <pre class="ps-pg-log ps-pg-log--fill ps-events-demo__log">{{
      logs.join('\n')
    }}</pre>
  </main>
</template>

<style scoped>
.ps-events-demo__log:empty::after {
  content: '等待事件…';
  color: var(--pg-text-tertiary);
}
</style>
