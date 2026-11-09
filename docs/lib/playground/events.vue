<script setup lang="ts">
import { onScopeDispose, ref } from 'vue'
import { createPrintStudio } from 'print-studio'

const studio = createPrintStudio({ storage: false })
const logs = ref<string[]>([])

function appendLog(line: string) {
  logs.value = [...logs.value, line]
}

const offNamed = [
  studio.events.on('document:changed', () => {
    appendLog('document:changed 文档内容已变化')
  }),
  studio.events.on('history:changed', (state) => {
    appendLog(`history:changed 可撤销 ${state.canUndo} / 可重做 ${state.canRedo}`)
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
  <main class="events-demo">
    <div class="events-demo__actions">
      <button type="button" @click="addPage">新增页面</button>
      <button type="button" @click="addText">添加文本</button>
      <button type="button" @click="undo">撤销</button>
      <button type="button" @click="clearLogs">清空日志</button>
    </div>
    <p role="status">页面、文本与撤销操作会触发下方事件日志</p>
    <pre class="events-demo__log">{{ logs.join('\n') }}</pre>
  </main>
</template>

<style scoped>
.events-demo {
  font: 14px system-ui;
  padding: 12px;
}

.events-demo__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.events-demo__actions button {
  border: 1px solid #d0d3d9;
  border-radius: 6px;
  background: #fff;
  padding: 6px 14px;
  cursor: pointer;
}

.events-demo__log {
  max-height: 420px;
  overflow: auto;
  border: 1px solid #d0d3d9;
  border-radius: 6px;
  padding: 10px;
  font-family: monospace;
  font-size: 12px;
  white-space: pre-wrap;
}
</style>
