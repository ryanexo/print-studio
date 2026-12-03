import type { editor, languages } from 'monaco-editor'

import { computed, onScopeDispose, reactive, watch } from 'vue'

import { findEditorExample } from './editor-examples'
import { deleteProject, loadProject, saveProject } from './idb'

export interface EditorState {
  activeFile: string
  autoRun: boolean
  exampleId: string
  files: Record<string, string>
  running: boolean
  /** 沙盒自带文件（index.html 等运行环境文件），只读、不参与持久化 */
  sandboxFiles: Record<string, string>
}

const ENTRY_FILE = 'main.js'
/** 沙盒 HTML 外壳文件名（内容来自 runner.html，编辑器内只读可见） */
const SANDBOX_HTML_FILE = 'index.html'
const PERSIST_KEY = 'pg-editor'
const LEGACY_BATCH_CODES_ENTRIES = [
  `import { renderBatchCodes } from './batch-codes'

const result = await renderBatchCodes()
document.body.innerHTML = result
`,
  `import { buildBatchCodes, batchCodesInput } from './batch-codes'
import { mountBusinessCase } from './mount-business-case'

await mountBusinessCase(buildBatchCodes, batchCodesInput, {
  assets: [{ name: 'string', assetNo: 'string', qrPayload: 'string' }],
})
`,
]
let transpileGeneration = 0

export const SANDBOX_READ_ONLY_FILES = [SANDBOX_HTML_FILE]

export const ENTRY = ENTRY_FILE

/** 把 .ts 文件经 Monaco 内置 TypeScript worker 转译为 JS（预览运行用）。 */
async function transpileTs(
  files: Record<string, string>,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  if (!Object.keys(files).some((name) => name.endsWith('.ts'))) {
    return { ...files }
  }

  const models = new Map<string, editor.ITextModel>()
  const generation = ++transpileGeneration
  try {
    const { configureMonacoWorkers } = await import('./monaco-workers')
    configureMonacoWorkers()
    const monaco = await import('monaco-editor')
    for (const [name, code] of Object.entries(files)) {
      if (!name.endsWith('.ts')) {
        out[name] = code
        continue
      }
      const uri = monaco.Uri.file(`/pg-transpile/${generation}/${name}`)
      models.set(name, monaco.editor.createModel(code, 'typescript', uri))
    }
    // 首次创建 TS 模型会异步激活语言服务；等待模式模块加载后再获取 worker。
    await import('monaco-editor/esm/vs/language/typescript/tsMode.js')
    const getWorker = await monaco.languages.typescript.getTypeScriptWorker()
    for (const [name, model] of models) {
      const uri = model.uri
      const emit = await waitForEmit(name, async () => {
        const client = await getWorker(uri)
        return client.getEmitOutput(uri.toString())
      })
      const js = emit.outputFiles.find((file) => file.name.endsWith('.js'))
      if (!js) {
        throw new Error(`TypeScript 未生成 JavaScript：${name}`)
      }

      const outputName = name.replace(/\.ts$/, '.js')
      if (Object.hasOwn(out, outputName)) {
        throw new Error(`TypeScript 输出文件名冲突：${outputName}`)
      }
      out[outputName] = js.text
    }
    return out
  } finally {
    for (const model of models.values()) {
      model.dispose()
    }
  }
}

async function waitForEmit(
  name: string,
  emit: () => Promise<languages.typescript.EmitOutput>,
) {
  let timeout: number | undefined
  try {
    return await Promise.race([
      emit(),
      new Promise<never>((_, reject) => {
        timeout = window.setTimeout(() => {
          reject(new Error(`TypeScript 转译超时：${name}`))
        }, 60000)
      }),
    ])
  } finally {
    window.clearTimeout(timeout)
  }
}

export function createEditorState() {
  const state = reactive<EditorState>({
    activeFile: ENTRY_FILE,
    autoRun: true,
    exampleId: 'quick-start',
    files: {},
    running: false,
    sandboxFiles: {},
  })

  const fileList = computed(() =>
    [...Object.keys(state.sandboxFiles), ...Object.keys(state.files)].sort(
      (a, b) => {
        if (a === state.activeFile) {
          return -1
        }
        if (b === state.activeFile) {
          return 1
        }
        if (a === SANDBOX_HTML_FILE) {
          return -1
        }
        if (b === SANDBOX_HTML_FILE) {
          return 1
        }
        if (a === ENTRY_FILE) {
          return -1
        }
        if (b === ENTRY_FILE) {
          return 1
        }
        return a.localeCompare(b)
      },
    ),
  )

  let persistTimer: number | undefined

  onScopeDispose(() => window.clearTimeout(persistTimer))

  /** 沙盒自带文件只读：编辑器与文件操作均不可写 */
  function isReadOnly(name: string): boolean {
    return SANDBOX_READ_ONLY_FILES.includes(name) || name in state.sandboxFiles
  }

  function schedulePersist() {
    window.clearTimeout(persistTimer)
    const key = `${PERSIST_KEY}:${state.exampleId}`
    const project = {
      activeFile: state.activeFile,
      files: { ...state.files },
      savedAt: Date.now(),
    }
    persistTimer = window.setTimeout(() => {
      void saveProject(key, project)
    }, 500)
  }

  async function loadExample(exampleId: string, forceInitial = false) {
    const example = findEditorExample(exampleId) ?? {
      files: {
        [ENTRY_FILE]:
          "import { createDesigner } from '@printstack/print-studio'\n\nconst studio = createDesigner({ storage: false })\ntry {\n  console.log('工作区已创建')\n} finally {\n  studio.dispose()\n}\n",
      },
      id: exampleId,
      label: exampleId,
    }
    const initialFile = example.initialFile ?? ENTRY_FILE
    if (!forceInitial) {
      const project = await loadProject(`${PERSIST_KEY}:${exampleId}`)
      if (project) {
        state.exampleId = exampleId
        state.files = Object.fromEntries(
          Object.entries(project.files).filter(([name]) => !isReadOnly(name)),
        )
        if (
          exampleId === 'batch-codes' &&
          LEGACY_BATCH_CODES_ENTRIES.includes(
            state.files[ENTRY_FILE]?.replace(/\r\n/g, '\n'),
          )
        ) {
          state.files[ENTRY_FILE] = example.files[ENTRY_FILE]
        }
        if (Object.hasOwn(state.files, project.activeFile)) {
          state.activeFile = project.activeFile
        } else if (Object.hasOwn(state.files, initialFile)) {
          state.activeFile = initialFile
        } else {
          state.activeFile = ENTRY_FILE
        }
        return
      }
    }
    state.exampleId = exampleId
    state.files = { ...example.files }
    state.activeFile = initialFile
  }

  /** 注册沙盒文件（如 index.html 外壳），只读展示 */
  function setSandboxFile(name: string, content: string) {
    delete state.files[name]
    state.sandboxFiles[name] = content
  }

  function updateFile(name: string, content: string) {
    if (!isReadOnly(name) && name in state.files) {
      state.files[name] = content
      schedulePersist()
    }
  }

  function createFile(name: string) {
    const safe = name.trim()
    if (!safe || isReadOnly(safe) || safe in state.files) {
      return false
    }
    state.files[safe] = ''
    state.activeFile = safe
    schedulePersist()
    return true
  }

  function renameFile(oldName: string, nextName: string) {
    const safe = nextName.trim()
    if (
      !safe ||
      isReadOnly(safe) ||
      isReadOnly(oldName) ||
      !(oldName in state.files) ||
      safe in state.files ||
      oldName === ENTRY_FILE
    ) {
      return false
    }
    const files: Record<string, string> = {}
    for (const [name, content] of Object.entries(state.files)) {
      files[name === oldName ? safe : name] = content
    }
    state.files = files
    if (state.activeFile === oldName) {
      state.activeFile = safe
    }
    schedulePersist()
    return true
  }

  function removeFile(name: string) {
    if (isReadOnly(name) || name === ENTRY_FILE || !(name in state.files)) {
      return false
    }
    const files = { ...state.files }
    delete files[name]
    state.files = files
    if (state.activeFile === name) {
      state.activeFile = ENTRY_FILE
    }
    schedulePersist()
    return true
  }

  async function resetExample() {
    window.clearTimeout(persistTimer)
    await deleteProject(`${PERSIST_KEY}:${state.exampleId}`)
    await loadExample(state.exampleId, true)
  }

  /** 组装可运行文件集：TS 文件转译为 JS 后交给 runner。 */
  async function runnableFiles(): Promise<Record<string, string>> {
    return transpileTs({ ...state.files })
  }

  function watchPersist() {
    watch(
      () => [state.files, state.activeFile],
      () => schedulePersist(),
      { deep: true },
    )
  }

  return {
    createFile,
    fileList,
    isReadOnly,
    loadExample,
    removeFile,
    renameFile,
    resetExample,
    runnableFiles,
    setSandboxFile,
    state,
    updateFile,
    watchPersist,
  }
}

export type EditorStateStore = ReturnType<typeof createEditorState>
