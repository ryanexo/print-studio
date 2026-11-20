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
import type { PluginInput } from '@/designer/plugins/types'
import type { PrintDesignerProps, StartupStage } from '@/designer/types'

import { PopupContainerKey } from '@/components/popup-layer/container'
import { ZIndexKey } from '@/composables/use-z-index'
import { registerDragScope } from '@/core/pointer-drag'
import DesignerShell from '@/designer/components/designer-shell.vue'
import {
  createEditorContext,
  EditorContextKey,
} from '@/designer/context/editor-context'
import { i18n } from '@/locales/runtime'

import { createStartupLoading } from './components/startup/startup-loading'
import { bindEditorView } from './context/editor-view'
import { getDesignerContext, onDesignerDispose } from './facade/bindings'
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
  (props.studio ? getDesignerContext(props.studio) : props.context) ??
  createEditorContext({
    createDocument: props.presets ? createInitialDocument : undefined,
    elements: props.elements,
    initialDocument: props.initialDocument,
    onSave: props.onSave ? saveDocument : undefined,
    parsers: props.parsers,
    rendering: props.rendering,
    resources: props.resources,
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
const offDesignerDispose = props.studio
  ? onDesignerDispose(props.studio, disposeDesigner)
  : undefined
const offCommandError = ctx.events.on('command:error', ({ error }) =>
  emit('error', error),
)

async function initializeDesigner(): Promise<void> {
  installBuiltinPlugins(ctx, (plugin) => {
    const dispose = ctx.plugins.useScoped(plugin)
    pluginDisposers.push(dispose)
  })

  if (props.settings) {
    store.view.updateSettings(props.settings)
  }
  if (props.zIndex !== undefined) {
    store.zIndex.configure(props.zIndex)
  }

  const presetsPlugin = createPresetsPlugin(props.presets ?? {})
  ctx.plugins.trustHostPlugin(presetsPlugin)
  await usePlugin(presetsPlugin)
  for (const plugin of props.plugins ?? []) {
    if (isDisposed) {
      return
    }

    // 宿主直传的 DesignerPlugin 没有 manifest，装配层需要先授信；
    // 携带 manifest 的 PluginDefinition / PluginFunction 自行通过校验。
    if (!('manifest' in plugin)) {
      ctx.plugins.trustHostPlugin(plugin)
    }
    await usePlugin(plugin)
  }
}

async function usePlugin(plugin: PluginInput): Promise<void> {
  await ctx.plugins.useScoped(plugin, (dispose) => {
    if (isDisposed) {
      dispose()
    } else {
      pluginDisposers.push(dispose)
    }
  })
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
  offDesignerDispose?.()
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

async function showStartupStage(stage: StartupStage): Promise<void> {
  props.startup?.onStageChange?.(stage)
  await loading?.showStage(stage)
}

async function retryStartup(): Promise<void> {
  try {
    await props.startup?.onRetry?.()
  } catch (error) {
    await ctx.errors.capture(error, { source: 'designer.startup.retry' })
  }
}

async function startDesigner(): Promise<void> {
  if (!root.value) {
    return
  }

  try {
    if (props.startup?.showLoading !== false) {
      loading = createStartupLoading(
        root.value,
        false,
        props.startup?.onRetry ? retryStartup : undefined,
      )
    }
    await showStartupStage('designer')

    if (isDisposed) {
      return
    }

    await initializeDesigner()
    if (isDisposed) {
      return
    }

    await showStartupStage('workspace')

    if (isDisposed) {
      return
    }

    isInitialized.value = true
    await nextTick()

    if (isDisposed) {
      return
    }

    await showStartupStage('ready')
    await loading?.dismiss()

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
  <div
    ref="root"
    class="print-studio relative h-full"
    :lang="i18n.global.locale.value"
    tabindex="-1"
  >
    <designer-shell v-if="isInitialized" v-bind="props.ui" />
  </div>
</template>

<style scoped>
.print-studio {
  --popup-mask-min-width: var(--designer-min-width, 0px);
  --popup-mask-min-height: var(--designer-min-height, 0px);
  isolation: isolate;
}
</style>
