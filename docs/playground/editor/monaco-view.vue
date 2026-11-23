<script setup lang="ts">
import type * as Monaco from 'monaco-editor'

import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

import EditorWorker from './editor-worker.js?worker'
import TsWorker from './ts-worker.js?worker'

const props = defineProps<{
  content: string
  fileName: string
  files: Record<string, string>
  /** 沙盒文件（index.html 等）只读展示 */
  readonly?: boolean
}>()

const emit = defineEmits<{
  change: [value: string]
  initializationError: [error: unknown]
  ready: []
}>()

const container = ref<HTMLElement>()
let monaco: null | typeof Monaco = null
let editor: Monaco.editor.IStandaloneCodeEditor | null = null
const models = new Map<string, Monaco.editor.ITextModel>()
const extraLibs: Monaco.IDisposable[] = []
let observer: MutationObserver | undefined
let isDisposed = false
let isSyncingModel = false

function languageOf(name: string): string {
  if (name.endsWith('.ts')) {
    return 'typescript'
  }
  if (name.endsWith('.json')) {
    return 'json'
  }
  if (name.endsWith('.html') || name.endsWith('.css')) {
    return name.slice(name.lastIndexOf('.') + 1)
  }
  return 'javascript'
}

function requireMonaco(): typeof Monaco {
  if (!monaco) {
    throw new Error('Monaco is not initialized')
  }
  return monaco
}

function uriOf(name: string): Monaco.Uri {
  return requireMonaco().Uri.parse(`file:///project/${name}`)
}

function modelOf(
  name: string,
  content = props.content,
): Monaco.editor.ITextModel {
  const uri = uriOf(name)
  let model = requireMonaco().editor.getModel(uri)
  if (!model) {
    model = requireMonaco().editor.createModel(content, languageOf(name), uri)
    models.set(name, model)
  }
  return model
}

function syncModels() {
  if (!editor) {
    return
  }

  isSyncingModel = true
  try {
    for (const [name, content] of Object.entries(props.files)) {
      const model = modelOf(name, content)
      if (model.getValue() !== content) {
        model.setValue(content)
      }
    }

    const activeModel = modelOf(props.fileName)
    if (activeModel.getValue() !== props.content) {
      activeModel.setValue(props.content)
    }
    editor.setModel(activeModel)
    editor.updateOptions({ readOnly: props.readonly ?? false })

    for (const [name, model] of models) {
      if (!Object.hasOwn(props.files, name) && name !== props.fileName) {
        model.dispose()
        models.delete(name)
      }
    }
  } finally {
    isSyncingModel = false
  }
}

async function initializeEditor() {
  const loadedMonaco = await import('monaco-editor')
  if (isDisposed) {
    return
  }
  const selfWindow = self as unknown as {
    MonacoEnvironment?: { getWorker: (id: string, label: string) => Worker }
  }
  if (!selfWindow.MonacoEnvironment) {
    selfWindow.MonacoEnvironment = {
      getWorker(_id, label) {
        if (label === 'typescript' || label === 'javascript') {
          return new TsWorker()
        }
        return new EditorWorker()
      },
    }
  }

  const { libDeclarations } = await import('./lib-declarations')
  if (isDisposed || !container.value) {
    return
  }

  monaco = loadedMonaco
  const ts = monaco.languages.typescript
  ts.javascriptDefaults.setCompilerOptions({
    allowJs: true,
    allowNonTsExtensions: true,
    checkJs: false,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    target: ts.ScriptTarget.ES2020,
  })
  ts.typescriptDefaults.setCompilerOptions({
    allowNonTsExtensions: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    target: ts.ScriptTarget.ES2020,
  })
  ts.typescriptDefaults.setEagerModelSync(true)
  ts.javascriptDefaults.setEagerModelSync(true)
  for (const { content, path } of libDeclarations) {
    const uri = `file:///project/node_modules/@printstack/print-studio/${path}`
    extraLibs.push(ts.typescriptDefaults.addExtraLib(content, uri))
    extraLibs.push(ts.javascriptDefaults.addExtraLib(content, uri))
  }

  editor = monaco.editor.create(container.value, {
    automaticLayout: true,
    fontSize: 13,
    minimap: { enabled: false },
    model: modelOf(props.fileName),
    padding: { top: 10 },
    readOnly: props.readonly ?? false,
    scrollBeyondLastLine: false,
    tabSize: 2,
    theme: document.documentElement.classList.contains('dark')
      ? 'vs-dark'
      : 'vs',
  })

  syncModels()
  editor.onDidChangeModelContent(() => {
    if (isSyncingModel) {
      return
    }

    const value = editor?.getModel()?.getValue()
    if (value !== undefined) {
      emit('change', value)
    }
  })

  // 跟随文档站暗色主题
  observer = new MutationObserver(() => {
    requireMonaco().editor.setTheme(
      document.documentElement.classList.contains('dark') ? 'vs-dark' : 'vs',
    )
  })
  observer.observe(document.documentElement, {
    attributeFilter: ['class'],
    attributes: true,
  })
  emit('ready')
}

watch(
  () => [props.files, props.fileName, props.content, props.readonly],
  syncModels,
  { deep: true },
)

onMounted(async () => {
  try {
    await initializeEditor()
  } catch (error) {
    if (!isDisposed) {
      emit('initializationError', error)
    }
  }
})

onBeforeUnmount(() => {
  isDisposed = true
  observer?.disconnect()
  editor?.dispose()
  for (const lib of extraLibs) {
    lib.dispose()
  }
  for (const model of models.values()) {
    model.dispose()
  }
  models.clear()
  editor = null
  monaco = null
})
</script>

<template>
  <div ref="container" data-test-part="pg-monaco" class="ps-pg-monaco"></div>
</template>

<style scoped>
.ps-pg-monaco {
  height: 100%;
  min-height: 0;
}
</style>
