<script setup lang="ts">
import {
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  watch,
} from 'vue'

import type { PrintDocument } from '@/core/types'
import type { Designer } from '@/designer-types'
import type {
  DesignerPluginFactory,
  PluginInput,
} from '@/designer/plugins/types'
import type { PrintDesignerProps, StartupStage } from '@/designer/types'

import { ErrorBoundary } from '@/components/error-fallback'
import { PopupContainerKey } from '@/components/popup-layer/container'
import { ZIndexKey } from '@/composables/use-z-index'
import { describeError } from '@/core/errors'
import { registerDragScope } from '@/core/pointer-drag'
import {
  createEditorContext,
  EditorContextKey,
} from '@/designer/context/editor-context'
import { i18n, trans } from '@/locales/runtime'

import { createStartupLoading } from './components/startup/startup-loading'
import FallbackBlock from './components/ui/fallback-block.vue'
import Icon from './components/ui/icon.vue'
import { bindEditorView } from './context/editor-view'
import { getDesignerContext, onDesignerDispose } from './facade/bindings'
import { installBuiltinPlugins } from './plugins/builtins'
import { createPresetDocument, createPresetsPlugin } from './presets'
import { StartupLifecycle } from './startup/lifecycle'
import { StartupPipeline } from './startup/pipeline'

const props = defineProps<
  PrintDesignerProps & {
    setup?: (host: Pick<Designer, 'use'>) => Promise<void> | void
    standalone?: boolean
  }
>()
const emit = defineEmits<{
  'dirty-change': [dirty: boolean]
  dispose: []
  ready: [context: ReturnType<typeof createEditorContext>]
  startupFailure: [error: unknown]
}>()
const root = ref<HTMLElement>()
const shell =
  shallowRef<
    typeof import('@/designer/components/designer-shell.vue').default
  >()
const isInitialized = ref(false)
const ctx =
  (props.studio ? getDesignerContext(props.studio) : props.context) ??
  createEditorContext({
    createDocument: props.presets ? createInitialDocument : undefined,
    elements: props.elements,
    initialDocument: props.initialDocument,
    locale: props.locale,
    localeMessages: props.localeMessages,
    onSave: props.onSave ? saveDocument : undefined,
    parsers: props.parsers,
    persistPreferences: props.persistPreferences,
    preferenceStorage: props.preferenceStorage,
    rendering: props.rendering,
    resources: props.resources,
    storage: props.storage ?? false,
  })
const store = ctx.store()
let disposeDragScope: (() => void) | undefined
let loading: ReturnType<typeof createStartupLoading> | undefined
let isDisposed = false
const lifecycle = new StartupLifecycle()
const startupAbort = new AbortController()
const releaseView = bindEditorView(ctx, {
  dispose: disposeDesigner,
  root: () => root.value,
})
const offDesignerDispose = props.studio
  ? onDesignerDispose(props.studio, disposeDesigner)
  : undefined

async function initializeDesigner(): Promise<void> {
  installBuiltinPlugins(ctx, (plugin) => {
    const dispose = ctx.plugins.useScoped(plugin)
    lifecycle.defer(dispose)
  })

  if (props.settings) {
    store.view.updateSettings(props.settings)
  }
  if (props.zIndex !== undefined) {
    store.zIndex.configure(props.zIndex)
  }

  const presetsPlugin = createPresetsPlugin(props.presets ?? {})
  await usePlugin(presetsPlugin)
  for (const plugin of props.plugins ?? []) {
    if (isDisposed) {
      return
    }

    await usePlugin(plugin)
  }
}

async function setupHost(): Promise<void> {
  const setup = props.setup
  if (!setup) {
    return
  }
  let pending = Promise.resolve()
  let isRegistering = true
  function use<Options>(
    extension: DesignerPluginFactory<Options> | PluginInput,
    options?: Options,
  ): Promise<void> {
    if (!isRegistering) {
      throw new Error('The designer startup setup has finished')
    }
    pending = pending.then(() => usePlugin(extension, options))
    void pending.catch(() => {})
    return pending
  }
  try {
    await setup({ use })
    await pending
  } finally {
    isRegistering = false
  }
}

async function usePlugin<Options>(
  extension: DesignerPluginFactory<Options> | PluginInput,
  options?: Options,
): Promise<void> {
  startupAbort.signal.throwIfAborted()
  const plugin =
    'createPlugin' in extension ? extension.createPlugin(options) : extension
  if (!('manifest' in plugin)) {
    ctx.plugins.trustHostPlugin(plugin)
  }
  await ctx.plugins.useScoped(plugin, (dispose) => lifecycle.defer(dispose))
}

function disposeDesigner(): void {
  if (isDisposed) {
    return
  }

  isDisposed = true
  startupAbort.abort()
  isInitialized.value = false
  emit('dispose')
  loading?.dispose()
  offDesignerDispose?.()
  disposeDragScope?.()

  try {
    lifecycle.dispose()
  } catch (error) {
    void ctx.errors.capture(error, { source: 'designer.cleanup' })
  } finally {
    releaseView()
    if (!props.context && !props.studio) {
      ctx.dispose?.()
    }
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

function reload(): void {
  window.location.reload()
}

async function startDesigner(): Promise<void> {
  if (!root.value) {
    return
  }

  try {
    if (props.startup?.showLoading !== false) {
      const retry = props.startup?.onRetry ? retryStartup : undefined
      loading = createStartupLoading(root.value, props.standalone, retry)
    }

    const pipeline = new StartupPipeline([
      {
        async run() {
          const { default: DesignerShell } =
            await import('./components/designer-shell.vue')
          shell.value = DesignerShell
        },
        stage: 'modules',
      },
      {
        async run() {
          await initializeDesigner()
          startupAbort.signal.throwIfAborted()
          await setupHost()
        },
        stage: 'designer',
      },
      {
        run: () => ctx.locale.initialize(startupAbort.signal),
        stage: 'locale',
      },
      {
        async run() {
          isInitialized.value = true
          await nextTick()
        },
        stage: 'workspace',
      },
      { run: () => loading?.dismiss(), stage: 'ready' },
    ])
    await pipeline.run(showStartupStage, startupAbort.signal)
    emit('ready', ctx)
  } catch (error) {
    if (isDisposed) {
      return
    }

    startupAbort.abort()
    isInitialized.value = false
    loading?.fail()
    try {
      lifecycle.rollback(error)
    } catch (failure) {
      await ctx.errors.capture(failure, { source: 'designer.startup' })
      emit('startupFailure', failure)
    }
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
    <error-boundary :runtime="ctx.errors">
      <component :is="shell" v-if="isInitialized" v-bind="props.ui" />
      <template #fallback="{ error, reset }">
        <div
          class="flex h-full flex-col items-center justify-center gap-4 bg-app text-ink"
          data-designer-fallback
        >
          <fallback-block
            class="h-auto"
            :detail="describeError(error)"
            :retry-text="
              trans(
                props.standalone
                  ? 'app.app.reloadButton'
                  : 'app.app.resetInterfaceButton',
              )
            "
            :title="trans('app.app.fatalErrorTitle')"
            @retry="props.standalone ? reload() : reset()"
          />
          <t-button
            v-if="props.standalone"
            variant="text"
            class="text-xs text-ink-dim underline-offset-2 hover:text-accent hover:underline"
            type="button"
            @click="reset"
          >
            <template #icon><icon name="loop" class="h-3.5 w-3.5" /></template>
            {{ trans('app.app.resetInterfaceButton') }}
          </t-button>
        </div>
      </template>
    </error-boundary>
  </div>
</template>

<style scoped>
.print-studio {
  --popup-mask-min-width: var(--designer-min-width, 0px);
  --popup-mask-min-height: var(--designer-min-height, 0px);
  isolation: isolate;
}
</style>
