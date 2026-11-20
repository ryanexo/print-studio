<script setup lang="ts">
import { computed, h, nextTick, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'

import { BaseDialog } from '@/components/base-dialog'
import { ButtonGroup } from '@/components/button-group'
import { trans } from '@/locales/runtime'

import type { PrintPreviewSource } from './print-preview-source'

import DesignerField from '../forms/designer-field.vue'
import Icon from '../ui/icon.vue'
import { usePreviewViewport } from './use-preview-viewport'
import { usePrintPreview } from './use-print-preview'

const props = defineProps<{ source: PrintPreviewSource; timeoutMs?: number }>()
const emit = defineEmits<{
  error: [error: unknown]
  ready: [element: HTMLIFrameElement, warnings: string[]]
}>()
const navigationOpen = ref(true)
const pageListRef = ref<HTMLElement>()
const {
  dataPanelOpen,
  formatInput,
  frameRef,
  inputJson,
  inputPending,
  jsonErrorDetail,
  jsonErrorKey,
  loading,
  printFrame,
  refreshPreview,
  renderError,
  resetToSample,
  resourceProgress,
  warnings,
} = usePrintPreview(props.source, {
  onError(error) {
    emit('error', error)
  },
  onReady(element, warnings) {
    emit('ready', element, warnings)
  },
  timeoutMs: props.timeoutMs,
})
const {
  activePage,
  currentPage,
  fitMode,
  layout,
  onFrameLoad,
  pages,
  ready,
  reset,
  selectPage,
  setFitMode,
  setLayout,
  setZoom,
  zoom,
} = usePreviewViewport(frameRef)
const busy = computed(() => loading.value || inputPending.value)
const canPrint = computed(
  () => ready.value && !busy.value && !renderError.value && !jsonErrorKey.value,
)
const showPrintData = computed(() => props.source.showPrintData ?? true)
const headerActions = computed<ActionProps[]>(() => {
  const actions: ActionProps[] = []
  if (showPrintData.value) {
    actions.push({
      id: 'toggle-data',
      slots: {
        icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'database' })],
      },
      text: trans('designer.previewDialog.printDataButton'),
      theme: dataPanelOpen.value ? 'primary' : 'default',
      variant: 'outline',
    })
  }
  actions.push({
    disabled: !canPrint.value,
    id: 'print',
    slots: {
      icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'printer' })],
    },
    text: trans('designer.previewDialog.printButton'),
  })
  return actions
})
const statusKey = computed(() => {
  if (jsonErrorKey.value || renderError.value) {
    return 'designer.previewDialog.errorStatus'
  }
  if (busy.value || !ready.value) {
    if (resourceProgress.value) {
      return 'designer.previewDialog.loadingResourcesMessage'
    }
    return 'designer.previewDialog.generatingHtmlMessage'
  }
  return 'designer.previewDialog.readyStatus'
})

function onHeaderClick(context: ButtonGroupClickContext): void {
  if (context.id === 'toggle-data' && showPrintData.value) {
    dataPanelOpen.value = !dataPanelOpen.value
  } else if (context.id === 'print' && canPrint.value) {
    printFrame()
  }
}

function onPageChange(event: Event): void {
  selectPage(Number((event.target as HTMLInputElement).value))
}

function revealCurrentThumbnail(): void {
  const list = pageListRef.value
  const thumbnail = list?.querySelector('[aria-current="page"]')
  if (!list || !thumbnail) {
    return
  }

  const viewportTop = list.getBoundingClientRect().top + list.clientTop
  const viewportBottom = viewportTop + list.clientHeight
  const item = thumbnail.getBoundingClientRect()
  if (item.top <= viewportTop && item.bottom >= viewportBottom) {
    return
  }

  if (item.top < viewportTop) {
    list.scrollTop += item.top - viewportTop
  } else if (item.bottom > viewportBottom) {
    list.scrollTop += item.bottom - viewportBottom
  }
}

function onZoomChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'page' || value === 'width') {
    setFitMode(value)
  } else {
    setZoom(Number(value))
  }
}

watch([currentPage, pageListRef, pages], revealCurrentThumbnail, {
  flush: 'post',
})

watch(loading, async (value) => {
  if (value) {
    ready.value = false
  } else if (!renderError.value && props.source.request !== undefined) {
    await nextTick()
    onFrameLoad()
  }
})

watch(
  () => props.source.request,
  (request) => {
    if (request) {
      navigationOpen.value = true
    } else {
      reset()
    }
  },
)
</script>

<template>
  <base-dialog
    :key="props.source.revision"
    :visible="props.source.request !== undefined"
    :title="trans('designer.previewDialog.dialogTitle')"
    width="94vw"
    height="92%"
    :body-padding="false"
    :footer="false"
    @close="props.source.close()"
  >
    <template #header>
      <icon name="printer" class="h-4 w-4 text-accent" />
      <span class="preview-dialog__title shrink-0 text-sm font-semibold">
        {{ trans('designer.previewDialog.dialogTitle') }}
      </span>
      <span
        class="preview-dialog__document min-w-0 ml-2.5 overflow-hidden text-xs whitespace-nowrap text-ellipsis [color:var(--td-text-color-secondary)]"
      >
        {{ props.source.name }}
      </span>
    </template>
    <template #header-actions>
      <button-group :actions="headerActions" @click="onHeaderClick" />
    </template>

    <div
      class="preview-dialog__toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 bg-(--td-bg-color-container) [padding:8px_12px] [border-bottom:1px_solid_var(--td-border-level-1-color)]"
    >
      <div class="preview-dialog__controls flex items-center gap-2">
        <button
          class="preview-dialog__icon-button inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
          :class="{ 'preview-dialog__icon-button--active': navigationOpen }"
          :title="trans('designer.previewDialog.pagesLabel')"
          :aria-label="trans('designer.previewDialog.pagesLabel')"
          :aria-pressed="navigationOpen"
          @click="navigationOpen = !navigationOpen"
        >
          <icon name="layers" />
        </button>
        <span
          class="preview-dialog__divider w-px h-4 [margin:0_6px] [background:var(--td-border-level-1-color)]"
        ></span>
        <button
          class="preview-dialog__icon-button preview-dialog__previous inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
          :disabled="!ready || currentPage <= 1 || busy"
          :title="trans('designer.previewDialog.previousPage')"
          :aria-label="trans('designer.previewDialog.previousPage')"
          @click="selectPage(currentPage - 1)"
        >
          <icon name="chevron-right" />
        </button>
        <input
          class="preview-dialog__page-input text-center rounded bg-(--td-bg-color-container) text-xs w-12 [padding:0_4px]"
          type="number"
          min="1"
          :max="pages.length || 1"
          :value="currentPage"
          :disabled="!ready || busy"
          :aria-label="trans('designer.previewDialog.goToPage')"
          @change="onPageChange"
        />
        <span
          class="preview-dialog__count text-compact [color:var(--td-text-color-secondary)] tabular-nums"
        >
          {{
            trans('designer.previewDialog.pageCountSuffix', {
              count: pages.length,
            })
          }}
        </span>
        <button
          class="preview-dialog__icon-button inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
          :disabled="!ready || currentPage >= pages.length || busy"
          :title="trans('designer.previewDialog.nextPage')"
          :aria-label="trans('designer.previewDialog.nextPage')"
          @click="selectPage(currentPage + 1)"
        >
          <icon name="chevron-right" />
        </button>
      </div>
      <div class="preview-dialog__controls flex items-center gap-2">
        <button
          class="preview-dialog__icon-button inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
          :disabled="!ready || zoom <= 0.1 || busy"
          :title="trans('designer.builtins.zoomOutTitle')"
          :aria-label="trans('designer.builtins.zoomOutTitle')"
          @click="setZoom(zoom / 1.25)"
        >
          <icon name="minus" />
        </button>
        <select
          class="preview-dialog__zoom-select rounded bg-(--td-bg-color-container) text-xs w-28 [padding:0_6px]"
          :value="fitMode === 'manual' ? String(zoom) : fitMode"
          :disabled="!ready || busy"
          :aria-label="trans('designer.previewDialog.zoomLabel')"
          @change="onZoomChange"
        >
          <option value="page">
            {{ trans('designer.previewDialog.fitPage') }}
          </option>
          <option value="width">
            {{ trans('designer.previewDialog.fitWidth') }}
          </option>
          <option
            v-if="
              fitMode === 'manual' && ![0.5, 0.75, 1, 1.5, 2, 3].includes(zoom)
            "
            :value="String(zoom)"
          >
            {{
              trans('designer.infoBar.zoomPercentage', {
                percent: Math.round(zoom * 100),
              })
            }}
          </option>
          <option
            v-for="scale in [0.5, 0.75, 1, 1.5, 2, 3]"
            :key="scale"
            :value="String(scale)"
          >
            {{
              trans('designer.infoBar.zoomPercentage', { percent: scale * 100 })
            }}
          </option>
        </select>
        <button
          class="preview-dialog__icon-button inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
          :disabled="!ready || zoom >= 3 || busy"
          :title="trans('designer.builtins.zoomInTitle')"
          :aria-label="trans('designer.builtins.zoomInTitle')"
          @click="setZoom(zoom * 1.25)"
        >
          <icon name="plus" />
        </button>
        <span
          class="preview-dialog__divider w-px h-4 [margin:0_6px] [background:var(--td-border-level-1-color)]"
        ></span>
        <div
          class="preview-dialog__modes flex items-center gap-2"
          :aria-label="trans('designer.previewDialog.layoutLabel')"
        >
          <button
            class="preview-dialog__icon-button inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
            :class="{
              'preview-dialog__icon-button--active': layout === 'single',
            }"
            :disabled="!ready || busy"
            :aria-pressed="layout === 'single'"
            :title="trans('designer.previewDialog.singlePage')"
            :aria-label="trans('designer.previewDialog.singlePage')"
            @click="setLayout('single')"
          >
            <icon name="file" />
          </button>
          <button
            class="preview-dialog__icon-button inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
            :class="{
              'preview-dialog__icon-button--active': layout === 'continuous',
            }"
            :disabled="!ready || busy"
            :aria-pressed="layout === 'continuous'"
            :title="trans('designer.previewDialog.continuousPages')"
            :aria-label="trans('designer.previewDialog.continuousPages')"
            @click="setLayout('continuous')"
          >
            <icon name="dist-v" />
          </button>
        </div>
        <span
          class="preview-dialog__divider w-px h-4 [margin:0_6px] [background:var(--td-border-level-1-color)]"
        ></span>
        <button
          class="preview-dialog__icon-button inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
          :disabled="busy"
          :title="trans('designer.previewDialog.refreshPreview')"
          :aria-label="trans('designer.previewDialog.refreshPreview')"
          @click="refreshPreview"
        >
          <icon name="loop" />
        </button>
      </div>
    </div>

    <div class="preview-dialog__workspace flex flex-1 min-w-0 min-h-0">
      <aside
        v-if="navigationOpen"
        class="preview-dialog__navigation flex w-45 shrink-0 flex-col bg-(--td-bg-color-container) [border-right:1px_solid_var(--td-border-level-1-color)]"
        :aria-label="trans('designer.previewDialog.pagesLabel')"
      >
        <div
          class="preview-dialog__section-heading flex shrink-0 items-center justify-between gap-2 text-xs font-semibold min-h-10.5 [padding:8px_14px] [border-bottom:1px_solid_var(--td-border-level-1-color)]"
        >
          <span>{{ trans('designer.previewDialog.pagesLabel') }}</span>
          <span
            class="preview-dialog__count text-compact [color:var(--td-text-color-secondary)] tabular-nums"
          >
            {{ pages.length }}
          </span>
        </div>
        <div
          ref="pageListRef"
          class="preview-dialog__page-list flex flex-col gap-3 overflow-auto [padding:14px_10px]"
        >
          <button
            v-for="(page, index) in pages"
            :key="index"
            class="preview-dialog__thumbnail flex box-border w-full min-w-0 shrink-0 flex-col items-center gap-2 rounded bg-transparent text-compact cursor-pointer [padding:10px_8px] [border:1px_solid_transparent] [color:var(--td-text-color-primary)] hover:[background:var(--td-bg-color-container-hover)]"
            :class="{
              'preview-dialog__thumbnail--active': currentPage === index + 1,
            }"
            :aria-current="currentPage === index + 1 ? 'page' : undefined"
            :aria-label="
              trans('designer.previewDialog.pageLabel', { number: index + 1 })
            "
            :disabled="busy || !!renderError"
            @click="selectPage(index + 1)"
          >
            <span
              class="preview-dialog__thumbnail-paper block box-border max-w-full overflow-hidden bg-paper [width:min(128px,_100%)] max-h-90 [border:1px_solid_var(--td-border-level-1-color)] [box-shadow:0_1px_4px_var(--color-shadow-soft)]"
              :style="{ aspectRatio: `${page.width} / ${page.height}` }"
            >
              <iframe
                :srcdoc="page.thumbnail"
                :title="
                  trans('designer.previewDialog.pageLabel', {
                    number: index + 1,
                  })
                "
                tabindex="-1"
                sandbox=""
                loading="lazy"
                scrolling="no"
              ></iframe>
            </span>
            <span>
              <icon name="file" class="inline-block h-3.5 w-3.5 align-middle" />
              {{
                trans('designer.previewDialog.pageLabel', { number: index + 1 })
              }}
            </span>
            <span
              class="preview-dialog__dimensions text-caption [color:var(--td-text-color-secondary)] tabular-nums"
            >
              {{
                trans('designer.previewDialog.pageDimensions', {
                  width: page.width,
                  height: page.height,
                })
              }}
            </span>
          </button>
        </div>
      </aside>

      <main
        class="preview-dialog__stage relative flex-1 min-w-0 min-h-0 bg-preview-canvas"
        :aria-busy="busy"
      >
        <iframe
          v-show="!loading && !renderError"
          ref="frameRef"
          data-designer-preview-frame
          :title="trans('designer.previewDialog.dialogTitle')"
          class="preview-dialog__frame w-full h-full border-0"
          sandbox="allow-same-origin allow-modals"
        ></iframe>
        <div
          v-if="loading"
          class="preview-dialog__message absolute flex flex-col items-center justify-center gap-2 text-xs text-center wrap-anywhere [inset:0] p-6 [color:var(--td-text-color-secondary)]"
          role="status"
        >
          <icon name="loop" class="preview-dialog__spinner w-6 h-6" />
          <span v-if="resourceProgress">
            {{ trans('designer.previewDialog.loadingResourcesMessage') }}
            <span v-if="resourceProgress.total > 0">
              {{
                trans(
                  'designer.previewDialog.imageProgressMessage',
                  resourceProgress,
                )
              }}
            </span>
            <t-progress
              v-if="resourceProgress.total > 0"
              class="preview-dialog__resource-progress"
              :percentage="
                (resourceProgress.loaded / resourceProgress.total) * 100
              "
              :label="false"
              role="progressbar"
              :aria-valuenow="resourceProgress.loaded"
              :aria-valuemin="0"
              :aria-valuemax="resourceProgress.total"
              :aria-label="
                trans('designer.previewDialog.loadingResourcesMessage')
              "
            />
          </span>
          <span v-else>
            {{ trans('designer.previewDialog.generatingHtmlMessage') }}
          </span>
        </div>
        <div
          v-else-if="renderError"
          class="preview-dialog__message preview-dialog__message--error absolute flex flex-col items-center justify-center gap-2 text-xs text-center wrap-anywhere [color:var(--td-error-color)] [inset:0] p-6 [color:var(--td-text-color-secondary)]"
          role="alert"
        >
          <icon name="file" />
          <span>
            {{
              trans('designer.previewDialog.htmlParseFailedMessage', {
                errorMessage:
                  renderError.detail ||
                  trans('designer.previewDialog.unknownErrorMessage'),
              })
            }}
          </span>
          <t-button variant="outline" @click="refreshPreview">
            <template #icon><icon name="loop" class="h-3.5 w-3.5" /></template>
            {{ trans('designer.previewDialog.refreshPreview') }}
          </t-button>
        </div>
      </main>

      <aside
        v-if="showPrintData && dataPanelOpen"
        class="preview-dialog__data flex shrink-0 flex-col bg-(--td-bg-color-container) w-80 [max-width:45%] [border-left:1px_solid_var(--td-border-level-1-color)]"
      >
        <div
          class="preview-dialog__section-heading flex shrink-0 items-center justify-between gap-2 text-xs font-semibold min-h-10.5 [padding:8px_14px] [border-bottom:1px_solid_var(--td-border-level-1-color)]"
        >
          <span>
            <icon name="database" />
            {{ trans('designer.previewDialog.printDataButton') }}
          </span>
          <button
            class="preview-dialog__icon-button inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
            :title="trans('designer.previewDialog.closeData')"
            :aria-label="trans('designer.previewDialog.closeData')"
            @click="dataPanelOpen = false"
          >
            <icon name="close" />
          </button>
        </div>
        <div
          class="preview-dialog__data-content flex flex-1 min-h-0 flex-col p-3.5 overflow-hidden"
        >
          <designer-field
            class="preview-dialog__data-field"
            stacked
            :label="trans('designer.previewDialog.printDataLabel')"
            :validate-status="jsonErrorKey ? 'error' : undefined"
            :tips="
              jsonErrorKey
                ? trans(jsonErrorKey, {
                    errorMessage:
                      jsonErrorDetail ||
                      trans('designer.previewDialog.invalidFormatMessage'),
                  })
                : trans('designer.previewDialog.printDataHint')
            "
          >
            <t-textarea
              v-model="inputJson"
              class="preview-dialog__json"
              :autosize="false"
              :spellcheck="false"
            />
          </designer-field>
          <div
            class="preview-dialog__data-actions flex shrink-0 flex-wrap gap-2 mt-3"
          >
            <t-button variant="outline" @click="formatInput">
              <template #icon>
                <icon name="sliders" class="h-3.5 w-3.5" />
              </template>
              {{ trans('designer.previewDialog.formatJson') }}
            </t-button>
            <t-button variant="text" @click="resetToSample">
              <template #icon>
                <icon name="undo" class="h-3.5 w-3.5" />
              </template>
              {{ trans('designer.previewDialog.restoreSampleButton') }}
            </t-button>
          </div>
        </div>
      </aside>
    </div>

    <details
      v-if="warnings.length"
      class="preview-dialog__warnings shrink-0 text-compact [border-top:1px_solid_var(--td-warning-color-3)] [background:var(--td-warning-color-1)] [color:var(--td-warning-color-7)]"
    >
      <summary>
        {{
          trans('designer.previewDialog.warningCount', {
            count: warnings.length,
          })
        }}
        <icon name="chevron-down" />
      </summary>
      <ol>
        <li v-for="(warning, index) in warnings" :key="index">{{ warning }}</li>
      </ol>
    </details>
    <footer
      class="preview-dialog__statusbar flex min-h-8 shrink-0 flex-wrap items-center gap-4 text-compact bg-(--td-bg-color-container) [padding:6px_14px] [border-top:1px_solid_var(--td-border-level-1-color)] [color:var(--td-text-color-secondary)] tabular-nums"
    >
      <span
        class="preview-dialog__status inline-flex flex-1 items-center gap-2"
        :class="{
          'preview-dialog__status--error': jsonErrorKey || renderError,
        }"
        role="status"
      >
        <span></span>
        {{ trans(statusKey) }}
      </span>
      <span v-if="activePage" class="preview-dialog__page-meta">
        {{
          trans('designer.previewDialog.pageDimensions', {
            width: activePage.width,
            height: activePage.height,
          })
        }}
      </span>
      <span>
        {{
          trans('designer.previewDialog.totalPages', { count: pages.length })
        }}
      </span>
      <span class="preview-dialog__scale min-w-8.5 text-right">
        {{
          trans('designer.infoBar.zoomPercentage', {
            percent: Math.round(zoom * 100),
          })
        }}
      </span>
    </footer>
  </base-dialog>
</template>

<style scoped>
.preview-dialog__icon-button :deep(svg) {
  width: 16px;
  height: 16px;
}
.preview-dialog__icon-button:hover:not(:disabled) {
  background: var(--td-bg-color-container-hover);
  color: var(--td-text-color-primary);
}
.preview-dialog__icon-button--active {
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}
.preview-dialog__icon-button:disabled {
  cursor: not-allowed;
  color: var(--td-text-color-disabled);
}
.preview-dialog__icon-button:focus-visible,
.preview-dialog__thumbnail:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 2px;
}
.preview-dialog__previous :deep(svg) {
  transform: rotate(180deg);
}

.preview-dialog__page-input,
.preview-dialog__zoom-select {
  height: 28px;
  border: 1px solid var(--td-border-level-2-color);
  color: var(--td-text-color-primary);
}

.preview-dialog__section-heading > span {
  display: flex;
  align-items: center;
  gap: 6px;
}

.preview-dialog__thumbnail--active {
  border-color: var(--td-brand-color);
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}
.preview-dialog__thumbnail:disabled {
  cursor: default;
  opacity: 0.5;
}

.preview-dialog__thumbnail-paper iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  pointer-events: none;
}

.preview-dialog__resource-progress {
  width: 100%;
  margin-top: 8px;
}

.preview-dialog__spinner {
  animation: preview-spin 1s linear infinite;
}

.preview-dialog__data-field,
.preview-dialog__data-field :deep(.t-form__controls),
.preview-dialog__data-field :deep(.t-form__controls-content),
.preview-dialog__data-field :deep(.designer-field__body),
.preview-dialog__data-field :deep(.designer-field__control) {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  align-items: stretch;
}
.preview-dialog__data-field {
  margin-bottom: 0;
}
.preview-dialog__data-field :deep(.t-form__label),
.preview-dialog__data-field :deep(.t-input__extra) {
  flex-shrink: 0;
}
.preview-dialog__json {
  flex: 1;
  min-height: 0;
}
.preview-dialog__json :deep(textarea) {
  height: 100%;
  min-height: 0;
  resize: none;
  overflow-y: auto;
  font-family: Consolas, monospace;
  font-size: 12px;
  line-height: 1.7;
}

.preview-dialog__warnings summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 14px;
  cursor: pointer;
}
.preview-dialog__warnings ol {
  max-height: 120px;
  margin: 0;
  padding: 0 24px 10px 32px;
  overflow: auto;
  list-style: decimal;
  overflow-wrap: anywhere;
}
.preview-dialog__warnings li + li {
  margin-top: 5px;
}

.preview-dialog__status > span {
  width: 6px;
  height: 6px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--td-success-color);
}
.preview-dialog__status--error > span {
  background: var(--td-error-color);
}
@keyframes preview-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 900px) {
  .preview-dialog__navigation {
    width: 156px;
  }
  .preview-dialog__data {
    width: 280px;
  }
}
@media (max-width: 640px) {
  .preview-dialog__workspace {
    position: relative;
  }
  .preview-dialog__navigation {
    width: 104px;
  }
  .preview-dialog__page-list {
    padding: 8px 4px;
  }
  .preview-dialog__thumbnail {
    padding: 6px 2px;
  }
  .preview-dialog__thumbnail-paper {
    width: 80px;
  }
  .preview-dialog__thumbnail-paper iframe {
    transform: scale(0.625);
    transform-origin: top left;
    height: 160%;
  }
  .preview-dialog__dimensions,
  .preview-dialog__document,
  .preview-dialog__page-meta {
    display: none;
  }
  .preview-dialog__data {
    position: absolute;
    z-index: 1;
    inset: 0 0 0 auto;
    width: min(320px, 100%);
    max-width: 100%;
    box-shadow: -4px 0 16px var(--color-shadow-soft);
  }
  .preview-dialog__toolbar {
    padding: 6px 8px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .preview-dialog__spinner {
    animation: none;
  }
}
</style>
