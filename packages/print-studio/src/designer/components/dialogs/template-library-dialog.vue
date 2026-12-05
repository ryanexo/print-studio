<script setup lang="ts">
import { SearchIcon } from 'tdesign-icons-vue-next'
import { computed, h, onScopeDispose, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '../../../components/button-group'
import type { TemplateLibraryEntry } from '../../template-library/types'

import { BaseDialog } from '../../../components/base-dialog'
import { ButtonGroup } from '../../../components/button-group'
import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { i18n, trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import { vControlAttributes } from '../forms/control-attributes'
import Icon from '../ui/icon.vue'
import TemplateLibraryFilters from './template-library/template-library-filters.vue'
import TemplateLibraryResults from './template-library/template-library-results.vue'
import { useTemplateCatalog } from './use-template-catalog'
import { useTemplatePreview } from './use-template-preview'

const bem = useClassPrefix()
const ctx = useEditorContext()
const store = ctx.store()
const providerPopup = usePopupLayer({}, 'popup')
const categoryPopup = usePopupLayer({}, 'popup')

const { catalog, invalidate, load, loading } = useTemplateCatalog(ctx)
const {
  currentPage,
  fitMode,
  frameRef,
  loadedDocument,
  loading: previewLoading,
  pageCount,
  renderError: previewError,
  reset: resetPreview,
  retry: retryPreview,
  select: selectPreview,
  selectedEntry,
  selectPage,
  setFitMode,
  setZoom,
  zoom,
} = useTemplatePreview(ctx)

const query = ref('')
const providerFilter = ref<string>('all')
const categoryFilter = ref<null | string>(null)
const viewMode = ref<'grid' | 'list'>('grid')
const mobilePreview = ref(false)
const confirmPending = ref(false)
const applying = ref(false)
let providers = ctx.templateLibrary.list()
const mutableProviderId = ref(providers.find((provider) => provider.create)?.id)
const offRegistered = ctx.events.on('plugin:registered', onPluginsChanged)
const offDisposed = ctx.events.on('plugin:disposed', onPluginsChanged)
const offStateChanged = ctx.events.on('plugin:state-changed', ({ status }) => {
  if (status === 'enabled' || status === 'disabled' || status === 'failed') {
    onPluginsChanged()
  }
})

const providerOptions = computed(() => {
  return [
    {
      count: totalCount.value,
      label: trans('designer.templateLibrary.filterAll'),
      value: 'all',
    },
    ...catalog.value.sections.map((section) => {
      return {
        count: section.entries.length,
        label: section.title,
        value: section.providerId,
      }
    }),
  ]
})

const providerSelectOptions = computed(() => {
  return providerOptions.value.map((option) => {
    return {
      label: `${option.label} (${option.count})`,
      value: option.value,
    }
  })
})

const filteredSections = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return catalog.value.sections
    .filter((section) => {
      return (
        providerFilter.value === 'all' ||
        section.providerId === providerFilter.value
      )
    })
    .map((section) => {
      return {
        entries: section.entries.filter((entry) => {
          return (
            (!keyword ||
              entry.name.toLowerCase().includes(keyword) ||
              (entry.description ?? '').toLowerCase().includes(keyword) ||
              (entry.category ?? '').toLowerCase().includes(keyword)) &&
            (categoryFilter.value === null ||
              entry.category === categoryFilter.value)
          )
        }),
        providerId: section.providerId,
        title: section.title,
      }
    })
    .filter((section) => section.entries.length > 0)
})

const totalCount = computed(() => {
  return catalog.value.sections.reduce(
    (sum, section) => sum + section.entries.length,
    0,
  )
})

const categoryOptions = computed(() => {
  const counts = new Map<string, number>()

  for (const section of catalog.value.sections) {
    for (const entry of section.entries) {
      if (entry.category) {
        counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1)
      }
    }
  }

  return [...counts]
    .sort(([firstCategory], [secondCategory]) => {
      return firstCategory.localeCompare(secondCategory)
    })
    .map(([label, count]) => {
      return { count, label }
    })
})

const categorySelectValue = computed({
  get: function () {
    return categoryFilter.value === null
      ? 'all'
      : `category:${categoryFilter.value}`
  },
  set: function (value: string) {
    categoryFilter.value =
      value === 'all' ? null : value.slice('category:'.length)
  },
})

const categorySelectOptions = computed(() => {
  return [
    {
      label: trans('designer.templateLibrary.allCategories'),
      value: 'all',
    },
    ...categoryOptions.value.map((option) => {
      return {
        label: `${option.label} (${option.count})`,
        value: `category:${option.label}`,
      }
    }),
  ]
})

const resultCount = computed(() => {
  return filteredSections.value.reduce(
    (sum, section) => sum + section.entries.length,
    0,
  )
})

const filtering = computed(() => {
  return (
    query.value.trim() !== '' ||
    providerFilter.value !== 'all' ||
    categoryFilter.value !== null
  )
})

const selectedSectionTitle = computed(() => {
  const entry = selectedEntry.value
  if (!entry || applying.value) {
    return undefined
  }
  return catalog.value.sections.find((section) => {
    return section.entries.includes(entry)
  })?.title
})

const documentMeta = computed(() => {
  const document = loadedDocument.value
  if (!document || document.pages.length === 0) {
    return undefined
  }
  const page = document.pages[0]
  return {
    pageCount: document.pages.length,
    pageSize: { height: page.height, width: page.width },
  }
})

const footerActions = computed<ActionProps[]>(() => {
  return [
    {
      id: 'cancel',
      slots: {
        icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'close' })],
      },
      text: trans('components.baseDialog.cancelButton'),
      theme: 'default',
      variant: 'outline',
    },
    {
      disabled: !selectedEntry.value,
      id: 'apply',
      loading: applying.value,
      slots: {
        icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'check' })],
      },
      text: trans('designer.templateLibrary.applyButton'),
      theme: 'primary',
      variant: 'base',
    },
  ]
})

function selectEntry(entry: TemplateLibraryEntry): void {
  confirmPending.value = false
  selectPreview(entry)
  mobilePreview.value = true
}

function requestApply(): void {
  if (!selectedEntry.value || applying.value) {
    return
  }
  confirmPending.value = true
}

async function applySelected(): Promise<void> {
  const entry = selectedEntry.value
  if (!entry || applying.value) {
    return
  }

  confirmPending.value = false
  applying.value = true

  try {
    await ctx.commands.dispatch('templateLibrary.apply', entry)
  } finally {
    applying.value = false
  }

  if (store.ui.activeDialog.name === 'template-library') {
    return
  }
  store.ui.toast(
    trans('designer.templateLibrary.appliedMessage', { name: entry.name }),
    'success',
  )
}

function onFooterClick(context: ButtonGroupClickContext): void {
  if (context.id === 'cancel') {
    store.ui.closeDialog()
  } else if (context.id === 'apply') {
    requestApply()
  }
}

function syncProviders(): boolean {
  const next = ctx.templateLibrary.list()
  if (
    next.length === providers.length &&
    next.every((provider, index) => provider === providers[index])
  ) {
    return false
  }
  providers = next
  mutableProviderId.value = next.find((provider) => provider.create)?.id
  return true
}

function refreshCatalog(): void {
  syncProviders()
  resetPreview()
  confirmPending.value = false
  void load()
}

function onPluginsChanged(): void {
  if (syncProviders() && store.ui.activeDialog.name === 'template-library') {
    refreshCatalog()
  }
}

async function manageTemplate(command: string): Promise<void> {
  if (
    command === 'templateLibrary.delete' &&
    !window.confirm(trans('designer.templateLibrary.confirmDelete'))
  ) {
    return
  }
  const argument =
    command === 'templateLibrary.create' || command === 'templateLibrary.upload'
      ? mutableProviderId.value
      : selectedEntry.value
  await ctx.commands.dispatch(command, argument)
  refreshCatalog()
}

function clearFilters(): void {
  query.value = ''
  providerFilter.value = 'all'
  categoryFilter.value = null
}

watch(filteredSections, (sections) => {
  const entry = selectedEntry.value
  if (entry && !sections.some((section) => section.entries.includes(entry))) {
    resetPreview()
    confirmPending.value = false
    mobilePreview.value = false
  }
})

watch(
  [() => store.ui.activeDialog.name, i18n.global.locale],
  ([name], _previous, onCleanup) => {
    onCleanup(invalidate)
    if (name === 'template-library') {
      syncProviders()
      confirmPending.value = false
      resetPreview()
      mobilePreview.value = false
      void load()
    }
  },
  { immediate: true },
)

watch(categoryOptions, (options) => {
  if (
    categoryFilter.value !== null &&
    !options.some((option) => option.label === categoryFilter.value)
  ) {
    categoryFilter.value = null
  }
})

// 来源刷新后消失时回落到「全部」，避免残留失效的筛选值
watch(providerOptions, (options) => {
  if (!options.some((option) => option.value === providerFilter.value)) {
    providerFilter.value = 'all'
  }
})

watch(
  () => store.ui.activeDialog.name,
  (name, previous) => {
    if (previous === 'template-library' && name !== 'template-library') {
      confirmPending.value = false
      resetPreview()
    }
  },
)

onScopeDispose(() => {
  offRegistered()
  offDisposed()
  offStateChanged()
})
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'template-library'"
    :title="trans('designer.templateLibrary.dialogTitle')"
    width="94%"
    height="92%"
    :body-padding="false"
    @close="store.ui.closeDialog()"
  >
    <template #header-actions>
      <t-button
        v-if="mutableProviderId"
        size="small"
        variant="outline"
        @click="manageTemplate('templateLibrary.create')"
      >
        {{ trans('designer.templateLibrary.createTemplate') }}
      </t-button>
      <t-button
        v-if="mutableProviderId"
        size="small"
        variant="outline"
        @click="manageTemplate('templateLibrary.upload')"
      >
        {{ trans('designer.templateLibrary.uploadTemplate') }}
      </t-button>
      <t-button
        v-if="selectedEntry?.update"
        size="small"
        variant="outline"
        @click="manageTemplate('templateLibrary.update')"
      >
        {{ trans('designer.templateLibrary.updateTemplate') }}
      </t-button>
      <t-button
        v-if="selectedEntry?.remove"
        size="small"
        variant="outline"
        theme="danger"
        @click="manageTemplate('templateLibrary.delete')"
      >
        {{ trans('designer.templateLibrary.deleteTemplate') }}
      </t-button>
      <t-button
        variant="outline"
        theme="default"
        shape="square"
        size="small"
        :title="trans('designer.templateLibrary.refreshTitle')"
        :aria-label="trans('designer.templateLibrary.refreshTitle')"
        :disabled="loading"
        @click="refreshCatalog"
      >
        <template #icon>
          <icon
            data-component="template-library__spin"
            :data-spinning="loading"
            name="loop"
            class="h-3.5 w-3.5"
            :class="{ [bem('template-library__spin')]: loading }"
          />
        </template>
      </t-button>
    </template>

    <div
      data-component="template-library"
      :data-mobile-preview="mobilePreview"
      class="flex flex-1 min-h-0 overflow-hidden"
      :class="[
        bem('template-library'),
        { [bem('template-library--mobile-preview')]: mobilePreview },
      ]"
    >
      <template-library-filters
        v-model:category-filter="categoryFilter"
        v-model:provider-filter="providerFilter"
        :category-options="categoryOptions"
        :provider-options="providerOptions"
        :total-count="totalCount"
      />

      <section
        data-component="template-library__browse"
        class="flex flex-col min-w-0 min-h-0 p-5 [flex:1_1_480px]"
        :class="bem('template-library__browse')"
      >
        <div class="flex-none" :class="bem('template-library__toolbar')">
          <t-input
            v-model="query"
            v-control-attributes="{
              'aria-label': trans('designer.templateLibrary.searchPlaceholder'),
            }"
            clearable
            :placeholder="trans('designer.templateLibrary.searchPlaceholder')"
            :aria-label="trans('designer.templateLibrary.searchPlaceholder')"
          >
            <template #prefix-icon>
              <search-icon
                data-component="template-library__search-icon"
                :class="bem('template-library__search-icon')"
              />
            </template>
          </t-input>
          <div
            data-component="template-library__compact-filters"
            class="hidden gap-2 mt-2.5"
            :class="bem('template-library__compact-filters')"
          >
            <t-select
              v-model="providerFilter"
              v-control-attributes="{
                'aria-label': trans('designer.templateLibrary.sourcesTitle'),
              }"
              :options="providerSelectOptions"
              :popup-props="providerPopup.popupProps.value"
              :aria-label="trans('designer.templateLibrary.sourcesTitle')"
              @popup-visible-change="providerPopup.onVisibleChange"
            />
            <t-select
              v-model="categorySelectValue"
              v-control-attributes="{
                'aria-label': trans('designer.templateLibrary.categoriesTitle'),
              }"
              :options="categorySelectOptions"
              :popup-props="categoryPopup.popupProps.value"
              :aria-label="trans('designer.templateLibrary.categoriesTitle')"
              @popup-visible-change="categoryPopup.onVisibleChange"
            />
          </div>
          <div
            class="flex items-center gap-3 min-h-12.5 text-ink-dim text-xs"
            :class="bem('template-library__result-bar')"
          >
            <span role="status">
              {{
                trans('designer.templateLibrary.resultsCount', {
                  count: resultCount,
                })
              }}
            </span>
            <button
              v-if="filtering"
              type="button"
              class="p-0 border-0 bg-transparent cursor-pointer [color:var(--td-brand-color)]"
              :class="bem('template-library__text-button')"
              @click="clearFilters"
            >
              {{ trans('designer.templateLibrary.clearFilter') }}
            </button>
            <div
              data-component="template-library__view-switch"
              class="flex border border-edge [margin-left:auto] p-0.75 [border-radius:7px]"
              :class="bem('template-library__view-switch')"
              :aria-label="trans('designer.templateLibrary.viewLabel')"
            >
              <button
                data-component="template-library__view"
                :data-active="viewMode === 'grid'"
                type="button"
                :aria-pressed="viewMode === 'grid'"
                :class="[
                  bem('template-library__view'),
                  {
                    [bem('template-library__view--active')]:
                      viewMode === 'grid',
                  },
                ]"
                @click="viewMode = 'grid'"
              >
                {{ trans('designer.templateLibrary.gridView') }}
              </button>
              <button
                data-component="template-library__view"
                :data-active="viewMode === 'list'"
                type="button"
                :aria-pressed="viewMode === 'list'"
                :class="[
                  bem('template-library__view'),
                  {
                    [bem('template-library__view--active')]:
                      viewMode === 'list',
                  },
                ]"
                @click="viewMode = 'list'"
              >
                {{ trans('designer.templateLibrary.listView') }}
              </button>
            </div>
          </div>
        </div>
        <template-library-results
          :failures="catalog.failures"
          :filtering="filtering"
          :loading="loading"
          :query="query"
          :sections="filteredSections"
          :selected-entry="selectedEntry"
          :view-mode="viewMode"
          @clear="clearFilters"
          @refresh="refreshCatalog"
          @select="selectEntry"
        />
        <p
          v-if="!loading && totalCount > 0"
          data-component="template-library__summary"
          :class="bem('template-library__summary')"
        >
          {{
            trans('designer.templateLibrary.summary', {
              count: totalCount,
              sources: catalog.sections.length,
            })
          }}
        </p>
      </section>

      <section
        data-component="template-library__preview"
        class="flex flex-col gap-2 min-h-0 border-l border-edge bg-panel-2 [flex:0_1_42%] min-w-75 p-5"
        :class="bem('template-library__preview')"
        :aria-label="trans('designer.templateLibrary.previewTitle')"
      >
        <button
          data-component="template-library__back"
          type="button"
          class="border-0 bg-transparent cursor-pointer hidden [align-self:flex-start] [padding:5px_0] [color:var(--td-brand-color)]"
          :class="bem('template-library__back')"
          @click="mobilePreview = false"
        >
          {{ trans('designer.templateLibrary.backToResults') }}
        </button>
        <template v-if="selectedEntry">
          <header
            class="flex-none overflow-auto [max-height:35%]"
            :class="bem('template-library__preview-header')"
          >
            <span
              class="text-ink-dim text-compact"
              :class="bem('template-library__eyebrow')"
            >
              {{ trans('designer.templateLibrary.previewTitle') }}
            </span>
            <h4
              class="wrap-anywhere [margin:6px_0] [font-size:17px]"
              :class="bem('template-library__preview-name')"
            >
              {{ selectedEntry.name }}
            </h4>
            <p
              v-if="selectedEntry.description"
              class="text-ink-dim text-xs [margin:0_0_10px]"
              :class="bem('template-library__preview-description')"
            >
              {{ selectedEntry.description }}
            </p>
            <div
              data-component="template-library__preview-meta"
              class="flex flex-wrap gap-2 text-ink-dim text-compact"
              :class="bem('template-library__preview-meta')"
            >
              <span v-if="selectedSectionTitle">
                {{ selectedSectionTitle }}
              </span>
              <span v-if="selectedEntry.category">
                {{ selectedEntry.category }}
              </span>
              <span v-if="documentMeta">
                {{
                  trans('designer.templateLibrary.pageCount', {
                    count: documentMeta.pageCount,
                  })
                }}
              </span>
              <span v-if="documentMeta">
                {{
                  trans('designer.templateLibrary.pageSize', {
                    height: documentMeta.pageSize.height,
                    width: documentMeta.pageSize.width,
                  })
                }}
              </span>
            </div>
          </header>
          <div
            class="relative flex flex-1 min-h-0 overflow-hidden border border-edge bg-panel rounded-lg"
            :class="bem('template-library__viewport')"
          >
            <iframe
              v-show="!previewLoading && !previewError"
              ref="frameRef"
              :title="selectedEntry.name"
              class="w-full h-full border-0 [background:var(--color-canvas)]"
              :class="bem('template-library__frame')"
              tabindex="-1"
              sandbox="allow-same-origin allow-modals"
            ></iframe>
            <div
              v-if="previewLoading"
              data-component="template-library__state"
              class="flex flex-1 flex-col items-center justify-center gap-2 text-center"
              :class="bem('template-library__state')"
              role="status"
            >
              <icon
                data-component="template-library__spinner"
                name="loop"
                :class="bem('template-library__spinner')"
              />
              <span>
                {{ trans('designer.templateLibrary.previewLoading') }}
              </span>
            </div>
            <div
              v-else-if="previewError"
              data-component="template-library__state"
              class="text-danger flex flex-1 flex-col items-center justify-center gap-2 text-center"
              :class="[
                bem('template-library__state'),
                bem('template-library__state--error'),
              ]"
              role="alert"
            >
              <span>{{ trans('designer.templateLibrary.previewFailed') }}</span>
              <t-button variant="outline" size="small" @click="retryPreview">
                {{ trans('designer.templateLibrary.previewRetry') }}
              </t-button>
            </div>
          </div>
          <div
            v-if="!previewLoading && !previewError && pageCount"
            data-component="template-library__preview-controls"
            class="flex flex-wrap items-center gap-2 text-ink-dim text-compact"
            :class="bem('template-library__preview-controls')"
          >
            <button
              type="button"
              :disabled="currentPage <= 1"
              @click="selectPage(currentPage - 1)"
            >
              {{ trans('designer.templateLibrary.previousPage') }}
            </button>
            <span>{{ currentPage }} / {{ pageCount }}</span>
            <button
              type="button"
              :disabled="currentPage >= pageCount"
              @click="selectPage(currentPage + 1)"
            >
              {{ trans('designer.templateLibrary.nextPage') }}
            </button>
            <span
              class="flex-1"
              :class="bem('template-library__control-spacer')"
            ></span>
            <button
              type="button"
              :aria-label="trans('designer.templateLibrary.zoomOut')"
              @click="setZoom(zoom / 1.2)"
            >
              −
            </button>
            <span>{{ Math.round(zoom * 100) }}%</span>
            <button
              type="button"
              :aria-label="trans('designer.templateLibrary.zoomIn')"
              @click="setZoom(zoom * 1.2)"
            >
              +
            </button>
            <button
              type="button"
              :aria-pressed="fitMode === 'page'"
              @click="setFitMode('page')"
            >
              {{ trans('designer.templateLibrary.fitPage') }}
            </button>
          </div>
        </template>
        <div
          v-else
          data-component="template-library__state"
          class="flex flex-1 flex-col items-center justify-center gap-2 text-center"
          :class="bem('template-library__state')"
        >
          <icon
            name="template"
            class="w-9 h-9 opacity-50"
            :class="bem('template-library__empty-icon')"
          />
          <p>{{ trans('designer.templateLibrary.previewEmptyHint') }}</p>
        </div>
      </section>
    </div>
    <template #footer>
      <button-group :actions="footerActions" @click="onFooterClick" />
    </template>
  </base-dialog>
  <base-dialog
    v-if="confirmPending"
    :visible="true"
    :title="trans('designer.templateLibrary.applyConfirmButton')"
    :width="400"
    :confirm-btn="{
      content: trans('designer.templateLibrary.applyConfirmButton'),
      theme: 'danger',
    }"
    @confirm="applySelected"
    @cancel="confirmPending = false"
    @close="confirmPending = false"
  >
    {{ trans('designer.templateLibrary.dirtyWarning') }}
  </base-dialog>
</template>

<style scoped>
[data-component='template-library'] button:focus-visible,
[data-component='template-library'] .t-select:focus-within {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 2px;
}

[data-component='template-library__search-icon'] {
  width: 16px;
  height: 16px;
  color: var(--color-ink-dim);
}

[data-component='template-library__compact-filters'] .t-select {
  min-width: 0;
  flex: 1;
}

[data-component='template-library__view-switch'] button,
[data-component='template-library__preview-controls'] button {
  padding: 5px 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--color-ink-dim);
  cursor: pointer;
}
[data-component='template-library__view-switch']
  [data-component='template-library__view'][data-active='true'] {
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}

[data-component='template-library__state'] {
  padding: 24px;
  color: var(--color-ink-dim);
}
[data-component='template-library__state'] p {
  margin: 0;
}

[data-component='template-library__preview-meta'] span {
  padding: 3px 7px;
  border-radius: 4px;
  background: var(--color-panel-2);
}

[data-component='template-library__summary'] {
  flex: none;
  margin: 0;
  padding-top: 12px;
  color: var(--color-ink-dim);
  font-size: 11px;
}

[data-component='template-library__preview-meta'] span {
  background: var(--color-panel);
}

[data-component='template-library__preview-controls'] button:hover {
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}
[data-component='template-library__preview-controls'] button:disabled {
  opacity: 0.4;
  cursor: default;
}

[data-component='template-library__spin'][data-spinning='true'] {
  animation: template-library-spin 1s linear infinite;
}
@keyframes template-library-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 1100px) {
  [data-component='template-library__filters'] {
    display: none;
  }
  [data-component='template-library__compact-filters'] {
    display: flex;
  }
}
@media (max-width: 700px) {
  [data-component='template-library__browse'] {
    padding: 14px;
  }
  [data-component='template-library__preview'] {
    display: none;
    flex: 1;
    min-width: 0;
    border-left: 0;
    padding: 14px;
  }
  [data-component='template-library'][data-mobile-preview='true']
    [data-component='template-library__browse'] {
    display: none;
  }
  [data-component='template-library'][data-mobile-preview='true']
    [data-component='template-library__preview'] {
    display: flex;
  }
  [data-component='template-library__back'] {
    display: block;
  }
}
@media (prefers-reduced-motion: reduce) {
  [data-component='template-library__spin'][data-spinning='true'] {
    animation: none;
  }
}
</style>
