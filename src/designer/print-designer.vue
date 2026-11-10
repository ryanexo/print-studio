<script setup lang="ts">
import {
  nextTick,
  onBeforeUnmount,
  onErrorCaptured,
  onMounted,
  provide,
  ref,
  watch,
} from 'vue'

import type { PrintDocument } from '@/core/types'
import type { DesignerPlugin } from '@/designer/plugins/types'
import type { PrintDesignerProps } from '@/designer/types'

import { PopupContainerKey } from '@/components/popup-layer/container'
import { ZIndexKey } from '@/composables/use-z-index'
import { registerDragScope } from '@/core/pointer-drag'
import DesignerShell from '@/designer/components/designer-shell.vue'
import {
  createEditorContext,
  EditorContextKey,
} from '@/designer/context/editor-context'

import { createStartupLoading } from './components/startup/startup-loading'
import { bindEditorView } from './context/editor-view'
import { getStudioContext, onStudioDispose } from './facade/bindings'
import { installBuiltinPlugins } from './plugins/builtins'
import { createPresetDocument, createPresetsPlugin } from './presets'

const props = defineProps<PrintDesignerProps>()
const emit = defineEmits<{
  'dirty-change': [dirty: boolean]
  dispose: []
  error: [error: unknown]
  ready: [context: ReturnType<typeof createEditorContext>]
}>()
const root = ref<HTMLElement>()
const isInitialized = ref(false)
const ctx =
  (props.studio ? getStudioContext(props.studio) : props.context) ??
  createEditorContext({
    createDocument: createInitialDocument,
    elements: props.elements,
    initialDocument: props.initialDocument,
    onSave: props.onSave ? saveDocument : undefined,
    parsers: props.parsers,
    rendering: props.rendering,
    storage: props.storage ?? false,
  })
const store = ctx.store()
let disposeDragScope: (() => void) | undefined
let loading: ReturnType<typeof createStartupLoading> | undefined
let isDisposed = false
const pluginDisposers: (() => void)[] = []
const releaseView = bindEditorView(ctx, {
  dispose: disposeDesigner,
  root: () => root.value,
})
const offStudioDispose = props.studio
  ? onStudioDispose(props.studio, disposeDesigner)
  : undefined
const offCommandError = ctx.events.on('command:error', ({ error }) =>
  emit('error', error),
)

function initializeDesigner(): void {
  installBuiltinPlugins(ctx, usePlugin)

  if (props.settings) {
    store.view.updateSettings(props.settings)
  }
  if (props.zIndex !== undefined) {
    store.zIndex.configure(props.zIndex)
  }

  usePlugin(createPresetsPlugin(props.presets ?? {}))
  for (const plugin of props.plugins ?? []) {
    usePlugin(plugin)
  }
}

function usePlugin(plugin: DesignerPlugin): void {
  pluginDisposers.push(ctx.plugins.useScoped(plugin))
}

function disposeDesigner(): void {
  if (isDisposed) {
    return
  }

  isDisposed = true
  isInitialized.value = false
  emit('dispose')
  loading?.dispose()
  offCommandError()
  offStudioDispose?.()
  disposeDragScope?.()

  for (const dispose of pluginDisposers.reverse()) {
    dispose()
  }

  pluginDisposers.length = 0
  releaseView()

  if (!props.context && !props.studio) {
    ctx.dispose?.()
  }
}

async function saveDocument(document: PrintDocument): Promise<void> {
  await props.onSave?.(document)
}

async function startDesigner(): Promise<void> {
  if (!root.value) {
    return
  }

  try {
    loading = createStartupLoading(root.value)
    await loading.showStage('designer')

    if (isDisposed) {
      return
    }

    initializeDesigner()
    await loading.showStage('workspace')

    if (isDisposed) {
      return
    }

    isInitialized.value = true
    await nextTick()

    if (isDisposed) {
      return
    }

    await loading.showStage('ready')
    await loading.dismiss()

    if (!isDisposed) {
      emit('ready', ctx)
    }
  } catch (error) {
    if (isDisposed) {
      return
    }

    loading?.fail()
    await ctx.errors.capture(error, { source: 'designer.startup' })
    emit('error', error)
  }
}

function createInitialDocument(): PrintDocument {
  return createPresetDocument(props.presets)
}

function getDocument(): PrintDocument {
  return store.document.getDocument()
}

function loadDocument(document: PrintDocument): void {
  store.document.load(document)
}

async function save(): Promise<void> {
  try {
    await store.document.save()
  } catch (error) {
    await ctx.errors.capture(error, { source: 'designer.save' })
    emit('error', error)
    throw error
  }
}

function isDirty(): boolean {
  return store.document.dirty
}

defineExpose({ context: ctx, getDocument, isDirty, loadDocument, save })

provide(EditorContextKey, ctx)
provide(ZIndexKey, ctx.zIndex)
provide(PopupContainerKey, () => root.value)

watch(
  () => props.initialDocument,
  (document) => {
    if (document) {
      loadDocument(document)
    }
  },
)
watch(
  () => store.document.dirty,
  (dirty) => emit('dirty-change', dirty),
)
onErrorCaptured((error) => {
  void ctx.errors.capture(error, { source: 'designer.component' })
  emit('error', error)
  return false
})
onMounted(() => {
  if (root.value) {
    disposeDragScope = registerDragScope(root.value, ctx.events)
  }

  void startDesigner()
})
onBeforeUnmount(() => {
  disposeDesigner()
})
</script>

<template>
  <div ref="root" class="print-studio" theme-mode="dark" tabindex="-1">
    <designer-shell v-if="isInitialized" v-bind="props.ui" />
  </div>
</template>

<style scoped>
.print-studio {
  --popup-mask-min-width: var(--designer-min-width, 0px);
  --popup-mask-min-height: var(--designer-min-height, 0px);

  position: relative;
  isolation: isolate;
  height: 100%;
}
</style>
