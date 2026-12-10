<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'

import type { OutputActions, RunnerLog } from './runner-frame.vue'

import { findEditorExample, sceneExamples } from './editor-examples'
import { createEditorState, ENTRY, isProjectFile } from './project'
import RunnerFrame from './runner-frame.vue'

const MonacoView = defineAsyncComponent(() => import('./monaco-view.vue'))
const props = defineProps<{
  exampleId: string
  previewOnly: boolean
  showPicker: boolean
}>()
const store = createEditorState()
const { state } = store

const runnerRef = ref<InstanceType<typeof RunnerFrame>>()
const logs = ref<RunnerLog[]>([])
const errorCount = ref(0)
const consoleOpen = ref(false)
const views = [
  ['code', '代码'],
  ['preview', '预览'],
  ['split', '两栏'],
] as const
const view = ref<(typeof views)[number][0]>(
  props.previewOnly ? 'preview' : 'split',
)
const exampleTitle = computed(() => findEditorExample(state.exampleId)?.label)
const fileInput = ref<HTMLInputElement>()
const initialLoaded = ref(false)
const editorReady = ref(props.previewOnly)
const outputActions = ref<OutputActions>()
const lastStatus = ref<'done' | 'error' | 'idle' | 'running'>('idle')
const isChangingExample = ref(false)
let runGeneration = 0
let autoTimer: number | undefined

const currentContent = computed(() => state.files[state.activeFile] ?? '')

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

watch(lastStatus, (status) => {
  if (props.previewOnly && window.parent !== window) {
    window.parent.postMessage(
      { source: 'print-studio-demo', status },
      window.location.origin,
    )
  }
})

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function runNow() {
  if (!editorReady.value || !initialLoaded.value || isChangingExample.value) {
    return
  }

  window.clearTimeout(autoTimer)
  const generation = ++runGeneration
  runnerRef.value?.invalidate()
  clearLogs()
  outputActions.value = undefined
  onStatus('running')
  try {
    const files = await store.runnableFiles()
    if (generation === runGeneration) {
      runnerRef.value?.run(files)
    }
  } catch (error) {
    if (generation === runGeneration) {
      onRunError(error)
    }
  }
}

function onEditorReady() {
  editorReady.value = true
  if (initialLoaded.value) {
    void runNow()
  }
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
  state.running = status === 'running'
  lastStatus.value = status
  if (status === 'error') consoleOpen.value = true
}

async function changeExample(load: () => Promise<void>) {
  if (isChangingExample.value) {
    return
  }

  isChangingExample.value = true
  window.clearTimeout(autoTimer)
  runGeneration += 1
  runnerRef.value?.invalidate()
  outputActions.value = undefined
  onStatus('running')
  try {
    await load()
  } catch (error) {
    onRunError(error)
    return
  } finally {
    isChangingExample.value = false
  }
  await runNow()
}

async function resetExample() {
  await changeExample(store.resetExample)
}

async function switchExample(event: Event) {
  const id = (event.target as HTMLSelectElement).value
  await changeExample(async () => {
    await store.loadExample(id)
    const url = new URL(window.location.href)
    url.searchParams.set('example', id)
    window.history.replaceState(window.history.state, '', url)
  })
}

function onOutputReady(actions: OutputActions) {
  outputActions.value = actions
}

function onRunError(error: unknown) {
  onLog({ level: 'error', text: String(error), time: Date.now() })
  onStatus('error')
}

function printOutput() {
  runnerRef.value?.print()
}

function exportPdf() {
  runnerRef.value?.exportPdf()
}

function downloadPdf(blob: Blob, name = `${state.exampleId}.pdf`) {
  downloadBlob(blob, name)
}

function copyCurrent() {
  void navigator.clipboard.writeText(currentContent.value)
}

function exportCurrent() {
  const blob = new Blob([currentContent.value], {
    type: state.activeFile.endsWith('.json')
      ? 'application/json'
      : 'text/typescript',
  })
  downloadBlob(blob, state.activeFile)
}

async function importFile(event: Event) {
  const inputEl = event.target as HTMLInputElement
  const file = inputEl.files?.[0]
  inputEl.value = ''
  if (!file) {
    return
  }
  const name = file.name
  if (!isProjectFile(name)) {
    onLog({
      level: 'warn',
      text: '仅支持导入 .ts 和 .json 文件',
      time: Date.now(),
    })
    consoleOpen.value = true
    return
  }
  const content = await file.text()
  if (!Object.hasOwn(state.files, name)) store.createFile(name)
  store.updateFile(name, content)
  store.selectFile(name)
}

function promptCreate() {
  const name = window.prompt('新文件名（.ts 或 .json）', 'utils.ts')?.trim()
  if (name && !store.createFile(name)) window.alert('文件名无效或已存在')
}

function promptRename(name: string) {
  const next = window.prompt('重命名为（.ts 或 .json）', name)?.trim()
  if (next && next !== name && !store.renameFile(name, next)) {
    window.alert('文件名无效或已存在')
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

function onRunShortcut(event: KeyboardEvent): void {
  if (
    event.key === 'Enter' &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    !event.isComposing &&
    !event.defaultPrevented
  ) {
    event.preventDefault()
    void runNow()
  }
}

// 自动运行：文件变更后 1.2s 防抖执行
watch(
  () => JSON.stringify(state.files),
  () => {
    if (!state.autoRun || !initialLoaded.value || isChangingExample.value) {
      return
    }
    window.clearTimeout(autoTimer)
    autoTimer = window.setTimeout(() => void runNow(), 1200)
  },
)

onMounted(async () => {
  window.addEventListener('keydown', onRunShortcut)
  try {
    await store.loadExample(props.exampleId, props.previewOnly)
  } catch (error) {
    onRunError(error)
    return
  }
  initialLoaded.value = true
  if (editorReady.value) {
    void runNow()
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onRunShortcut)
  runGeneration += 1
  window.clearTimeout(autoTimer)
})
</script>

<template>
  <div class="ps-pg-editor">
    <header v-if="!previewOnly" class="ps-pg-editor__toolbar">
      <div class="ps-pg-editor__brand">
        <span class="ps-pg-editor__logo" aria-hidden="true">P</span>
        <span class="ps-pg-editor__name">Print Studio Playground</span>
      </div>
      <div class="ps-pg-editor__actions">
        <label v-if="showPicker" class="ps-pg-editor__field">
          示例
          <select
            class="ps-pg-editor__select"
            :disabled="isChangingExample"
            :value="state.exampleId"
            @change="switchExample"
          >
            <option
              v-for="item in sceneExamples"
              :key="item.id"
              :value="item.id"
            >
              {{ item.label }}
            </option>
          </select>
        </label>
        <span v-else class="ps-pg-editor__example-title">
          {{ exampleTitle }}
        </span>
        <div class="ps-pg-editor__views" role="group" aria-label="切换视图">
          <button
            v-for="[id, label] in views"
            :key="id"
            type="button"
            class="ps-pg-editor__button"
            :aria-pressed="view === id"
            @click="view = id"
          >
            {{ label }}
          </button>
        </div>
        <button
          class="ps-pg-editor__button ps-pg-editor__button--primary"
          type="button"
          :disabled="state.running || !editorReady || isChangingExample"
          @click="runNow"
        >
          ▶ 运行
          <kbd>Ctrl+↵</kbd>
        </button>
        <label class="ps-pg-editor__toggle">
          <input v-model="state.autoRun" type="checkbox" />
          自动运行
        </label>
        <button
          class="ps-pg-editor__button"
          type="button"
          @click="resetExample"
        >
          重置
        </button>
        <button class="ps-pg-editor__button" type="button" @click="copyCurrent">
          复制
        </button>
        <button
          class="ps-pg-editor__button"
          type="button"
          @click="fileInput?.click()"
        >
          导入
        </button>
        <button
          class="ps-pg-editor__button"
          type="button"
          @click="exportCurrent"
        >
          导出
        </button>
        <input
          ref="fileInput"
          type="file"
          accept=".ts,.json"
          hidden
          @change="importFile"
        />
      </div>
    </header>

    <main
      class="ps-pg-editor__main"
      :data-view="view"
      :data-embed="previewOnly"
    >
      <section
        v-if="!previewOnly"
        v-show="view !== 'preview'"
        class="ps-pg-editor__workspace"
        aria-label="代码工作区"
      >
        <aside class="ps-pg-editor__files">
          <div class="ps-pg-editor__files-head">
            <span>文件</span>
            <button
              class="ps-pg-editor__icon"
              type="button"
              title="新建文件"
              @click="promptCreate"
            >
              ＋
            </button>
          </div>
          <ul class="ps-pg-editor__file-list">
            <li
              v-for="name in store.fileList.value"
              :key="name"
              :data-active="name === state.activeFile"
            >
              <button
                class="ps-pg-editor__file"
                type="button"
                @click="store.selectFile(name)"
              >
                {{ name }}
              </button>
              <span v-if="name !== ENTRY" class="ps-pg-editor__file-ops">
                <button
                  class="ps-pg-editor__icon"
                  type="button"
                  title="重命名"
                  @click="promptRename(name)"
                >
                  ✎
                </button>
                <button
                  class="ps-pg-editor__icon"
                  type="button"
                  title="删除"
                  @click="promptDelete(name)"
                >
                  ✕
                </button>
              </span>
            </li>
          </ul>
        </aside>

        <div data-test-part="pg-editor__code" class="ps-pg-editor__code">
          <MonacoView
            :file-name="state.activeFile"
            :files="state.files"
            :content="currentContent"
            @initialization-error="onRunError"
            @ready="onEditorReady"
            @change="
              (value: string) => store.updateFile(state.activeFile, value)
            "
          />
        </div>
      </section>

      <section
        v-show="view !== 'code'"
        class="ps-pg-editor__preview"
        aria-label="运行预览"
      >
        <div
          v-if="!previewOnly || outputActions?.print || outputActions?.pdf"
          class="ps-pg-editor__preview-head"
        >
          <span v-if="!previewOnly">预览</span>
          <div
            v-if="outputActions?.print || outputActions?.pdf"
            class="ps-pg-editor__output-actions"
          >
            <button
              v-if="outputActions?.print"
              class="ps-pg-editor__button"
              type="button"
              @click="printOutput"
            >
              打印
            </button>
            <button
              v-if="outputActions?.pdf"
              class="ps-pg-editor__button"
              type="button"
              @click="exportPdf"
            >
              导出 PDF
            </button>
          </div>
        </div>
        <div class="ps-pg-editor__preview-body">
          <RunnerFrame
            ref="runnerRef"
            @log="onLog"
            @output-ready="onOutputReady"
            @pdf="downloadPdf"
            @status="onStatus"
          />
        </div>
      </section>
    </main>

    <footer
      v-if="!previewOnly || consoleOpen"
      class="ps-pg-editor__console"
      :data-collapsed="!consoleOpen"
    >
      <div class="ps-pg-editor__console-head">
        <button
          class="ps-pg-editor__console-toggle"
          type="button"
          @click="consoleOpen = !consoleOpen"
        >
          控制台
          <span v-if="errorCount > 0" class="ps-pg-editor__badge">
            {{ errorCount }}
          </span>
          <span class="ps-pg-editor__console-arrow">
            {{ consoleOpen ? '▾' : '▸' }}
          </span>
        </button>
        <span
          v-if="!previewOnly"
          role="status"
          data-test-part="pg-editor__status"
          class="ps-pg-editor__status"
          :class="`ps-pg-editor__status--${lastStatus}`"
        >
          {{ statusText }}
        </span>
        <button class="ps-pg-editor__button" type="button" @click="clearLogs">
          清空
        </button>
      </div>
      <div v-show="consoleOpen" class="ps-pg-editor__console-body">
        <div v-if="logs.length === 0" class="ps-pg-editor__console-empty">
          暂无日志。console 输出与运行错误将显示在这里。
        </div>
        <div
          v-for="(log, index) in logs"
          :key="index"
          data-test-part="pg-editor__log"
          class="ps-pg-editor__log"
          :class="`ps-pg-editor__log--${log.level}`"
        >
          {{ log.text }}
        </div>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.ps-pg-editor {
  /* 根节点直接挂在 #app 下，用 100% 高度而非 flex:1 */
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--pg-bg);
  color: var(--pg-text);
}

/* ---- 工具栏 ---- */
.ps-pg-editor__toolbar {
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

.ps-pg-editor__brand {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ps-pg-editor__logo {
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

.ps-pg-editor__name {
  font-size: 14px;
  font-weight: 600;
}

.ps-pg-editor__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.ps-pg-editor__field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--pg-text-secondary);
  font-size: 12px;
}

.ps-pg-editor__select {
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--pg-border-strong);
  border-radius: var(--pg-radius-small);
  background: var(--pg-bg-raised);
  color: var(--pg-text);
  font-size: 12px;
}

.ps-pg-editor__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  line-height: 1;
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

.ps-pg-editor__button:hover {
  border-color: var(--pg-accent);
  color: var(--pg-accent-strong);
}

.ps-pg-editor__button--primary {
  background: var(--pg-accent);
  border-color: var(--pg-accent);
  color: #fff;
}

.ps-pg-editor__button--primary:hover {
  background: var(--pg-accent-strong);
  color: #fff;
}

.ps-pg-editor__button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.ps-pg-editor__button kbd {
  font-family: var(--pg-mono);
  font-size: 10px;
  opacity: 0.75;
}

.ps-pg-editor__toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--pg-text-secondary);
  cursor: pointer;
}

.ps-pg-editor__status {
  font-size: 12px;
  color: var(--pg-text-tertiary);
}

.ps-pg-editor__status--done {
  color: var(--pg-success);
}

.ps-pg-editor__status--error {
  color: var(--pg-danger);
}

.ps-pg-editor__status--running {
  color: var(--pg-accent-strong);
}

.ps-pg-editor__views,
.ps-pg-editor__output-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.ps-pg-editor__views button[aria-pressed='true'] {
  border-color: var(--pg-accent);
  color: var(--pg-accent-strong);
}

.ps-pg-editor__example-title {
  color: var(--pg-text-secondary);
}

/* ---- 主区 ---- */
.ps-pg-editor__main {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: 8px;
  padding: 8px 10px;
}

.ps-pg-editor__main[data-view='split'] {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}

.ps-pg-editor__main[data-embed='true'] {
  padding: 0;
}

.ps-pg-editor__workspace {
  display: grid;
  grid-template-columns: minmax(112px, 23%) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: 8px;
  min-height: 0;
  min-width: 0;
}

/* ---- 文件树 ---- */
.ps-pg-editor__files {
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  background: var(--pg-panel);
  overflow: hidden;
}

.ps-pg-editor__files-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 10px;
  font-size: 12px;
  color: var(--pg-text-secondary);
  border-bottom: 1px solid var(--pg-border);
}

.ps-pg-editor__file-list {
  flex: 1;
  margin: 0;
  padding: 4px;
  list-style: none;
  overflow-y: auto;
}

.ps-pg-editor__file-list li {
  display: flex;
  align-items: center;
  border-radius: var(--pg-radius-small);
}

.ps-pg-editor__file-list li[data-active='true'] {
  background: var(--pg-accent-soft);
}

.ps-pg-editor__file {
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

.ps-pg-editor__file-ops {
  display: none;
  gap: 2px;
  padding-right: 4px;
}

.ps-pg-editor__file-list li:hover .ps-pg-editor__file-ops {
  display: inline-flex;
}

.ps-pg-editor__icon {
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

.ps-pg-editor__icon:hover {
  background: var(--pg-panel-hover);
  color: var(--pg-text);
}

/* ---- 代码区 ---- */
.ps-pg-editor__code {
  min-height: 0;
  min-width: 0;
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  overflow: hidden;
  background: var(--pg-log-bg);
}

/* ---- 预览区 ---- */
.ps-pg-editor__preview {
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  background: var(--pg-bg-raised);
  overflow: hidden;
}

.ps-pg-editor__preview-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 10px;
  font-size: 12px;
  color: var(--pg-text-secondary);
  border-bottom: 1px solid var(--pg-border);
}

.ps-pg-editor__preview-head .ps-pg-editor__output-actions {
  margin-left: auto;
}

.ps-pg-editor__preview-body {
  position: relative;
  flex: 1;
  min-height: 0;
}

/* ---- 控制台 ---- */
.ps-pg-editor__console {
  flex: none;
  height: 170px;
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--pg-border);
  background: var(--pg-panel);
  transition: height 0.15s;
}

.ps-pg-editor__console[data-collapsed='true'] {
  height: 36px;
}

.ps-pg-editor__console-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 10px;
}

.ps-pg-editor__console-toggle {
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

.ps-pg-editor__console-arrow {
  color: var(--pg-text-tertiary);
}

.ps-pg-editor__badge {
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

.ps-pg-editor__console-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 10px 8px;
  font-family: var(--pg-mono);
  font-size: 12px;
  line-height: 1.55;
}

.ps-pg-editor__console-empty {
  color: var(--pg-text-tertiary);
}

.ps-pg-editor__log {
  white-space: pre-wrap;
  word-break: break-all;
  color: var(--pg-text-secondary);
}

.ps-pg-editor__log--warn {
  color: #e3b341;
}

.ps-pg-editor__log--error {
  color: var(--pg-danger);
}

/* ---- 移动端 ---- */
@media (max-width: 900px) {
  .ps-pg-editor__workspace {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }

  .ps-pg-editor__output-actions {
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .ps-pg-editor__file-list {
    display: flex;
    overflow-x: auto;
  }

  .ps-pg-editor__file-list li {
    flex: none;
  }
}
</style>
