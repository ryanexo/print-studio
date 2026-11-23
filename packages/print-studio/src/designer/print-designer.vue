<script setup lang="ts">
import {
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  watch,
} from 'vue'

import type { PrintDocument } from '@/core/types'
import type { PrintDesignerProps } from '@/designer/types'

import { ErrorBoundary } from '@/components/error-fallback'
import { PopupContainerKey } from '@/components/popup-layer/container'
import { ClassPrefixKey } from '@/composables/use-class-prefix'
import { ZIndexKey } from '@/composables/use-z-index'
import { prefixBem, resolveClassPrefix } from '@/core/bem'
import { describeError } from '@/core/errors'
import { registerDragScope } from '@/core/pointer-drag'
import {
  createEditorContext,
  EditorContextKey,
} from '@/designer/context/editor-context'
import { i18n, trans } from '@/locales/runtime'

import type {
  DesignerBootstrapOptions,
  StartupWorkspace,
} from './startup/bootstrap'

import FallbackBlock from './components/ui/fallback-block.vue'
import Icon from './components/ui/icon.vue'
import { bindEditorView } from './context/editor-view'
import { getDesignerContext, onDesignerDispose } from './facade/bindings'
import { createPresetDocument } from './presets'
import { createDesignerBootstrap } from './startup/bootstrap'
import { initializeDesigner } from './startup/initialize'

const props = defineProps<
  PrintDesignerProps &
    DesignerBootstrapOptions & {
      registerWorkspace?: (workspace: StartupWorkspace) => void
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
    classPrefix: props.classPrefix,
    createDocument: props.presets ? createInitialDocument : undefined,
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
const store = ctx.store()
const classPrefix = resolveClassPrefix(props.classPrefix ?? ctx.classPrefix)
const bem = (name: string) => prefixBem(name, classPrefix)
let disposeDragScope: (() => void) | undefined
let bootstrap: ReturnType<typeof createDesignerBootstrap> | undefined
let isDisposed = false
const releaseView = bindEditorView(ctx, {
  classPrefix,
  dispose: disposeDesigner,
  root: () => root.value,
})
const offDesignerDispose = props.studio
  ? onDesignerDispose(props.studio, disposeDesigner)
  : undefined

function disposeDesigner(): void {
  if (isDisposed) {
    return
  }

  isDisposed = true
  isInitialized.value = false
  emit('dispose')
  bootstrap?.dispose()
  offDesignerDispose?.()
  disposeDragScope?.()

  releaseView()
  if (!props.context && !props.studio) {
    ctx.dispose?.()
  }
}

async function saveDocument(document: PrintDocument): Promise<void> {
  await props.onSave?.(document)
}

function reload(): void {
  window.location.reload()
}

async function startDesigner(parent: HTMLElement): Promise<void> {
  const workspace: StartupWorkspace = {
    initialize(options, signal, lifecycle) {
      return initializeDesigner(ctx, options, signal, lifecycle)
    },
    async load() {
      const { default: DesignerShell } =
        await import('./components/designer-shell.vue')
      shell.value = DesignerShell
    },
    show(visible) {
      isInitialized.value = visible
    },
  }
  if (props.registerWorkspace) {
    props.registerWorkspace(workspace)
    return
  }

  bootstrap = createDesignerBootstrap(ctx, parent, props)
  try {
    await bootstrap.run(() => workspace)
    if (!isDisposed) {
      emit('ready', ctx)
    }
  } catch (error) {
    if (!isDisposed) {
      emit('startupFailure', error)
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
provide(ClassPrefixKey, classPrefix)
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
    void startDesigner(root.value)
  }
})
onBeforeUnmount(() => {
  disposeDesigner()
})
</script>

<template>
  <div
    ref="root"
    class="relative h-full"
    :class="bem('print-studio')"
    data-print-studio
    :lang="i18n.global.locale.value"
    tabindex="-1"
  >
    <t-config-provider :global-config="{ classPrefix }">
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
              <template #icon>
                <icon name="loop" class="h-3.5 w-3.5" />
              </template>
              {{ trans('app.app.resetInterfaceButton') }}
            </t-button>
          </div>
        </template>
      </error-boundary>
    </t-config-provider>
  </div>
</template>

<style scoped>
[data-print-studio] {
  --popup-mask-min-width: var(--designer-min-width, 0px);
  --popup-mask-min-height: var(--designer-min-height, 0px);
  isolation: isolate;
}
</style>
