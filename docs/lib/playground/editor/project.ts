import { computed, reactive, watch } from 'vue'

import { deleteProject, loadProject, saveProject } from './idb'
import { findEditorExample } from './editor-examples'

export interface EditorState {
  exampleId: string
  files: Record<string, string>
  activeFile: string
  autoRun: boolean
  running: boolean
}

const ENTRY_FILE = 'main.js'
const PERSIST_KEY = 'pg-editor'

export const ENTRY = ENTRY_FILE

/** 把 .ts 文件经 Monaco 内置 TypeScript worker 转译为 JS（预览运行用）。 */
async function transpileTs(files: Record<string, string>): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  const tsNames = Object.keys(files).filter((name) => name.endsWith('.ts'))
  if (tsNames.length === 0) {
    return { ...files }
  }
  try {
    const monaco = await import('monaco-editor')
    const languages = monaco.languages as unknown as {
      typescript: {
        getTypeScriptWorker(): Promise<
          (uri: unknown) => Promise<{
            getEmitOutput(uri: string): Promise<{
              outputFiles?: Array<{ text?: string }>
            }>
          }>
        >
      }
    }
    const getWorker = await languages.typescript.getTypeScriptWorker()
    for (const [name, code] of Object.entries(files)) {
      if (!name.endsWith('.ts')) {
        out[name] = code
        continue
      }
      const uri = monaco.Uri.parse(`file:///pg-transpile/${name}`)
      let model = monaco.editor.getModel(uri)
      if (!model) {
        model = monaco.editor.createModel(code, 'typescript', uri)
      } else {
        model.setValue(code)
      }
      const client = await getWorker(uri)
      const emit = await client.getEmitOutput(uri.toString())
      const js = emit?.outputFiles?.[0]?.text
      out[name.replace(/\.ts$/, '.js')] = js || code
    }
    return out
  } catch (error) {
    console.warn('TypeScript 转译失败，按原样运行', error)
    return { ...files }
  }
}

export function createEditorState() {
  const state = reactive<EditorState>({
    exampleId: 'quick-start',
    files: {},
    activeFile: ENTRY_FILE,
    autoRun: false,
    running: false,
  })

  const fileList = computed(() => Object.keys(state.files).sort((a, b) => {
    if (a === state.activeFile) return -1
    if (b === state.activeFile) return 1
    if (a === ENTRY_FILE) return -1
    if (b === ENTRY_FILE) return 1
    return a.localeCompare(b)
  }))

  let persistTimer: number | undefined

  function schedulePersist() {
    window.clearTimeout(persistTimer)
    persistTimer = window.setTimeout(() => {
      void saveProject(PERSIST_KEY, {
        files: { ...state.files },
        activeFile: state.activeFile,
        savedAt: Date.now(),
      })
    }, 500)
  }

  async function loadExample(exampleId: string, forceInitial = false) {
    const example = findEditorExample(exampleId) ?? {
      id: exampleId,
      label: exampleId,
      files: {
        [ENTRY_FILE]:
          "import { createPrintStudio } from '@printstack/print-studio'\n\nconst studio = createPrintStudio({ storage: false })\ntry {\n  console.log('工作区已创建')\n} finally {\n  studio.dispose()\n}\n",
      },
    }
    if (!forceInitial) {
      const project = await loadProject(`${PERSIST_KEY}:${exampleId}`)
      if (project) {
        state.exampleId = exampleId
        state.files = { ...project.files }
        state.activeFile =
          project.activeFile in project.files ? project.activeFile : ENTRY_FILE
        return
      }
    }
    state.exampleId = exampleId
    state.files = { ...example.files }
    state.activeFile = ENTRY_FILE
  }

  function updateFile(name: string, content: string) {
    if (name in state.files) {
      state.files[name] = content
      schedulePersist()
    }
  }

  function createFile(name: string) {
    const safe = name.trim()
    if (!safe || safe in state.files) return false
    state.files[safe] = ''
    state.activeFile = safe
    schedulePersist()
    return true
  }

  function renameFile(oldName: string, nextName: string) {
    const safe = nextName.trim()
    if (!safe || safe in state.files || oldName === ENTRY_FILE) return false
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
    if (name === ENTRY_FILE || !(name in state.files)) return false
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
    state,
    fileList,
    loadExample,
    updateFile,
    createFile,
    renameFile,
    removeFile,
    resetExample,
    runnableFiles,
    watchPersist,
  }
}

export type EditorStateStore = ReturnType<typeof createEditorState>
