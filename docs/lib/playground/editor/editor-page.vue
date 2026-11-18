<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { RunnerLog } from './runner-frame.vue'

import { useKeyboardShortcuts } from '../../../../src/composables/use-keyboard-shortcuts'
import sandboxHtml from '../public/runner.html?raw'
import { editorExamples } from './editor-examples'
import MonacoView from './monaco-view.vue'
import { createEditorState } from './project'
import RunnerFrame from './runner-frame.vue'

const params = new URLSearchParams(window.location.search)
const store = createEditorState()
const { state } = store

const runnerRef = ref<InstanceType<typeof RunnerFrame>>()
const monacoRef = ref<InstanceType<typeof MonacoView>>()
const logs = ref<RunnerLog[]>([])
const errorCount = ref(0)
const consoleOpen = ref(params.get('embed') !== '1')
const layout = ref<'editor' | 'preview' | 'split'>('split')
const fileInput = ref<HTMLInputElement>()
const initialLoaded = ref(false)
let autoTimer: number | undefined

const currentContent = computed(
  () =>
    state.files[state.activeFile] ?? state.sandboxFiles[state.activeFile] ?? '',
)

const isReadOnlyFile = computed(() => store.isReadOnly(state.activeFile))

const statusText = computed(() => {
  if (state.running) {
    return '运行中…'
  }
  if (lastStatus.value === 'error') {
    return '运行出错'
  }
  if (lastStatus.value === 'done') {
    return '运行完成'
  }
  return '待运行'
})

const lastStatus = ref<'done' | 'error' | 'idle' | 'running'>('idle')

async function runNow() {
  logs.value = []
  errorCount.value = 0
  lastStatus.value = 'running'
  state.running = true
  const files = await store.runnableFiles()
  runnerRef.value?.run(files)
}

function onLog(log: RunnerLog) {
  logs.value.push(log)
  if (log.level === 'error') {
    errorCount.value += 1
  }
  if (logs.value.length > 500) {
    logs.value.splice(0, logs.value.length - 500)
  }
}

function onStatus(status: 'done' | 'error' | 'running') {
  if (status !== 'running') {
    state.running = false
  }
  lastStatus.value = status
}

async function resetExample() {
  await store.resetExample()
  logs.value = []
  errorCount.value = 0
  lastStatus.value = 'idle'
  window.setTimeout(() => void runNow(), 50)
}

async function switchExample(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  await store.loadExample(value)
  logs.value = []
  lastStatus.value = 'idle'
  // 切换示例后立即运行，保持「改代码 → 看效果」的节奏
  window.setTimeout(() => void runNow(), 50)
}

function copyCurrent() {
  void navigator.clipboard.writeText(currentContent.value)
}

async function exportCurrent() {
  const blob = new Blob([currentContent.value], {
    type: state.activeFile.endsWith('.json')
      ? 'application/json'
      : 'text/javascript',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = state.activeFile
  link.click()
  URL.revokeObjectURL(url)
}

async function importFile(event: Event) {
  const inputEl = event.target as HTMLInputElement
  const file = inputEl.files?.[0]
  inputEl.value = ''
  if (!file) {
    return
  }
  if (store.isReadOnly(file.name)) {
    return
  }
  const content = await file.text()
  const name = file.name.replace(/[^\w.$-]/g, '_')
  if (name in state.files) {
    store.updateFile(name, content)
  } else {
    store.createFile(name)
    store.updateFile(name, content)
  }
}

function promptCreate() {
  const name = window.prompt('新文件名（支持 .js / .ts / .json）', 'utils.js')
  if (name) {
    store.createFile(name)
  }
}

function promptRename(name: string) {
  const next = window.prompt('重命名为', name)
  if (next) {
    store.renameFile(name, next)
  }
}

function promptDelete(name: string) {
  if (window.confirm(`删除文件 ${name}？`)) {
    store.removeFile(name)
  }
}

function clearLogs() {
  logs.value = []
  errorCount.value = 0
}

useKeyboardShortcuts([{ run: () => void runNow(), shortcut: 'Ctrl+Enter' }])

// 自动运行：文件变更后 1.2s 防抖执行
watch(
  () => JSON.stringify(state.files),
  () => {
    if (!state.autoRun || !initialLoaded.value) {
      return
    }
    window.clearTimeout(autoTimer)
    autoTimer = window.setTimeout(() => void runNow(), 1200)
  },
)

watch(
  () => state.activeFile,
  (name) => {
    // 活动文件切换时同步 Monaco 模型内容
    monacoRef.value?.refreshModelContent(name, currentContent.value)
  },
)

onMounted(async () => {
  const example = params.get('example') ?? 'quick-start'
  await store.loadExample(example)
  store.watchPersist()
  initialLoaded.value = true
  store.setSandboxFile('index.html', sandboxHtml)
  window.setTimeout(() => void runNow(), 300)
})

onBeforeUnmount(() => {
  window.clearTimeout(autoTimer)
})
</script>

<template>
  <div class="pg-editor">
    <header class="pg-editor__toolbar">
      <div class="pg-editor__brand">
        <span class="pg-editor__logo" aria-hidden="true">P</span>
        <span class="pg-editor__name">Print Studio Playground</span>
      </div>
      <div class="pg-editor__actions">
        <label class="pg-editor__field">
          示例
          <select
            class="pg-editor__select"
            :value="state.exampleId"
            @change="switchExample"
          >
            <option
              v-for="item in editorExamples"
              :key="item.id"
              :value="item.id"
            >
              {{ item.label }}
            </option>
          </select>
        </label>
        <button
          class="pg-editor__button pg-editor__button--primary"
          type="button"
          :disabled="state.running"
          @click="runNow"
        >
          ▶ 运行
          <kbd>Ctrl+↵</kbd>
        </button>
        <label class="pg-editor__toggle">
          <input v-model="state.autoRun" type="checkbox" />
          自动运行
        </label>
        <button class="pg-editor__button" type="button" @click="resetExample">
          重置
        </button>
        <button class="pg-editor__button" type="button" @click="copyCurrent">
          复制
        </button>
        <button
          class="pg-editor__button"
          type="button"
          @click="fileInput?.click()"
        >
          导入
        </button>
        <button class="pg-editor__button" type="button" @click="exportCurrent">
          导出
        </button>
        <input
          ref="fileInput"
          type="file"
          accept=".js,.ts,.json,.txt"
          hidden
          @change="importFile"
        />
        <!-- 布局切换固定在工具栏：预览面板隐藏后仍可恢复原始布局 -->
        <div class="pg-editor__layout">
          <button
            :class="{ 'is-active': layout === 'editor' }"
            type="button"
            title="仅编辑器"
            @click="layout = 'editor'"
          >
            代码
          </button>
          <button
            :class="{ 'is-active': layout === 'split' }"
            type="button"
            title="分栏"
            @click="layout = 'split'"
          >
            分栏
          </button>
          <button
            :class="{ 'is-active': layout === 'preview' }"
            type="button"
            title="仅预览"
            @click="layout = 'preview'"
          >
            预览
          </button>
        </div>
        <span
          class="pg-editor__status"
          :class="`pg-editor__status--${lastStatus}`"
        >
          {{ statusText }}
        </span>
      </div>
    </header>

    <div class="pg-editor__main" :class="`pg-editor__main--${layout}`">
      <aside class="pg-editor__files">
        <div class="pg-editor__files-head">
          <span>文件</span>
          <button
            class="pg-editor__icon"
            type="button"
            title="新建文件"
            @click="promptCreate"
          >
            ＋
          </button>
        </div>
        <ul class="pg-editor__file-list">
          <li
            v-for="name in store.fileList.value"
            :key="name"
            :class="{ 'is-active': name === state.activeFile }"
          >
            <button
              class="pg-editor__file"
              type="button"
              @click="state.activeFile = name"
            >
              {{ name }}
            </button>
            <span
              v-if="!store.isReadOnly(name) && name !== 'main.js'"
              class="pg-editor__file-ops"
            >
              <button
                class="pg-editor__icon"
                type="button"
                title="重命名"
                @click="promptRename(name)"
              >
                ✎
              </button>
              <button
                class="pg-editor__icon"
                type="button"
                title="删除"
                @click="promptDelete(name)"
              >
                ✕
              </button>
            </span>
            <span
              v-else-if="store.isReadOnly(name)"
              class="pg-editor__file-ro"
              title="沙盒文件（只读）"
            >
              只读
            </span>
          </li>
        </ul>
      </aside>

      <section v-show="layout !== 'preview'" class="pg-editor__code">
        <MonacoView
          ref="monacoRef"
          :file-name="state.activeFile"
          :content="currentContent"
          :readonly="isReadOnlyFile"
          @change="(value: string) => store.updateFile(state.activeFile, value)"
        />
      </section>

      <section v-show="layout !== 'editor'" class="pg-editor__preview">
        <div class="pg-editor__preview-head">
          <span>预览</span>
        </div>
        <div class="pg-editor__preview-body">
          <RunnerFrame ref="runnerRef" @log="onLog" @status="onStatus" />
        </div>
      </section>
    </div>

    <footer
      class="pg-editor__console"
      :class="{ 'is-collapsed': !consoleOpen }"
    >
      <div class="pg-editor__console-head">
        <button
          class="pg-editor__console-toggle"
          type="button"
          @click="consoleOpen = !consoleOpen"
        >
          控制台
          <span v-if="errorCount > 0" class="pg-editor__badge">
            {{ errorCount }}
          </span>
          <span class="pg-editor__console-arrow">
            {{ consoleOpen ? '▾' : '▸' }}
          </span>
        </button>
        <button class="pg-editor__button" type="button" @click="clearLogs">
          清空
        </button>
      </div>
      <div v-show="consoleOpen" class="pg-editor__console-body">
        <div v-if="logs.length === 0" class="pg-editor__console-empty">
          暂无日志。console 输出与运行错误将显示在这里。
        </div>
        <div
          v-for="(log, index) in logs"
          :key="index"
          class="pg-editor__log"
          :class="`pg-editor__log--${log.level}`"
        >
          {{ log.text }}
        </div>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.pg-editor {
  /* 根节点直接挂在 #app 下，用 100% 高度而非 flex:1 */
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--pg-bg);
  color: var(--pg-text);
}

/* ---- 工具栏 ---- */
.pg-editor__toolbar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 14px;
  background: var(--pg-panel);
  border-bottom: 1px solid var(--pg-border);
}

.pg-editor__brand {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pg-editor__logo {
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: linear-gradient(135deg, #3b86ea, #0d5cc4);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
}

.pg-editor__name {
  font-size: 14px;
  font-weight: 600;
}

.pg-editor__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.pg-editor__field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--pg-text-secondary);
  font-size: 12px;
}

.pg-editor__select {
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--pg-border-strong);
  border-radius: var(--pg-radius-small);
  background: var(--pg-bg-raised);
  color: var(--pg-text);
  font-size: 12px;
}

.pg-editor__button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--pg-border-strong);
  border-radius: var(--pg-radius-small);
  background: var(--pg-bg-raised);
  color: var(--pg-text);
  font-size: 12px;
  cursor: pointer;
  text-decoration: none;
  transition:
    border-color 0.15s,
    color 0.15s,
    background-color 0.15s;
}

.pg-editor__button:hover {
  border-color: var(--pg-accent);
  color: var(--pg-accent-strong);
}

.pg-editor__button--primary {
  background: var(--pg-accent);
  border-color: var(--pg-accent);
  color: #fff;
}

.pg-editor__button--primary:hover {
  background: var(--pg-accent-strong);
  color: #fff;
}

.pg-editor__button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.pg-editor__button kbd {
  font-family: var(--pg-mono);
  font-size: 10px;
  opacity: 0.75;
}

.pg-editor__toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--pg-text-secondary);
  cursor: pointer;
}

.pg-editor__status {
  font-size: 12px;
  color: var(--pg-text-tertiary);
}

.pg-editor__status--done {
  color: var(--pg-success);
}

.pg-editor__status--error {
  color: var(--pg-danger);
}

.pg-editor__status--running {
  color: var(--pg-accent-strong);
}

/* ---- 主区 ---- */
.pg-editor__main {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 170px minmax(0, 1fr) minmax(0, 1fr);
  gap: 8px;
  padding: 8px 10px;
}

.pg-editor__main--editor {
  grid-template-columns: 170px minmax(0, 1fr);
}

.pg-editor__main--editor .pg-editor__preview {
  display: none;
}

.pg-editor__main--preview {
  grid-template-columns: minmax(0, 1fr);
}

.pg-editor__main--preview .pg-editor__files,
.pg-editor__main--preview .pg-editor__code {
  display: none;
}

/* ---- 文件树 ---- */
.pg-editor__files {
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  background: var(--pg-panel);
  overflow: hidden;
}

.pg-editor__files-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  font-size: 12px;
  color: var(--pg-text-secondary);
  border-bottom: 1px solid var(--pg-border);
}

.pg-editor__file-list {
  flex: 1;
  margin: 0;
  padding: 4px;
  list-style: none;
  overflow-y: auto;
}

.pg-editor__file-list li {
  display: flex;
  align-items: center;
  border-radius: var(--pg-radius-small);
}

.pg-editor__file-list li.is-active {
  background: var(--pg-accent-soft);
}

.pg-editor__file {
  flex: 1;
  min-width: 0;
  padding: 5px 8px;
  border: 0;
  background: transparent;
  color: var(--pg-text);
  font-size: 12px;
  font-family: var(--pg-mono);
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pg-editor__file-ops {
  display: none;
  gap: 2px;
  padding-right: 4px;
}

.pg-editor__file-ro {
  padding-right: 6px;
  color: var(--pg-text-tertiary);
  font-size: 10px;
}

.pg-editor__file-list li:hover .pg-editor__file-ops {
  display: inline-flex;
}

.pg-editor__icon {
  width: 20px;
  height: 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--pg-text-secondary);
  font-size: 11px;
  cursor: pointer;
}

.pg-editor__icon:hover {
  background: var(--pg-panel-hover);
  color: var(--pg-text);
}

/* ---- 代码区 ---- */
.pg-editor__code {
  min-height: 0;
  min-width: 0;
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  overflow: hidden;
  background: var(--pg-log-bg);
}

/* ---- 预览区 ---- */
.pg-editor__preview {
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  background: var(--pg-bg-raised);
  overflow: hidden;
}

.pg-editor__preview-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  font-size: 12px;
  color: var(--pg-text-secondary);
  border-bottom: 1px solid var(--pg-border);
}

.pg-editor__layout {
  display: inline-flex;
  gap: 2px;
}

.pg-editor__layout button {
  height: 22px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--pg-text-tertiary);
  font-size: 11px;
  cursor: pointer;
}

.pg-editor__layout button.is-active {
  border-color: var(--pg-border-strong);
  background: var(--pg-panel-hover);
  color: var(--pg-text);
}

.pg-editor__preview-body {
  flex: 1;
  min-height: 0;
}

/* ---- 控制台 ---- */
.pg-editor__console {
  flex: none;
  height: 170px;
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--pg-border);
  background: var(--pg-panel);
  transition: height 0.15s;
}

.pg-editor__console.is-collapsed {
  height: 34px;
}

.pg-editor__console-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 10px;
}

.pg-editor__console-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  background: transparent;
  color: var(--pg-text);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.pg-editor__console-arrow {
  color: var(--pg-text-tertiary);
}

.pg-editor__badge {
  min-width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--pg-danger);
  color: #fff;
  font-size: 10px;
}

.pg-editor__console-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 10px 8px;
  font-family: var(--pg-mono);
  font-size: 12px;
  line-height: 1.55;
}

.pg-editor__console-empty {
  color: var(--pg-text-tertiary);
}

.pg-editor__log {
  white-space: pre-wrap;
  word-break: break-all;
  color: var(--pg-text-secondary);
}

.pg-editor__log--warn {
  color: #e3b341;
}

.pg-editor__log--error {
  color: var(--pg-danger);
}

/* ---- 移动端 ---- */
@media (max-width: 900px) {
  .pg-editor__main {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
  }

  .pg-editor__main .pg-editor__files {
    display: none;
  }

  .pg-editor__main--editor,
  .pg-editor__main--preview {
    grid-template-rows: minmax(0, 1fr);
  }
}
</style>
