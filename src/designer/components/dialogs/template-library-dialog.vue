<script setup lang="ts">
import { SearchIcon } from 'tdesign-icons-vue-next'
import { computed, h, onScopeDispose, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'
import type { TemplateLibraryEntry } from '@/designer/template-library/types'

import { BaseDialog } from '@/components/base-dialog'
import { ButtonGroup } from '@/components/button-group'
import { useEditorContext } from '@/designer/context/editor-context'
import { i18n, trans } from '@/locales/runtime'

import Icon from '../ui/icon.vue'
import { useTemplateCatalog } from './use-template-catalog'
import { useTemplatePreview } from './use-template-preview'

const ctx = useEditorContext()
const store = ctx.store()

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
    width="94vw"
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
            name="loop"
            class="h-3.5 w-3.5"
            :class="{ 'template-library__spin': loading }"
          />
        </template>
      </t-button>
    </template>

    <div
      class="template-library flex flex-1 min-h-0 overflow-hidden"
      :class="{ 'template-library--mobile-preview': mobilePreview }"
    >
      <aside
        class="template-library__filters overflow-auto border-r border-edge bg-panel-2 [flex:0_0_190px] [padding:20px_12px]"
        :aria-label="trans('designer.templateLibrary.filtersTitle')"
      >
        <h3>{{ trans('designer.templateLibrary.filtersTitle') }}</h3>
        <div class="template-library__filter-group mb-6">
          <h4>{{ trans('designer.templateLibrary.sourcesTitle') }}</h4>
          <button
            v-for="option in providerOptions"
            :key="option.value"
            type="button"
            class="template-library__filter flex items-center justify-between gap-2 w-full border-0 rounded-md bg-transparent text-ink-dim text-left cursor-pointer p-2"
            :class="{
              'template-library__filter--active':
                providerFilter === option.value,
            }"
            :aria-pressed="providerFilter === option.value"
            @click="providerFilter = option.value"
          >
            <span>{{ option.label }}</span>
            <span>{{ option.count }}</span>
          </button>
        </div>
        <div
          v-if="categoryOptions.length"
          class="template-library__filter-group mb-6"
        >
          <h4>{{ trans('designer.templateLibrary.categoriesTitle') }}</h4>
          <button
            type="button"
            class="template-library__filter flex items-center justify-between gap-2 w-full border-0 rounded-md bg-transparent text-ink-dim text-left cursor-pointer p-2"
            :class="{
              'template-library__filter--active': categoryFilter === null,
            }"
            :aria-pressed="categoryFilter === null"
            @click="categoryFilter = null"
          >
            <span>{{ trans('designer.templateLibrary.filterAll') }}</span>
            <span>{{ totalCount }}</span>
          </button>
          <button
            v-for="option in categoryOptions"
            :key="option.label"
            type="button"
            class="template-library__filter flex items-center justify-between gap-2 w-full border-0 rounded-md bg-transparent text-ink-dim text-left cursor-pointer p-2"
            :class="{
              'template-library__filter--active':
                categoryFilter === option.label,
            }"
            :aria-pressed="categoryFilter === option.label"
            @click="categoryFilter = option.label"
          >
            <span>{{ option.label }}</span>
            <span>{{ option.count }}</span>
          </button>
        </div>
      </aside>

      <section
        class="template-library__browse flex flex-col min-w-0 min-h-0 p-5 [flex:1_1_480px]"
      >
        <div class="template-library__toolbar flex-none">
          <t-input
            v-model="query"
            clearable
            :placeholder="trans('designer.templateLibrary.searchPlaceholder')"
            :aria-label="trans('designer.templateLibrary.searchPlaceholder')"
          >
            <template #prefix-icon>
              <search-icon class="template-library__search-icon" />
            </template>
          </t-input>
          <div class="template-library__compact-filters hidden gap-2 mt-2.5">
            <select
              v-model="providerFilter"
              :aria-label="trans('designer.templateLibrary.sourcesTitle')"
            >
              <option
                v-for="option in providerOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }} ({{ option.count }})
              </option>
            </select>
            <select
              v-model="categoryFilter"
              :aria-label="trans('designer.templateLibrary.categoriesTitle')"
            >
              <option :value="null">
                {{ trans('designer.templateLibrary.allCategories') }}
              </option>
              <option
                v-for="option in categoryOptions"
                :key="option.label"
                :value="option.label"
              >
                {{ option.label }} ({{ option.count }})
              </option>
            </select>
          </div>
          <div
            class="template-library__result-bar flex items-center gap-3 min-h-12.5 text-ink-dim text-xs"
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
              class="template-library__text-button p-0 border-0 bg-transparent cursor-pointer [color:var(--td-brand-color)]"
              @click="clearFilters"
            >
              {{ trans('designer.templateLibrary.clearFilter') }}
            </button>
            <div
              class="template-library__view-switch flex border border-edge [margin-left:auto] p-0.75 [border-radius:7px]"
              :aria-label="trans('designer.templateLibrary.viewLabel')"
            >
              <button
                type="button"
                class="template-library__view"
                :aria-pressed="viewMode === 'grid'"
                :class="{
                  'template-library__view--active': viewMode === 'grid',
                }"
                @click="viewMode = 'grid'"
              >
                {{ trans('designer.templateLibrary.gridView') }}
              </button>
              <button
                type="button"
                class="template-library__view"
                :aria-pressed="viewMode === 'list'"
                :class="{
                  'template-library__view--active': viewMode === 'list',
                }"
                @click="viewMode = 'list'"
              >
                {{ trans('designer.templateLibrary.listView') }}
              </button>
            </div>
          </div>
        </div>
        <div class="template-library__items flex-1 min-h-0 overflow-auto">
          <div
            v-if="loading"
            class="template-library__loading flex flex-1 flex-col items-center justify-center gap-2 text-center"
            role="status"
          >
            <icon name="loop" class="template-library__spinner" />
            {{ trans('designer.templateLibrary.loading') }}
          </div>
          <template v-else>
            <div
              v-if="filteredSections.length === 0"
              class="template-library__empty flex flex-1 flex-col items-center justify-center gap-2 text-center"
            >
              <icon
                name="template"
                class="template-library__empty-icon w-9 h-9 opacity-50"
              />
              <p v-if="filtering && query.trim()">
                {{
                  trans('designer.templateLibrary.emptyFiltered', {
                    query: query.trim(),
                  })
                }}
              </p>
              <p v-else-if="filtering">
                {{ trans('designer.templateLibrary.emptyFilters') }}
              </p>
              <p v-else>{{ trans('designer.templateLibrary.empty') }}</p>
              <t-button
                v-if="filtering"
                variant="text"
                theme="primary"
                size="small"
                @click="clearFilters"
              >
                {{ trans('designer.templateLibrary.clearFilter') }}
              </t-button>
            </div>
            <div
              v-for="section in filteredSections"
              :key="section.providerId"
              class="template-library__section mb-6"
            >
              <h4
                class="template-library__section-title flex gap-2 items-center [margin:4px_0_10px] [font-size:13px]"
              >
                {{ section.title }}
                <span>{{ section.entries.length }}</span>
              </h4>
              <div
                class="template-library__cards grid gap-2 [grid-template-columns:repeat(auto-fill,_minmax(170px,_1fr))]"
                :class="{
                  'template-library__cards--list': viewMode === 'list',
                }"
              >
                <button
                  v-for="entry in section.entries"
                  :key="`${section.providerId}:${entry.id}`"
                  type="button"
                  class="template-library__card relative flex flex-col min-w-0 overflow-hidden border border-edge rounded-lg bg-panel text-ink text-left cursor-pointer p-0 hover:[border-color:var(--td-brand-color)] hover:[transform:translateY(-2px)] hover:[box-shadow:0_5px_16px_#00000012]"
                  :class="{
                    'template-library__card--active': selectedEntry === entry,
                  }"
                  :aria-pressed="selectedEntry === entry"
                  @click="selectEntry(entry)"
                >
                  <span
                    class="template-library__card-art grid w-full [place-items:center] h-26.5 [color:var(--td-brand-color)]"
                  >
                    <icon name="template" />
                  </span>
                  <span
                    class="template-library__card-body flex flex-1 flex-col min-w-0 gap-1.75 p-3"
                  >
                    <span
                      class="template-library__card-name font-semibold wrap-anywhere"
                    >
                      {{ entry.name }}
                    </span>
                    <span
                      v-if="entry.description"
                      class="template-library__card-description overflow-hidden text-ink-dim text-compact [display:-webkit-box]"
                    >
                      {{ entry.description }}
                    </span>
                    <span
                      class="template-library__card-meta flex flex-wrap gap-2 text-ink-dim text-caption [margin-top:auto]"
                    >
                      <span v-if="entry.category">{{ entry.category }}</span>
                      <span>{{ section.title }}</span>
                    </span>
                  </span>
                  <span
                    v-if="selectedEntry === entry"
                    class="template-library__selected absolute top-2 right-2 text-caption rounded text-white [padding:3px_6px] [background:var(--td-brand-color)]"
                  >
                    {{ trans('designer.templateLibrary.selected') }}
                  </span>
                </button>
              </div>
            </div>
            <div
              v-for="failure in catalog.failures"
              :key="failure.providerId"
              class="template-library__failure flex items-center justify-between gap-2 text-danger rounded-md [margin:8px_0] [padding:8px_12px] [border:1px_solid_var(--color-danger)]"
              role="alert"
            >
              <span>
                {{
                  trans('designer.templateLibrary.providerFailed', {
                    title: failure.title,
                  })
                }}
              </span>
              <t-button
                variant="text"
                theme="primary"
                size="small"
                @click="refreshCatalog"
              >
                {{ trans('designer.templateLibrary.retryLabel') }}
              </t-button>
            </div>
          </template>
        </div>
        <p v-if="!loading && totalCount > 0" class="template-library__summary">
          {{
            trans('designer.templateLibrary.summary', {
              count: totalCount,
              sources: catalog.sections.length,
            })
          }}
        </p>
      </section>

      <section
        class="template-library__preview flex flex-col gap-2 min-h-0 border-l border-edge bg-panel-2 [flex:0_1_42%] min-w-75 p-5"
        :aria-label="trans('designer.templateLibrary.previewTitle')"
      >
        <button
          type="button"
          class="template-library__back border-0 bg-transparent cursor-pointer hidden [align-self:flex-start] [padding:5px_0] [color:var(--td-brand-color)]"
          @click="mobilePreview = false"
        >
          {{ trans('designer.templateLibrary.backToResults') }}
        </button>
        <template v-if="selectedEntry">
          <header
            class="template-library__preview-header flex-none overflow-auto [max-height:35%]"
          >
            <span class="template-library__eyebrow text-ink-dim text-compact">
              {{ trans('designer.templateLibrary.previewTitle') }}
            </span>
            <h4
              class="template-library__preview-name wrap-anywhere [margin:6px_0] [font-size:17px]"
            >
              {{ selectedEntry.name }}
            </h4>
            <p
              v-if="selectedEntry.description"
              class="template-library__preview-description text-ink-dim text-xs [margin:0_0_10px]"
            >
              {{ selectedEntry.description }}
            </p>
            <div
              class="template-library__preview-meta flex flex-wrap gap-2 text-ink-dim text-compact"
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
            class="template-library__viewport relative flex flex-1 min-h-0 overflow-hidden border border-edge bg-panel rounded-lg"
          >
            <iframe
              v-show="!previewLoading && !previewError"
              ref="frameRef"
              :title="selectedEntry.name"
              class="template-library__frame w-full h-full border-0 [background:var(--color-canvas)]"
              tabindex="-1"
              sandbox="allow-same-origin allow-modals"
            ></iframe>
            <div
              v-if="previewLoading"
              class="template-library__state flex flex-1 flex-col items-center justify-center gap-2 text-center"
              role="status"
            >
              <icon name="loop" class="template-library__spinner" />
              <span>
                {{ trans('designer.templateLibrary.previewLoading') }}
              </span>
            </div>
            <div
              v-else-if="previewError"
              class="template-library__state template-library__state--error text-danger flex flex-1 flex-col items-center justify-center gap-2 text-center"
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
            class="template-library__preview-controls flex flex-wrap items-center gap-2 text-ink-dim text-compact"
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
            <span class="template-library__control-spacer flex-1"></span>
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
          class="template-library__state flex flex-1 flex-col items-center justify-center gap-2 text-center"
        >
          <icon
            name="template"
            class="template-library__empty-icon w-9 h-9 opacity-50"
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
.template-library__filters h3 {
  margin: 0 8px 20px;
  font-size: 14px;
}

.template-library__filter-group h4 {
  margin: 0 8px 8px;
  color: var(--color-ink-dim);
  font-size: 11px;
}

.template-library__filter span:first-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.template-library__filter + .template-library__filter {
  margin-top: 4px;
}
.template-library__filter:not(.template-library__filter--active):hover {
  background: var(--td-bg-color-container-hover);
  color: var(--color-ink);
}
.template-library__filter--active {
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}

.template-library__search-icon {
  width: 16px;
  height: 16px;
  color: var(--color-ink-dim);
}

.template-library__compact-filters select {
  min-width: 0;
  flex: 1;
  padding: 6px;
  border: 1px solid var(--color-edge);
  border-radius: 6px;
  background: var(--color-panel);
  color: var(--color-ink);
}

.template-library__view-switch button,
.template-library__preview-controls button {
  padding: 5px 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--color-ink-dim);
  cursor: pointer;
}
.template-library__view-switch .template-library__view--active {
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}

.template-library__section-title span {
  color: var(--color-ink-dim);
  font-size: 11px;
  font-weight: 400;
}

.template-library__cards--list {
  grid-template-columns: 1fr;
}
.template-library__card {
  transition:
    border-color 0.15s,
    box-shadow 0.15s,
    transform 0.15s;
}

.template-library__card--active {
  border-color: var(--td-brand-color);
  box-shadow: 0 0 0 1px var(--td-brand-color);
}
.template-library__card:focus-visible,
.template-library__filter:focus-visible,
.template-library button:focus-visible,
.template-library select:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 2px;
}
.template-library__card-art {
  background: linear-gradient(
    135deg,
    var(--td-brand-color-light),
    var(--color-panel-2)
  );
}
.template-library__card-art svg {
  width: 32px;
  height: 32px;
  opacity: 0.7;
}

.template-library__card-description {
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.template-library__card-meta span,
.template-library__preview-meta span {
  padding: 3px 7px;
  border-radius: 4px;
  background: var(--color-panel-2);
}

.template-library__cards--list .template-library__card {
  flex-direction: row;
  align-items: stretch;
}
.template-library__cards--list .template-library__card-art {
  flex: 0 0 78px;
  width: 78px;
  height: auto;
  min-height: 78px;
}
.template-library__cards--list .template-library__card-body {
  padding-right: 60px;
}

.template-library__empty,
.template-library__loading,
.template-library__state {
  padding: 24px;
  color: var(--color-ink-dim);
}
.template-library__empty p,
.template-library__state p {
  margin: 0;
}

.template-library__summary {
  flex: none;
  margin: 0;
  padding-top: 12px;
  color: var(--color-ink-dim);
  font-size: 11px;
}

.template-library__preview-meta span {
  background: var(--color-panel);
}

.template-library__preview-controls button:hover {
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}
.template-library__preview-controls button:disabled {
  opacity: 0.4;
  cursor: default;
}

.template-library__spinner,
.template-library__spin {
  animation: template-library-spin 1s linear infinite;
}
@keyframes template-library-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 1100px) {
  .template-library__filters {
    display: none;
  }
  .template-library__compact-filters {
    display: flex;
  }
}
@media (max-width: 700px) {
  .template-library__browse {
    padding: 14px;
  }
  .template-library__preview {
    display: none;
    flex: 1;
    min-width: 0;
    border-left: 0;
    padding: 14px;
  }
  .template-library--mobile-preview .template-library__browse {
    display: none;
  }
  .template-library--mobile-preview .template-library__preview {
    display: flex;
  }
  .template-library__back {
    display: block;
  }
}
@media (prefers-reduced-motion: reduce) {
  .template-library__card {
    transition: none;
  }
  .template-library__card:hover {
    transform: none;
  }
  .template-library__spinner,
  .template-library__spin {
    animation: none;
  }
}
</style>
