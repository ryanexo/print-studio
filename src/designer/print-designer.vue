<script setup lang="ts">
import { cloneDeep } from 'es-toolkit'
import {
  onBeforeUnmount,
  onErrorCaptured,
  onMounted,
  provide,
  ref,
  watch,
} from 'vue'

import type { DesignerSettings } from '@/core/events'
import type { RuntimeConfigOptions } from '@/core/runtime-config'
import type { PrintDocument } from '@/core/types'
import type { DesignerPlugin } from '@/designer/plugins/types'
import type { DocumentStorage } from '@/designer/stores/document-store'
import type { RegistryOptions } from '@/runtime/registries'

import { PopupContainerKey } from '@/components/popup-layer/container'
import { ZIndexKey } from '@/composables/use-z-index'
import {
  createBlankTemplate,
  createPage,
  DOCUMENT_VERSION,
} from '@/core/document-model'
import { registerDragScope } from '@/core/pointer-drag'
import DesignerShell from '@/designer/components/designer-shell.vue'
import {
  createEditorContext,
  EditorContextKey,
} from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import type { DesignerPresets } from './presets'

import { createPresetsPlugin } from './presets'

const props = defineProps<{
  elements?: RegistryOptions['elements']
  initialDocument?: PrintDocument
  onSave?: (document: PrintDocument) => Promise<void>
  parsers?: RegistryOptions['parsers']
  plugins?: DesignerPlugin[]
  presets?: DesignerPresets
  rendering?: RuntimeConfigOptions['rendering']
  settings?: Partial<DesignerSettings>
  storage?: DocumentStorage | false
  ui?: {
    infoBar?: boolean
    menuBar?: boolean
    optionsBar?: boolean
    panels?: boolean
    toolBar?: boolean
  }
  zIndex?: number
}>()
const emit = defineEmits<{
  'dirty-change': [dirty: boolean]
  error: [error: unknown]
  ready: [context: ReturnType<typeof createEditorContext>]
}>()
const root = ref<HTMLElement>()
const ctx = createEditorContext({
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
const offCommandError = ctx.events.on('command:error', ({ error }) =>
  emit('error', error),
)

function initializeDesigner(): void {
  if (props.settings) {
    store.view.updateSettings(props.settings)
  }
  if (props.zIndex !== undefined) {
    store.zIndex.configure(props.zIndex)
  }

  ctx.root = () => root.value
  ctx.plugins.use(createPresetsPlugin(props.presets ?? {}))
  for (const plugin of props.plugins ?? []) {
    ctx.plugins.use(plugin)
  }
}

async function saveDocument(document: PrintDocument): Promise<void> {
  await props.onSave?.(document)
}

function createInitialDocument(): PrintDocument {
  return {
    dataSources: cloneDeep(props.presets?.dataSources ?? []),
    name: trans('core.documentModel.defaultDocumentName'),
    pages: [createPage()],
    templates: [createBlankTemplate()],
    version: DOCUMENT_VERSION,
  }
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

initializeDesigner()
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
  emit('ready', ctx)
})
onBeforeUnmount(() => {
  offCommandError()
  disposeDragScope?.()
  ctx.dispose?.()
})
</script>

<template>
  <div ref="root" class="print-studio" theme-mode="dark" tabindex="-1">
    <designer-shell v-bind="props.ui" />
  </div>
</template>
