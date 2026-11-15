<script setup lang="ts">
import type * as Monaco from 'monaco-editor'

import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

import EditorWorker from './editor-worker.js?worker'
import TsWorker from './ts-worker.js?worker'

/** monaco languages.typescript 命名空间的运行时结构（编译选项 + 额外类型库注入） */
interface MonacoTypescriptApi {
  javascriptDefaults: {
    addExtraLib(content: string, filePath?: string): void
    setCompilerOptions(options: Record<string, unknown>): void
  }
  ModuleKind: Record<string, number>
  ModuleResolutionKind: Record<string, number>
  ScriptTarget: Record<string, number>
  typescriptDefaults: {
    addExtraLib(content: string, filePath?: string): void
    setCompilerOptions(options: Record<string, unknown>): void
  }
}

const props = defineProps<{
  content: string
  fileName: string
  /** 沙盒文件（index.html 等）只读展示 */
  readonly?: boolean
}>()

const emit = defineEmits<{
  change: [value: string]
}>()

const container = ref<HTMLElement>()
let monaco: null | typeof Monaco = null
let editor: Monaco.editor.IStandaloneCodeEditor | null = null
const models = new Map<string, Monaco.editor.ITextModel>()
let observer: MutationObserver | undefined
let isDisposed = false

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

function modelOf(name: string): Monaco.editor.ITextModel {
  const uri = uriOf(name)
  let model = requireMonaco().editor.getModel(uri)
  if (!model) {
    model = requireMonaco().editor.createModel(
      props.content,
      languageOf(name),
      uri,
    )
    models.set(name, model)
  }
  return model
}

function refreshModelContent(name: string, content: string) {
  const model = models.get(name)
  if (model && model.getValue() !== content) {
    model.setValue(content)
  }
}

defineExpose({
  /** Ctrl+Enter 运行等快捷键注册 */
  addCommand(keybinding: number, handler: () => void) {
    editor?.addCommand(keybinding, handler)
  },
  refreshModelContent,
})

watch(
  () => props.fileName,
  (name) => {
    if (!editor || !monaco) {
      return
    }
    editor.setModel(modelOf(name))
  },
)

// 外部内容变化（重置/切换示例）时同步到当前模型
watch(
  () => props.readonly,
  (value) => {
    editor?.updateOptions({ readOnly: value })
  },
)

watch(
  () => props.content,
  (value) => {
    const model = editor?.getModel()
    if (model && model.getValue() !== value) {
      model.setValue(value)
    }
  },
)

onMounted(async () => {
  const loadedMonaco = await import('monaco-editor')
  if (isDisposed) {
    return
  }
  monaco = loadedMonaco
  const selfWindow = self as unknown as {
    MonacoEnvironment?: { getWorker: (id: string, label: string) => Worker }
  }
  if (!selfWindow.MonacoEnvironment) {
    const editorWorker = new EditorWorker()
    const tsWorker = new TsWorker()
    selfWindow.MonacoEnvironment = {
      getWorker(_id, label) {
        return label === 'typescript' || label === 'javascript'
          ? tsWorker
          : editorWorker
      },
    }
  }

  // print-studio 类型注入：编辑器获得真实签名补全
  // （monaco-editor 0.5x 的 typescript 语言命名空间类型经旧版声明暴露，运行时结构稳定，此处用局部类型收窄）
  const ts = (
    monaco as unknown as { languages: { typescript: MonacoTypescriptApi } }
  ).languages.typescript
  ts.javascriptDefaults.setCompilerOptions({
    allowJs: true,
    allowNonTsExtensions: true,
    checkJs: false,
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2020,
  })
  ts.typescriptDefaults.setCompilerOptions({
    allowNonTsExtensions: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2020,
  })
  try {
    const { libDeclarations } = await import('./lib-declarations')
    for (const decl of libDeclarations) {
      ts.typescriptDefaults.addExtraLib(
        decl.content,
        `file:///libs/${decl.path}`,
      )
      ts.javascriptDefaults.addExtraLib(
        decl.content,
        `file:///libs/${decl.path}`,
      )
    }
  } catch {
    // dist/lib 产物缺失时降级为无类型提示
  }

  if (isDisposed || !container.value) {
    return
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

  editor.onDidChangeModelContent(() => {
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
})

onBeforeUnmount(() => {
  isDisposed = true
  observer?.disconnect()
  for (const model of models.values()) {
    model.dispose()
  }
  models.clear()
  editor?.dispose()
  editor = null
  monaco = null
})
</script>

<template>
  <div ref="container" class="pg-monaco"></div>
</template>

<style scoped>
.pg-monaco {
  height: 100%;
  min-height: 0;
}
</style>
