<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type * as Monaco from 'monaco-editor'
import EditorWorker from './editor-worker.js?worker'
import TsWorker from './ts-worker.js?worker'

/** monaco languages.typescript 命名空间的运行时结构（编译选项 + 额外类型库注入） */
interface MonacoTypescriptApi {
  javascriptDefaults: {
    setCompilerOptions(options: Record<string, unknown>): void
    addExtraLib(content: string, filePath?: string): void
  }
  typescriptDefaults: {
    setCompilerOptions(options: Record<string, unknown>): void
    addExtraLib(content: string, filePath?: string): void
  }
  ModuleKind: Record<string, number>
  ScriptTarget: Record<string, number>
  ModuleResolutionKind: Record<string, number>
}

const props = defineProps<{
  fileName: string
  content: string
}>()

const emit = defineEmits<{
  change: [value: string]
}>()

const container = ref<HTMLElement>()
let monaco: typeof Monaco | null = null
let editor: Monaco.editor.IStandaloneCodeEditor | null = null
const models = new Map<string, Monaco.editor.ITextModel>()

function languageOf(name: string): string {
  if (name.endsWith('.ts')) return 'typescript'
  if (name.endsWith('.json')) return 'json'
  return 'javascript'
}

function uriOf(name: string): Monaco.Uri {
  return monaco!.Uri.parse(`file:///project/${name}`)
}

function modelOf(name: string): Monaco.editor.ITextModel {
  const uri = uriOf(name)
  let model = monaco!.editor.getModel(uri)
  if (!model) {
    model = monaco!.editor.createModel(props.content, languageOf(name), uri)
    models.set(name, model)
  }
  return model
}

onMounted(async () => {
  monaco = await import('monaco-editor')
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
  const ts = (monaco as unknown as { languages: { typescript: MonacoTypescriptApi } })
    .languages.typescript
  ts.javascriptDefaults.setCompilerOptions({
    allowNonTsExtensions: true,
    allowJs: true,
    checkJs: false,
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2020,
  })
  ts.typescriptDefaults.setCompilerOptions({
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2020,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowNonTsExtensions: true,
  })
  try {
    const { libDeclarations } = await import('./lib-declarations')
    for (const decl of libDeclarations) {
      ts.typescriptDefaults.addExtraLib(decl.content, `file:///libs/${decl.path}`)
      ts.javascriptDefaults.addExtraLib(
        decl.content,
        `file:///libs/${decl.path}`,
      )
    }
  } catch {
    // dist/lib 产物缺失时降级为无类型提示
  }

  editor = monaco.editor.create(container.value!, {
    model: modelOf(props.fileName),
    theme: document.documentElement.classList.contains('dark')
      ? 'vs-dark'
      : 'vs',
    fontSize: 13,
    minimap: { enabled: false },
    automaticLayout: true,
    scrollBeyondLastLine: false,
    tabSize: 2,
    padding: { top: 10 },
  })

  editor.onDidChangeModelContent(() => {
    emit('change', editor!.getModel()!.getValue())
  })

  // 跟随文档站暗色主题
  const observer = new MutationObserver(() => {
    monaco!.editor.setTheme(
      document.documentElement.classList.contains('dark') ? 'vs-dark' : 'vs',
    )
  })
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  })
  onBeforeUnmount(() => observer.disconnect())
})

watch(
  () => props.fileName,
  (name) => {
    if (!editor || !monaco) return
    editor.setModel(modelOf(name))
  },
)

// 外部内容变化（重置/切换示例）时同步到当前模型
watch(
  () => props.content,
  (value) => {
    const model = editor?.getModel()
    if (model && model.getValue() !== value) {
      model.setValue(value)
    }
  },
)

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

onBeforeUnmount(() => {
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
  <div ref="container" class="pg-monaco" />
</template>

<style scoped>
.pg-monaco {
  height: 100%;
  min-height: 0;
}
</style>
