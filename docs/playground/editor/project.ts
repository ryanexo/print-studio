import type { editor, languages } from 'monaco-editor'

import { computed, onScopeDispose, reactive } from 'vue'

import { defaultExampleId, findEditorExample } from './editor-examples'
import { deleteProject, loadProject, saveProject } from './idb'

export interface EditorState {
  activeFile: string
  autoRun: boolean
  exampleId: string
  files: Record<string, string>
  running: boolean
}

export const ENTRY = 'main.ts'
const PERSIST_KEY = 'pg-editor-ts'
let transpileGeneration = 0

export function isProjectFile(name: string): boolean {
  return /^[\p{L}\p{N}_$][\p{L}\p{N}_.$-]*\.(?:ts|json)$/u.test(name)
}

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
    const { configureMonacoWorkers, configureTypeScript } =
      await import('./monaco-workers')
    configureMonacoWorkers()
    const monaco = await import('monaco-editor')
    configureTypeScript(monaco)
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
    activeFile: ENTRY,
    autoRun: true,
    exampleId: defaultExampleId,
    files: {},
    running: false,
  })
  const fileList = computed(() =>
    Object.keys(state.files).sort((left, right) =>
      left === ENTRY ? -1 : right === ENTRY ? 1 : left.localeCompare(right),
    ),
  )
  let persistTimer: number | undefined
  let pendingSave: Promise<void> = Promise.resolve()

  function flushPersist() {
    if (persistTimer !== undefined) {
      window.clearTimeout(persistTimer)
      persistTimer = undefined
      const key = `${PERSIST_KEY}:${state.exampleId}`
      const project = {
        activeFile: state.activeFile,
        files: { ...state.files },
        savedAt: Date.now(),
      }
      pendingSave = pendingSave.then(() => saveProject(key, project))
    }
    return pendingSave
  }
  onScopeDispose(() => {
    void flushPersist()
  })

  function schedulePersist() {
    window.clearTimeout(persistTimer)
    persistTimer = window.setTimeout(() => {
      void flushPersist()
    }, 500)
  }

  async function loadExample(exampleId: string, forceInitial = false) {
    await flushPersist()
    const example = findEditorExample(exampleId)
    if (!example) throw new Error(`找不到示例：${exampleId}`)
    const saved = forceInitial
      ? null
      : await loadProject(`${PERSIST_KEY}:${exampleId}`)
    state.exampleId = exampleId
    state.files =
      saved && typeof saved.files[ENTRY] === 'string'
        ? Object.fromEntries(
            Object.entries(saved.files).filter(([name]) => isProjectFile(name)),
          )
        : { ...example.files }
    state.activeFile =
      saved && Object.hasOwn(state.files, saved.activeFile)
        ? saved.activeFile
        : ENTRY
  }

  function selectFile(name: string) {
    if (!Object.hasOwn(state.files, name)) return
    state.activeFile = name
    schedulePersist()
  }

  function updateFile(name: string, content: string) {
    if (!Object.hasOwn(state.files, name)) return
    state.files[name] = content
    schedulePersist()
  }

  function createFile(name: string) {
    if (!isProjectFile(name) || Object.hasOwn(state.files, name)) return false
    state.files[name] = ''
    selectFile(name)
    return true
  }

  function renameFile(oldName: string, nextName: string) {
    if (
      oldName === ENTRY ||
      !Object.hasOwn(state.files, oldName) ||
      !isProjectFile(nextName) ||
      Object.hasOwn(state.files, nextName)
    )
      return false
    state.files[nextName] = state.files[oldName]
    delete state.files[oldName]
    if (state.activeFile === oldName) state.activeFile = nextName
    schedulePersist()
    return true
  }

  function removeFile(name: string) {
    if (name === ENTRY || !Object.hasOwn(state.files, name)) return false
    delete state.files[name]
    if (state.activeFile === name) state.activeFile = ENTRY
    schedulePersist()
    return true
  }

  async function resetExample() {
    window.clearTimeout(persistTimer)
    persistTimer = undefined
    await pendingSave
    await deleteProject(`${PERSIST_KEY}:${state.exampleId}`)
    await loadExample(state.exampleId, true)
  }

  return {
    createFile,
    fileList,
    loadExample,
    removeFile,
    renameFile,
    resetExample,
    runnableFiles: () => transpileTs({ ...state.files }),
    selectFile,
    state,
    updateFile,
  }
}
