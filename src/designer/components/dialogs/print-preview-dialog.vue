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
const headerActions = computed<ActionProps[]>(() => {
  return [
    {
      id: 'toggle-data',
      slots: {
        icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'database' })],
      },
      text: trans('designer.previewDialog.printDataButton'),
      theme: dataPanelOpen.value ? 'primary' : 'default',
      variant: 'outline',
    },
    {
      disabled: !canPrint.value,
      id: 'print',
      slots: {
        icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'printer' })],
      },
      text: trans('designer.previewDialog.printButton'),
    },
  ]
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
  if (context.id === 'toggle-data') {
    dataPanelOpen.value = !dataPanelOpen.value
  } else if (context.id === 'print' && canPrint.value) {
    printFrame()
  }
}

function onPageChange(event: Event): void {
  selectPage(Number((event.target as HTMLInputElement).value))
}

function onZoomChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'page' || value === 'width') {
    setFitMode(value)
  } else {
    setZoom(Number(value))
  }
}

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
      <span class="preview-dialog__title">
        {{ trans('designer.previewDialog.dialogTitle') }}
      </span>
      <span class="preview-dialog__document">
        {{ props.source.name }}
      </span>
    </template>
    <template #header-actions>
      <button-group :actions="headerActions" @click="onHeaderClick" />
    </template>

    <div class="preview-dialog__toolbar">
      <div class="preview-dialog__controls">
        <button
          class="preview-dialog__icon-button"
          :class="{ 'preview-dialog__icon-button--active': navigationOpen }"
          :title="trans('designer.previewDialog.pagesLabel')"
          :aria-label="trans('designer.previewDialog.pagesLabel')"
          :aria-pressed="navigationOpen"
          @click="navigationOpen = !navigationOpen"
        >
          <icon name="layers" />
        </button>
        <span class="preview-dialog__divider"></span>
        <button
          class="preview-dialog__icon-button preview-dialog__previous"
          :disabled="!ready || currentPage <= 1 || busy"
          :title="trans('designer.previewDialog.previousPage')"
          :aria-label="trans('designer.previewDialog.previousPage')"
          @click="selectPage(currentPage - 1)"
        >
          <icon name="chevron-right" />
        </button>
        <input
          class="preview-dialog__page-input"
          type="number"
          min="1"
          :max="pages.length || 1"
          :value="currentPage"
          :disabled="!ready || busy"
          :aria-label="trans('designer.previewDialog.goToPage')"
          @change="onPageChange"
        />
        <span class="preview-dialog__count">
          {{
            trans('designer.previewDialog.pageCountSuffix', {
              count: pages.length,
            })
          }}
        </span>
        <button
          class="preview-dialog__icon-button"
          :disabled="!ready || currentPage >= pages.length || busy"
          :title="trans('designer.previewDialog.nextPage')"
          :aria-label="trans('designer.previewDialog.nextPage')"
          @click="selectPage(currentPage + 1)"
        >
          <icon name="chevron-right" />
        </button>
      </div>
      <div class="preview-dialog__controls">
        <button
          class="preview-dialog__icon-button"
          :disabled="!ready || zoom <= 0.1 || busy"
          :title="trans('designer.builtins.zoomOutTitle')"
          :aria-label="trans('designer.builtins.zoomOutTitle')"
          @click="setZoom(zoom / 1.25)"
        >
          <icon name="minus" />
        </button>
        <select
          class="preview-dialog__zoom-select"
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
          class="preview-dialog__icon-button"
          :disabled="!ready || zoom >= 3 || busy"
          :title="trans('designer.builtins.zoomInTitle')"
          :aria-label="trans('designer.builtins.zoomInTitle')"
          @click="setZoom(zoom * 1.25)"
        >
          <icon name="plus" />
        </button>
        <span class="preview-dialog__divider"></span>
        <div
          class="preview-dialog__modes"
          :aria-label="trans('designer.previewDialog.layoutLabel')"
        >
          <button
            class="preview-dialog__icon-button"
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
            class="preview-dialog__icon-button"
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
        <span class="preview-dialog__divider"></span>
        <button
          class="preview-dialog__icon-button"
          :disabled="busy"
          :title="trans('designer.previewDialog.refreshPreview')"
          :aria-label="trans('designer.previewDialog.refreshPreview')"
          @click="refreshPreview"
        >
          <icon name="loop" />
        </button>
      </div>
    </div>

    <div class="preview-dialog__workspace">
      <aside
        v-if="navigationOpen"
        class="preview-dialog__navigation"
        :aria-label="trans('designer.previewDialog.pagesLabel')"
      >
        <div class="preview-dialog__section-heading">
          <span>{{ trans('designer.previewDialog.pagesLabel') }}</span>
          <span class="preview-dialog__count">{{ pages.length }}</span>
        </div>
        <div class="preview-dialog__page-list">
          <button
            v-for="(page, index) in pages"
            :key="index"
            class="preview-dialog__thumbnail"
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
              class="preview-dialog__thumbnail-paper"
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
            <span class="preview-dialog__dimensions">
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

      <main class="preview-dialog__stage" :aria-busy="busy">
        <iframe
          v-show="!loading && !renderError"
          ref="frameRef"
          data-designer-preview-frame
          :title="trans('designer.previewDialog.dialogTitle')"
          class="preview-dialog__frame"
          sandbox="allow-same-origin allow-modals"
        ></iframe>
        <div v-if="loading" class="preview-dialog__message" role="status">
          <icon name="loop" class="preview-dialog__spinner" />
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
          class="preview-dialog__message preview-dialog__message--error"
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

      <aside v-if="dataPanelOpen" class="preview-dialog__data">
        <div class="preview-dialog__section-heading">
          <span>
            <icon name="database" />
            {{ trans('designer.previewDialog.printDataButton') }}
          </span>
          <button
            class="preview-dialog__icon-button"
            :title="trans('designer.previewDialog.closeData')"
            :aria-label="trans('designer.previewDialog.closeData')"
            @click="dataPanelOpen = false"
          >
            <icon name="close" />
          </button>
        </div>
        <div class="preview-dialog__data-content">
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
          <div class="preview-dialog__data-actions">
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

    <details v-if="warnings.length" class="preview-dialog__warnings">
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
    <footer class="preview-dialog__statusbar">
      <span
        class="preview-dialog__status"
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
      <span class="preview-dialog__scale">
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
.preview-dialog__title {
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 600;
}
.preview-dialog__document {
  min-width: 0;
  margin-left: 10px;
  overflow: hidden;
  color: var(--td-text-color-secondary);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.preview-dialog__toolbar {
  display: flex;
  flex-shrink: 0;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--td-border-level-1-color);
  background: var(--td-bg-color-container);
}
.preview-dialog__controls,
.preview-dialog__modes {
  display: flex;
  align-items: center;
  gap: 4px;
}
.preview-dialog__icon-button {
  display: inline-flex;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--td-text-color-secondary);
  cursor: pointer;
}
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
  cursor: default;
  opacity: 0.35;
}
.preview-dialog__icon-button:focus-visible,
.preview-dialog__thumbnail:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 2px;
}
.preview-dialog__previous :deep(svg) {
  transform: rotate(180deg);
}
.preview-dialog__divider {
  width: 1px;
  height: 16px;
  margin: 0 6px;
  background: var(--td-border-level-1-color);
}
.preview-dialog__page-input,
.preview-dialog__zoom-select {
  height: 28px;
  border: 1px solid var(--td-border-level-2-color);
  border-radius: 4px;
  background: var(--td-bg-color-container);
  color: var(--td-text-color-primary);
  font-size: 12px;
}
.preview-dialog__page-input {
  width: 48px;
  padding: 0 4px;
  text-align: center;
}
.preview-dialog__zoom-select {
  width: 112px;
  padding: 0 6px;
}
.preview-dialog__count {
  color: var(--td-text-color-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.preview-dialog__workspace {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.preview-dialog__navigation {
  display: flex;
  width: 180px;
  flex-shrink: 0;
  flex-direction: column;
  border-right: 1px solid var(--td-border-level-1-color);
  background: var(--td-bg-color-container);
}
.preview-dialog__section-heading {
  display: flex;
  min-height: 42px;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--td-border-level-1-color);
  font-size: 12px;
  font-weight: 600;
}
.preview-dialog__section-heading > span {
  display: flex;
  align-items: center;
  gap: 6px;
}
.preview-dialog__page-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 10px;
  overflow: auto;
}
.preview-dialog__thumbnail {
  display: flex;
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  flex-shrink: 0;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 10px 8px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--td-text-color-primary);
  font-size: 11px;
  cursor: pointer;
}
.preview-dialog__thumbnail:hover {
  background: var(--td-bg-color-container-hover);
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
.preview-dialog__thumbnail-paper {
  display: block;
  box-sizing: border-box;
  width: min(128px, 100%);
  max-width: 100%;
  max-height: 360px;
  overflow: hidden;
  border: 1px solid var(--td-border-level-1-color);
  background: white;
  box-shadow: 0 1px 4px #00000014;
}
.preview-dialog__thumbnail-paper iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  pointer-events: none;
}
.preview-dialog__dimensions {
  color: var(--td-text-color-secondary);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}
.preview-dialog__stage {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  background: #e6e8eb;
}
.preview-dialog__frame {
  width: 100%;
  height: 100%;
  border: 0;
}
.preview-dialog__message {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px;
  color: var(--td-text-color-secondary);
  font-size: 12px;
  text-align: center;
  overflow-wrap: anywhere;
}
.preview-dialog__resource-progress {
  width: 100%;
  margin-top: 8px;
}
.preview-dialog__message--error {
  color: var(--td-error-color);
}
.preview-dialog__spinner {
  width: 24px;
  height: 24px;
  animation: preview-spin 1s linear infinite;
}
.preview-dialog__data {
  display: flex;
  width: 320px;
  max-width: 45%;
  flex-shrink: 0;
  flex-direction: column;
  border-left: 1px solid var(--td-border-level-1-color);
  background: var(--td-bg-color-container);
}
.preview-dialog__data-content {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  padding: 14px;
  overflow: hidden;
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
.preview-dialog__data-actions {
  display: flex;
  flex-shrink: 0;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.preview-dialog__warnings {
  flex-shrink: 0;
  border-top: 1px solid var(--td-warning-color-3);
  background: var(--td-warning-color-1);
  color: var(--td-warning-color-7);
  font-size: 11px;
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
.preview-dialog__statusbar {
  display: flex;
  min-height: 32px;
  flex-shrink: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  padding: 6px 14px;
  border-top: 1px solid var(--td-border-level-1-color);
  background: var(--td-bg-color-container);
  color: var(--td-text-color-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.preview-dialog__status {
  display: inline-flex;
  flex: 1;
  align-items: center;
  gap: 6px;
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
.preview-dialog__scale {
  min-width: 34px;
  text-align: right;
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
    box-shadow: -4px 0 16px #00000015;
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
