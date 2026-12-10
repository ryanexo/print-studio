<script setup lang="ts">
import type { SelectValue } from 'tdesign-vue-next'

import { computed, h, nextTick, ref, useTemplateRef, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '../../../components/button-group'
import type { PreviewDialogOptions } from '../../../designer-types'
import type { PrintPreviewSource } from './print-preview-source'

import { BaseDialog } from '../../../components/base-dialog'
import { ButtonGroup } from '../../../components/button-group'
import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { trans } from '../../../locales/runtime'
import { vControlAttributes } from '../forms/control-attributes'
import DesignerField from '../forms/designer-field.vue'
import ValidatedNumberField from '../forms/validated-number-field.vue'
import Icon from '../ui/icon.vue'
import { usePreviewThumbnails } from './use-preview-thumbnails'
import { usePreviewViewport } from './use-preview-viewport'
import { usePrintPreview } from './use-print-preview'

const bem = useClassPrefix()
const props = defineProps<{
  dialog?: PreviewDialogOptions
  source: PrintPreviewSource
  timeoutMs?: number
}>()
const emit = defineEmits<{
  error: [error: unknown]
  ready: [element: HTMLIFrameElement, warnings: string[]]
}>()
const dialogRef = useTemplateRef('dialogRef')
const navigationOpen = ref(true)
const pageListRef = ref<HTMLElement>()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const {
  dataPanelOpen,
  formatInput,
  frameRef,
  inputJson,
  inputPending,
  jsonErrorDetail,
  jsonErrorKey,
  loading,
  paged,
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
} = usePreviewViewport(frameRef, (event) => {
  dialogRef.value?.closeFromKeyboard(event)
})
const thumbnails = usePreviewThumbnails(
  pageListRef,
  pages,
  paged,
  currentPage,
  (error) => props.source.capture(error),
)
const {
  bodyStyle: thumbnailBodyStyle,
  paperStyle: thumbnailPaperStyle,
  visible: visibleThumbnails,
} = thumbnails
const busy = computed(() => loading.value || inputPending.value)
const canPrint = computed(
  () => ready.value && !busy.value && !renderError.value && !jsonErrorKey.value,
)
const canNavigate = computed(
  () => ready.value && !busy.value && pages.value.length > 0,
)
const showPrintData = computed(() => props.source.showPrintData ?? true)
const zoomOptions = computed(() => {
  const scales = [0.5, 0.75, 1, 1.5, 2, 3]
  if (fitMode.value === 'manual' && !scales.includes(zoom.value)) {
    scales.unshift(zoom.value)
  }
  return [
    { label: trans('designer.previewDialog.fitPage'), value: 'page' },
    { label: trans('designer.previewDialog.fitWidth'), value: 'width' },
    ...scales.map((scale) => {
      return {
        label: trans('designer.infoBar.zoomPercentage', {
          percent: Math.round(scale * 100),
        }),
        value: String(scale),
      }
    }),
  ]
})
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
  if (props.source.print) {
    actions.push({
      disabled: !canPrint.value,
      id: 'print',
      slots: {
        icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'printer' })],
      },
      text: trans('designer.previewDialog.printButton'),
    })
  }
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
  } else if (context.id === 'print' && props.source.print && canPrint.value) {
    printFrame()
  }
}

function onPageChange(value: number | undefined): void {
  if (value !== undefined) {
    selectPage(value)
  }
}

function revealCurrentThumbnail(): void {
  if (thumbnails.virtual.value) {
    return
  }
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

function onZoomChange(value: SelectValue): void {
  if (value === 'page' || value === 'width') {
    setFitMode(value)
  } else if (typeof value === 'string') {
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
    if (!loading.value) {
      onFrameLoad(paged.value)
    }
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
    ref="dialogRef"
    :key="props.source.revision"
    :visible="props.source.request !== undefined"
    :title="trans('designer.previewDialog.dialogTitle')"
    :width="props.dialog?.width ?? '94%'"
    :height="props.dialog?.height ?? '92%'"
    :draggable="props.dialog?.draggable ?? true"
    :close-on-esc-keydown="props.dialog?.closeOnEscKeydown ?? true"
    :close-on-overlay-click="props.dialog?.closeOnOverlayClick ?? false"
    :body-padding="false"
    :footer="false"
    @close="props.source.close()"
  >
    <template #header>
      <icon name="printer" class="h-4 w-4 text-accent" />
      <span
        class="shrink-0 text-sm font-semibold"
        :class="bem('preview-dialog__title')"
      >
        {{ trans('designer.previewDialog.dialogTitle') }}
      </span>
      <span
        data-component="preview-dialog__document"
        class="min-w-0 ml-2.5 overflow-hidden text-xs whitespace-nowrap text-ellipsis [color:var(--td-text-color-secondary)]"
        :class="bem('preview-dialog__document')"
      >
        {{ props.source.name }}
      </span>
    </template>
    <template #header-actions>
      <button-group :actions="headerActions" @click="onHeaderClick" />
    </template>

    <div
      data-component="preview-dialog__toolbar"
      class="flex shrink-0 flex-wrap items-center justify-between gap-2 bg-(--td-bg-color-container) [padding:8px_12px] [border-bottom:1px_solid_var(--td-border-level-1-color)]"
      :class="bem('preview-dialog__toolbar')"
    >
      <div
        class="flex items-center gap-2"
        :class="bem('preview-dialog__controls')"
      >
        <button
          data-component="preview-dialog__icon-button"
          :data-active="navigationOpen"
          class="inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
          :class="[
            bem('preview-dialog__icon-button'),
            { [bem('preview-dialog__icon-button--active')]: navigationOpen },
          ]"
          :title="trans('designer.previewDialog.pagesLabel')"
          :aria-label="trans('designer.previewDialog.pagesLabel')"
          :aria-pressed="navigationOpen"
          @click="navigationOpen = !navigationOpen"
        >
          <icon name="layers" />
        </button>
        <span
          class="w-px h-4 [margin:0_6px] [background:var(--td-border-level-1-color)]"
          :class="bem('preview-dialog__divider')"
        ></span>
        <button
          data-component="preview-dialog__icon-button"
          data-part="preview-dialog__previous"
          class="inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
          :class="[
            bem('preview-dialog__icon-button'),
            bem('preview-dialog__previous'),
          ]"
          :disabled="!canNavigate || currentPage <= 1"
          :title="trans('designer.previewDialog.previousPage')"
          :aria-label="trans('designer.previewDialog.previousPage')"
          @click="selectPage(currentPage - 1)"
        >
          <icon name="chevron-right" />
        </button>
        <validated-number-field
          data-component="preview-dialog__page-input"
          class="w-16"
          compact
          integer
          theme="normal"
          :min="1"
          :max="pages.length || 1"
          :model-value="currentPage"
          :disabled="!canNavigate"
          :aria-label="trans('designer.previewDialog.goToPage')"
          @change="onPageChange"
        />
        <span
          class="text-compact [color:var(--td-text-color-secondary)] tabular-nums"
          :class="bem('preview-dialog__count')"
        >
          {{
            trans('designer.previewDialog.pageCountSuffix', {
              count: pages.length,
            })
          }}
        </span>
        <button
          data-component="preview-dialog__icon-button"
          class="inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
          :class="bem('preview-dialog__icon-button')"
          :disabled="!canNavigate || currentPage >= pages.length"
          :title="trans('designer.previewDialog.nextPage')"
          :aria-label="trans('designer.previewDialog.nextPage')"
          @click="selectPage(currentPage + 1)"
        >
          <icon name="chevron-right" />
        </button>
      </div>
      <div
        class="flex items-center gap-2"
        :class="bem('preview-dialog__controls')"
      >
        <button
          data-component="preview-dialog__icon-button"
          class="inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
          :class="bem('preview-dialog__icon-button')"
          :disabled="!canNavigate || zoom <= 0.1"
          :title="trans('designer.builtins.zoomOutTitle')"
          :aria-label="trans('designer.builtins.zoomOutTitle')"
          @click="setZoom(zoom / 1.25)"
        >
          <icon name="minus" />
        </button>
        <t-select
          v-control-attributes="{
            'aria-label': trans('designer.previewDialog.zoomLabel'),
          }"
          data-component="preview-dialog__zoom-select"
          class="!w-28"
          :class="bem('preview-dialog__zoom-select')"
          :value="fitMode === 'manual' ? String(zoom) : fitMode"
          :options="zoomOptions"
          :popup-props="popupProps"
          :disabled="!canNavigate"
          :aria-label="trans('designer.previewDialog.zoomLabel')"
          @change="onZoomChange"
          @popup-visible-change="onVisibleChange"
        />
        <button
          data-component="preview-dialog__icon-button"
          class="inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
          :class="bem('preview-dialog__icon-button')"
          :disabled="!canNavigate || zoom >= 3"
          :title="trans('designer.builtins.zoomInTitle')"
          :aria-label="trans('designer.builtins.zoomInTitle')"
          @click="setZoom(zoom * 1.25)"
        >
          <icon name="plus" />
        </button>
        <span
          class="w-px h-4 [margin:0_6px] [background:var(--td-border-level-1-color)]"
          :class="bem('preview-dialog__divider')"
        ></span>
        <div
          class="flex items-center gap-2"
          :class="bem('preview-dialog__modes')"
          :aria-label="trans('designer.previewDialog.layoutLabel')"
        >
          <button
            data-component="preview-dialog__icon-button"
            :data-active="layout === 'single'"
            class="inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
            :class="[
              bem('preview-dialog__icon-button'),
              {
                [bem('preview-dialog__icon-button--active')]:
                  layout === 'single',
              },
            ]"
            :disabled="!canNavigate"
            :aria-pressed="layout === 'single'"
            :title="trans('designer.previewDialog.singlePage')"
            :aria-label="trans('designer.previewDialog.singlePage')"
            @click="setLayout('single')"
          >
            <icon name="file" />
          </button>
          <button
            data-component="preview-dialog__icon-button"
            :data-active="layout === 'continuous'"
            class="inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
            :class="[
              bem('preview-dialog__icon-button'),
              {
                [bem('preview-dialog__icon-button--active')]:
                  layout === 'continuous',
              },
            ]"
            :disabled="!canNavigate"
            :aria-pressed="layout === 'continuous'"
            :title="trans('designer.previewDialog.continuousPages')"
            :aria-label="trans('designer.previewDialog.continuousPages')"
            @click="setLayout('continuous')"
          >
            <icon name="dist-v" />
          </button>
        </div>
        <span
          class="w-px h-4 [margin:0_6px] [background:var(--td-border-level-1-color)]"
          :class="bem('preview-dialog__divider')"
        ></span>
        <button
          data-component="preview-dialog__icon-button"
          class="inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
          :class="bem('preview-dialog__icon-button')"
          :disabled="busy"
          :title="trans('designer.previewDialog.refreshPreview')"
          :aria-label="trans('designer.previewDialog.refreshPreview')"
          @click="refreshPreview"
        >
          <icon name="loop" />
        </button>
      </div>
    </div>

    <div
      data-component="preview-dialog__workspace"
      class="flex flex-1 min-w-0 min-h-0"
      :class="bem('preview-dialog__workspace')"
    >
      <aside
        v-if="navigationOpen"
        data-component="preview-dialog__navigation"
        class="flex w-45 shrink-0 flex-col bg-(--td-bg-color-container) [border-right:1px_solid_var(--td-border-level-1-color)]"
        :class="bem('preview-dialog__navigation')"
        :aria-label="trans('designer.previewDialog.pagesLabel')"
      >
        <div
          data-component="preview-dialog__section-heading"
          class="flex shrink-0 items-center justify-between gap-2 text-xs font-semibold min-h-10.5 [padding:8px_14px] [border-bottom:1px_solid_var(--td-border-level-1-color)]"
          :class="bem('preview-dialog__section-heading')"
        >
          <span>{{ trans('designer.previewDialog.pagesLabel') }}</span>
          <span
            class="text-compact [color:var(--td-text-color-secondary)] tabular-nums"
            :class="bem('preview-dialog__count')"
          >
            {{ pages.length }}
          </span>
        </div>
        <div
          ref="pageListRef"
          data-component="preview-dialog__page-list"
          class="overflow-auto [padding:14px_10px]"
          :class="bem('preview-dialog__page-list')"
          :data-preview-page-count="pages.length"
          @scroll.passive="thumbnails.syncScroll"
        >
          <div
            class="flex shrink-0 flex-col gap-3"
            :style="[thumbnailBodyStyle, thumbnailPaperStyle]"
          >
            <button
              v-for="{ page, index } in visibleThumbnails"
              :key="index"
              :style="thumbnails.rowStyle(index)"
              :data-preview-page-index="index"
              data-component="preview-dialog__thumbnail"
              :data-active="currentPage === index + 1"
              class="flex box-border w-full min-w-0 shrink-0 flex-col items-center gap-2 cursor-pointer rounded border border-transparent bg-transparent px-2 py-2.5 text-compact text-ink hover:bg-surface-hover"
              :class="[
                bem('preview-dialog__thumbnail'),
                {
                  [bem('preview-dialog__thumbnail--active')]:
                    currentPage === index + 1,
                },
              ]"
              :aria-current="currentPage === index + 1 ? 'page' : undefined"
              :aria-label="
                trans('designer.previewDialog.pageLabel', { number: index + 1 })
              "
              :disabled="busy || !!renderError"
              @click="selectPage(index + 1)"
            >
              <span
                data-component="preview-dialog__thumbnail-paper"
                class="block box-border h-auto max-h-[var(--preview-thumbnail-height,22.5rem)] w-[min(var(--preview-thumbnail-width),100%)] max-w-full overflow-hidden border border-edge bg-paper shadow-[0_1px_4px_var(--color-shadow-soft)]"
                :class="bem('preview-dialog__thumbnail-paper')"
                :style="{ aspectRatio: `${page.width} / ${page.height}` }"
              >
                <iframe
                  v-if="thumbnails.src(index, page)"
                  :srcdoc="thumbnails.src(index, page)"
                  class="pointer-events-none block size-full border-0"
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
                <icon
                  name="file"
                  class="inline-block h-3.5 w-3.5 align-middle"
                />
                {{
                  trans('designer.previewDialog.pageLabel', {
                    number: index + 1,
                  })
                }}
              </span>
              <span
                data-component="preview-dialog__dimensions"
                class="text-caption text-ink-dim tabular-nums"
                :class="bem('preview-dialog__dimensions')"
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
        </div>
      </aside>

      <main
        class="relative flex-1 min-w-0 min-h-0 bg-preview-canvas"
        :class="bem('preview-dialog__stage')"
        :aria-busy="busy"
      >
        <iframe
          v-show="!loading && !renderError"
          ref="frameRef"
          data-test-part="preview-dialog__frame"
          data-designer-preview-frame
          :title="trans('designer.previewDialog.dialogTitle')"
          class="w-full h-full border-0"
          :class="bem('preview-dialog__frame')"
          :sandbox="
            props.source.print
              ? 'allow-same-origin allow-modals'
              : 'allow-same-origin'
          "
        ></iframe>
        <div
          v-if="loading"
          class="absolute flex flex-col items-center justify-center gap-2 text-xs text-center wrap-anywhere [inset:0] p-6 [color:var(--td-text-color-secondary)]"
          :class="bem('preview-dialog__message')"
          role="status"
        >
          <icon
            data-component="preview-dialog__spinner"
            name="loop"
            class="w-6 h-6"
            :class="bem('preview-dialog__spinner')"
          />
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
              data-component="preview-dialog__resource-progress"
              :class="bem('preview-dialog__resource-progress')"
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
          class="absolute flex flex-col items-center justify-center gap-2 text-xs text-center wrap-anywhere [color:var(--td-error-color)] [inset:0] p-6 [color:var(--td-text-color-secondary)]"
          :class="[
            bem('preview-dialog__message'),
            bem('preview-dialog__message--error'),
          ]"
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
        data-component="preview-dialog__data"
        class="flex shrink-0 flex-col bg-(--td-bg-color-container) w-80 [max-width:45%] [border-left:1px_solid_var(--td-border-level-1-color)]"
        :class="bem('preview-dialog__data')"
      >
        <div
          data-component="preview-dialog__section-heading"
          class="flex shrink-0 items-center justify-between gap-2 text-xs font-semibold min-h-10.5 [padding:8px_14px] [border-bottom:1px_solid_var(--td-border-level-1-color)]"
          :class="bem('preview-dialog__section-heading')"
        >
          <span>
            <icon name="database" />
            {{ trans('designer.previewDialog.printDataButton') }}
          </span>
          <button
            data-component="preview-dialog__icon-button"
            class="inline-flex shrink-0 items-center justify-center rounded bg-transparent cursor-pointer w-7 h-7 [border:1px_solid_transparent] [color:var(--td-text-color-secondary)]"
            :class="bem('preview-dialog__icon-button')"
            :title="trans('designer.previewDialog.closeData')"
            :aria-label="trans('designer.previewDialog.closeData')"
            @click="dataPanelOpen = false"
          >
            <icon name="close" />
          </button>
        </div>
        <div
          class="flex flex-1 min-h-0 flex-col p-3.5 overflow-hidden"
          :class="bem('preview-dialog__data-content')"
        >
          <designer-field
            data-part="preview-dialog__data-field"
            :class="bem('preview-dialog__data-field')"
            stacked
            :label="trans('designer.previewDialog.printDataLabel')"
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
              data-component="preview-dialog__json"
              :status="jsonErrorKey ? 'error' : undefined"
              :class="bem('preview-dialog__json')"
              :autosize="false"
              :spellcheck="false"
            />
          </designer-field>
          <div
            class="flex shrink-0 flex-wrap gap-2 mt-3"
            :class="bem('preview-dialog__data-actions')"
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
      data-component="preview-dialog__warnings"
      class="shrink-0 text-compact [border-top:1px_solid_var(--td-warning-color-3)] [background:var(--td-warning-color-1)] [color:var(--td-warning-color-7)]"
      :class="bem('preview-dialog__warnings')"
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
      class="flex min-h-8 shrink-0 flex-wrap items-center gap-4 text-compact bg-(--td-bg-color-container) [padding:6px_14px] [border-top:1px_solid_var(--td-border-level-1-color)] [color:var(--td-text-color-secondary)] tabular-nums"
      :class="bem('preview-dialog__statusbar')"
    >
      <span
        data-component="preview-dialog__status"
        :data-error="Boolean(jsonErrorKey || renderError)"
        class="inline-flex flex-1 items-center gap-2"
        :class="[
          bem('preview-dialog__status'),
          {
            [bem('preview-dialog__status--error')]: jsonErrorKey || renderError,
          },
        ]"
        role="status"
      >
        <span></span>
        {{ trans(statusKey) }}
      </span>
      <span
        v-if="activePage"
        data-component="preview-dialog__page-meta"
        :class="bem('preview-dialog__page-meta')"
      >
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
      <span class="min-w-8.5 text-right" :class="bem('preview-dialog__scale')">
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
[data-component='preview-dialog__icon-button'] :deep(svg) {
  width: 16px;
  height: 16px;
}
[data-component='preview-dialog__icon-button']:hover:not(:disabled) {
  background: var(--td-bg-color-container-hover);
  color: var(--td-text-color-primary);
}
[data-component='preview-dialog__icon-button'][data-active='true'] {
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}
[data-component='preview-dialog__icon-button']:disabled {
  cursor: not-allowed;
  color: var(--td-text-color-disabled);
}
[data-component='preview-dialog__icon-button']:focus-visible,
[data-component='preview-dialog__thumbnail']:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 2px;
}
[data-part='preview-dialog__previous'] :deep(svg) {
  transform: rotate(180deg);
}

[data-component='preview-dialog__section-heading'] > span {
  display: flex;
  align-items: center;
  gap: 6px;
}

[data-component='preview-dialog__thumbnail'][data-active='true'] {
  border-color: var(--td-brand-color);
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}
[data-component='preview-dialog__thumbnail']:disabled {
  cursor: default;
  opacity: 0.5;
}

[data-component='preview-dialog__resource-progress'] {
  width: 100%;
  margin-top: 8px;
}

[data-component='preview-dialog__spinner'] {
  animation: preview-spin 1s linear infinite;
}

[data-part='preview-dialog__data-field'],
[data-part='preview-dialog__data-field'] :deep(.t-form__controls),
[data-part='preview-dialog__data-field'] :deep(.t-form__controls-content),
[data-part='preview-dialog__data-field']
  :deep([data-component='designer-field__body']),
[data-part='preview-dialog__data-field']
  :deep([data-component='designer-field__control']) {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  align-items: stretch;
}
[data-part='preview-dialog__data-field'] {
  margin-bottom: 0;
}
[data-part='preview-dialog__data-field'] :deep(.t-form__label),
[data-part='preview-dialog__data-field'] :deep(.t-input__extra) {
  flex-shrink: 0;
}
[data-component='preview-dialog__json'] {
  flex: 1;
  min-height: 0;
}
[data-component='preview-dialog__json'] :deep(textarea) {
  height: 100%;
  min-height: 0;
  resize: none;
  overflow-y: auto;
  font-family: Consolas, monospace;
  font-size: 12px;
  line-height: 1.7;
}

[data-component='preview-dialog__warnings'] summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 14px;
  cursor: pointer;
}
[data-component='preview-dialog__warnings'] ol {
  max-height: 120px;
  margin: 0;
  padding: 0 24px 10px 32px;
  overflow: auto;
  list-style: decimal;
  overflow-wrap: anywhere;
}
[data-component='preview-dialog__warnings'] li + li {
  margin-top: 5px;
}

[data-component='preview-dialog__status'] > span {
  width: 6px;
  height: 6px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--td-success-color);
}
[data-component='preview-dialog__status'][data-error='true'] > span {
  background: var(--td-error-color);
}
@keyframes preview-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 900px) {
  [data-component='preview-dialog__navigation'] {
    width: 156px;
  }
  [data-component='preview-dialog__data'] {
    width: 280px;
  }
}
@media (max-width: 640px) {
  [data-component='preview-dialog__workspace'] {
    position: relative;
  }
  [data-component='preview-dialog__navigation'] {
    width: 104px;
  }
  [data-component='preview-dialog__page-list'] {
    padding: 8px 4px;
  }
  [data-component='preview-dialog__thumbnail'] {
    padding: 6px 2px;
  }
  [data-component='preview-dialog__thumbnail-paper'] {
    width: 80px;
  }
  [data-component='preview-dialog__thumbnail-paper'] iframe {
    transform: scale(0.625);
    transform-origin: top left;
    height: 160%;
  }
  [data-component='preview-dialog__dimensions'],
  [data-component='preview-dialog__document'],
  [data-component='preview-dialog__page-meta'] {
    display: none;
  }
  [data-component='preview-dialog__data'] {
    position: absolute;
    z-index: 1;
    inset: 0 0 0 auto;
    width: min(320px, 100%);
    max-width: 100%;
    box-shadow: -4px 0 16px var(--color-shadow-soft);
  }
  [data-component='preview-dialog__toolbar'] {
    padding: 6px 8px;
  }
}
@media (prefers-reduced-motion: reduce) {
  [data-component='preview-dialog__spinner'] {
    animation: none;
  }
}
</style>
