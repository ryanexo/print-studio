<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowReactive, watch } from 'vue'

import type { PrintDocument } from '../../core/types'
import type { PrintDesignerProps } from '../types'
import type { DesignerFrameProps } from './view'

import { createEditorRuntime } from '../context/editor-runtime'
import { getDesignerContext, onDesignerDispose } from '../facade/bindings'
import { createPresetDocument } from '../presets'
import { createDesignerFrame } from './host'

const props = defineProps<PrintDesignerProps>()
const emit = defineEmits<{
  'dirty-change': [dirty: boolean]
  dispose: []
  error: [error: unknown]
  ready: [context: ReturnType<typeof createEditorRuntime>]
}>()
const container = ref<HTMLElement>()
const context =
  (props.studio ? getDesignerContext(props.studio) : props.context) ??
  createEditorRuntime({
    classPrefix: props.classPrefix,
    createDocument: props.presets
      ? () => createPresetDocument(props.presets)
      : undefined,
    defaultPreferences: props.defaultPreferences,
    elements: props.elements,
    initialDocument: props.initialDocument,
    onSave: props.onSave ? saveDocument : undefined,
    parsers: props.parsers,
    persistPreferences: props.persistPreferences,
    preferenceStorage: props.preferenceStorage,
    rendering: props.rendering,
    resources: props.resources,
    storage: props.storage ?? false,
  })
let disposeFrame: (() => void) | undefined
let disposed = false
const offError = context.errors.subscribe(({ error }) => emit('error', error))
const offDispose = props.studio
  ? onDesignerDispose(props.studio, dispose)
  : undefined
const viewProps = shallowReactive<DesignerFrameProps>({
  classPrefix: props.classPrefix ?? context.classPrefix,
  context,
  'onDirty-change': (dirty) => emit('dirty-change', dirty),
  onDispose: dispose,
  onError: captureError,
  onReady: () => emit('ready', context),
  plugins: props.plugins,
  presets: props.presets,
  settings: props.settings,
  startup: props.startup,
  ui: props.ui,
  zIndex: props.zIndex,
})

function dispose(): void {
  if (disposed) {
    return
  }
  disposed = true
  offDispose?.()
  offError()
  disposeFrame?.()
  if (!props.context && !props.studio) {
    context.dispose?.()
  }
  emit('dispose')
}

function getDocument(): PrintDocument {
  return context.store().document.getDocument()
}

function loadDocument(document: PrintDocument): void {
  context.store().document.load(document)
}

function isDirty(): boolean {
  return context.store().document.dirty
}

async function saveDocument(document: PrintDocument): Promise<void> {
  await props.onSave?.(document)
}

async function save(): Promise<void> {
  try {
    await context.store().document.save()
  } catch (error) {
    captureError(error)
    throw error
  }
}

function captureError(error: unknown): void {
  void context.errors.capture(error, { source: 'designer.frame' })
}

defineExpose({
  context,
  getDocument,
  isDirty,
  loadDocument,
  save,
})

watch(
  () => props.initialDocument,
  (document) => {
    if (document) {
      loadDocument(document)
    }
  },
)
watch(
  () => props.ui,
  (ui) => {
    viewProps.ui = ui
  },
)
onMounted(async () => {
  if (!container.value || disposed) {
    return
  }
  try {
    disposeFrame = createDesignerFrame(container.value, viewProps)
  } catch (error) {
    try {
      await context.errors.capture(error, { source: 'designer.frame' })
    } finally {
      dispose()
    }
  }
})
onBeforeUnmount(dispose)
</script>

<template>
  <div ref="container" style="height: 100%"></div>
</template>
