<script setup lang="ts">
import { SearchIcon } from 'tdesign-icons-vue-next'
import { computed, h, normalizeClass, onScopeDispose, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'
import type { TemplateLibraryEntry } from '@/designer/template-library/types'

import { BaseDialog } from '@/components/base-dialog'
import { ButtonGroup } from '@/components/button-group'
import { useClassPrefix } from '@/composables/use-class-prefix'
import { useEditorContext } from '@/designer/context/editor-context'
import { i18n, trans } from '@/locales/runtime'

import Icon from '../ui/icon.vue'
import { useTemplateCatalog } from './use-template-catalog'
import { useTemplatePreview } from './use-template-preview'

const bem = useClassPrefix()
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
            :data-component="
              normalizeClass([{ ['template-library__spin']: loading }])
            "
            name="loop"
            class="h-3.5 w-3.5"
            :class="{ [bem('template-library__spin')]: loading }"
          />
        </template>
      </t-button>
    </template>

    <div
      :data-component="
        normalizeClass([
          [
            'template-library',
            { ['template-library--mobile-preview']: mobilePreview },
          ],
        ])
      "
      class="flex flex-1 min-h-0 overflow-hidden"
      :class="[
        bem('template-library'),
        { [bem('template-library--mobile-preview')]: mobilePreview },
      ]"
    >
      <aside
        data-component="template-library__filters"
        class="overflow-auto border-r border-edge bg-panel-2 [flex:0_0_190px] [padding:20px_12px]"
        :class="bem('template-library__filters')"
        :aria-label="trans('designer.templateLibrary.filtersTitle')"
      >
        <h3>{{ trans('designer.templateLibrary.filtersTitle') }}</h3>
        <div
          data-component="template-library__filter-group"
          class="mb-6"
          :class="bem('template-library__filter-group')"
        >
          <h4>{{ trans('designer.templateLibrary.sourcesTitle') }}</h4>
          <button
            v-for="option in providerOptions"
            :key="option.value"
            :data-component="
              normalizeClass([
                [
                  'template-library__filter',
                  {
                    ['template-library__filter--active']:
                      providerFilter === option.value,
                  },
                ],
              ])
            "
            type="button"
            class="flex items-center justify-between gap-2 w-full border-0 rounded-md bg-transparent text-ink-dim text-left cursor-pointer p-2"
            :class="[
              bem('template-library__filter'),
              {
                [bem('template-library__filter--active')]:
                  providerFilter === option.value,
              },
            ]"
            :aria-pressed="providerFilter === option.value"
            @click="providerFilter = option.value"
          >
            <span>{{ option.label }}</span>
            <span>{{ option.count }}</span>
          </button>
        </div>
        <div
          v-if="categoryOptions.length"
          data-component="template-library__filter-group"
          class="mb-6"
          :class="bem('template-library__filter-group')"
        >
          <h4>{{ trans('designer.templateLibrary.categoriesTitle') }}</h4>
          <button
            :data-component="
              normalizeClass([
                [
                  'template-library__filter',
                  {
                    ['template-library__filter--active']:
                      categoryFilter === null,
                  },
                ],
              ])
            "
            type="button"
            class="flex items-center justify-between gap-2 w-full border-0 rounded-md bg-transparent text-ink-dim text-left cursor-pointer p-2"
            :class="[
              bem('template-library__filter'),
              {
                [bem('template-library__filter--active')]:
                  categoryFilter === null,
              },
            ]"
            :aria-pressed="categoryFilter === null"
            @click="categoryFilter = null"
          >
            <span>{{ trans('designer.templateLibrary.filterAll') }}</span>
            <span>{{ totalCount }}</span>
          </button>
          <button
            v-for="option in categoryOptions"
            :key="option.label"
            :data-component="
              normalizeClass([
                [
                  'template-library__filter',
                  {
                    ['template-library__filter--active']:
                      categoryFilter === option.label,
                  },
                ],
              ])
            "
            type="button"
            class="flex items-center justify-between gap-2 w-full border-0 rounded-md bg-transparent text-ink-dim text-left cursor-pointer p-2"
            :class="[
              bem('template-library__filter'),
              {
                [bem('template-library__filter--active')]:
                  categoryFilter === option.label,
              },
            ]"
            :aria-pressed="categoryFilter === option.label"
            @click="categoryFilter = option.label"
          >
            <span>{{ option.label }}</span>
            <span>{{ option.count }}</span>
          </button>
        </div>
      </aside>

      <section
        data-component="template-library__browse"
        class="flex flex-col min-w-0 min-h-0 p-5 [flex:1_1_480px]"
        :class="bem('template-library__browse')"
      >
        <div class="flex-none" :class="bem('template-library__toolbar')">
          <t-input
            v-model="query"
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
                :data-component="
                  normalizeClass([
                    [
                      {
                        ['template-library__view--active']: viewMode === 'grid',
                      },
                    ],
                  ])
                "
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
                :data-component="
                  normalizeClass([
                    [
                      {
                        ['template-library__view--active']: viewMode === 'list',
                      },
                    ],
                  ])
                "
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
        <div
          class="flex-1 min-h-0 overflow-auto"
          :class="bem('template-library__items')"
        >
          <div
            v-if="loading"
            data-component="template-library__loading"
            class="flex flex-1 flex-col items-center justify-center gap-2 text-center"
            :class="bem('template-library__loading')"
            role="status"
          >
            <icon
              data-component="template-library__spinner"
              name="loop"
              :class="bem('template-library__spinner')"
            />
            {{ trans('designer.templateLibrary.loading') }}
          </div>
          <template v-else>
            <div
              v-if="filteredSections.length === 0"
              data-component="template-library__empty"
              class="flex flex-1 flex-col items-center justify-center gap-2 text-center"
              :class="bem('template-library__empty')"
            >
              <icon
                name="template"
                class="w-9 h-9 opacity-50"
                :class="bem('template-library__empty-icon')"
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
              class="mb-6"
              :class="bem('template-library__section')"
            >
              <h4
                data-component="template-library__section-title"
                class="flex gap-2 items-center [margin:4px_0_10px] [font-size:13px]"
                :class="bem('template-library__section-title')"
              >
                {{ section.title }}
                <span>{{ section.entries.length }}</span>
              </h4>
              <div
                :data-component="
                  normalizeClass([
                    [
                      {
                        ['template-library__cards--list']: viewMode === 'list',
                      },
                    ],
                  ])
                "
                class="grid gap-2 [grid-template-columns:repeat(auto-fill,_minmax(170px,_1fr))]"
                :class="[
                  bem('template-library__cards'),
                  {
                    [bem('template-library__cards--list')]: viewMode === 'list',
                  },
                ]"
              >
                <button
                  v-for="entry in section.entries"
                  :key="`${section.providerId}:${entry.id}`"
                  :data-component="
                    normalizeClass([
                      [
                        'template-library__card',
                        {
                          ['template-library__card--active']:
                            selectedEntry === entry,
                        },
                      ],
                    ])
                  "
                  type="button"
                  class="relative flex flex-col min-w-0 overflow-hidden border border-edge rounded-lg bg-panel text-ink text-left cursor-pointer p-0 hover:[border-color:var(--td-brand-color)] hover:[transform:translateY(-2px)] hover:[box-shadow:0_5px_16px_var(--color-shadow-soft)]"
                  :class="[
                    bem('template-library__card'),
                    {
                      [bem('template-library__card--active')]:
                        selectedEntry === entry,
                    },
                  ]"
                  :aria-pressed="selectedEntry === entry"
                  @click="selectEntry(entry)"
                >
                  <span
                    data-component="template-library__card-art"
                    class="grid w-full [place-items:center] h-26.5 [color:var(--td-brand-color)]"
                    :class="bem('template-library__card-art')"
                  >
                    <icon name="template" />
                  </span>
                  <span
                    data-component="template-library__card-body"
                    class="flex flex-1 flex-col min-w-0 gap-1.75 p-3"
                    :class="bem('template-library__card-body')"
                  >
                    <span
                      class="font-semibold wrap-anywhere"
                      :class="bem('template-library__card-name')"
                    >
                      {{ entry.name }}
                    </span>
                    <span
                      v-if="entry.description"
                      data-component="template-library__card-description"
                      class="overflow-hidden text-ink-dim text-compact [display:-webkit-box]"
                      :class="bem('template-library__card-description')"
                    >
                      {{ entry.description }}
                    </span>
                    <span
                      data-component="template-library__card-meta"
                      class="flex flex-wrap gap-2 text-ink-dim text-caption [margin-top:auto]"
                      :class="bem('template-library__card-meta')"
                    >
                      <span v-if="entry.category">{{ entry.category }}</span>
                      <span>{{ section.title }}</span>
                    </span>
                  </span>
                  <span
                    v-if="selectedEntry === entry"
                    class="absolute top-2 right-2 text-caption rounded text-on-accent [padding:3px_6px] bg-accent-solid"
                    :class="bem('template-library__selected')"
                  >
                    {{ trans('designer.templateLibrary.selected') }}
                  </span>
                </button>
              </div>
            </div>
            <div
              v-for="failure in catalog.failures"
              :key="failure.providerId"
              class="flex items-center justify-between gap-2 text-danger rounded-md [margin:8px_0] [padding:8px_12px] [border:1px_solid_var(--color-danger)]"
              :class="bem('template-library__failure')"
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
[data-component~='template-library__filters'] h3 {
  margin: 0 8px 20px;
  font-size: 14px;
}

[data-component~='template-library__filter-group'] h4 {
  margin: 0 8px 8px;
  color: var(--color-ink-dim);
  font-size: 11px;
}

[data-component~='template-library__filter'] span:first-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
[data-component~='template-library__filter']
  + [data-component~='template-library__filter'] {
  margin-top: 4px;
}
[data-component~='template-library__filter']:not(
    [data-component~='template-library__filter--active']
  ):hover {
  background: var(--td-bg-color-container-hover);
  color: var(--color-ink);
}
[data-component~='template-library__filter--active'] {
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}

[data-component~='template-library__search-icon'] {
  width: 16px;
  height: 16px;
  color: var(--color-ink-dim);
}

[data-component~='template-library__compact-filters'] select {
  min-width: 0;
  flex: 1;
  padding: 6px;
  border: 1px solid var(--color-edge);
  border-radius: 6px;
  background: var(--color-panel);
  color: var(--color-ink);
}

[data-component~='template-library__view-switch'] button,
[data-component~='template-library__preview-controls'] button {
  padding: 5px 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--color-ink-dim);
  cursor: pointer;
}
[data-component~='template-library__view-switch']
  [data-component~='template-library__view--active'] {
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}

[data-component~='template-library__section-title'] span {
  color: var(--color-ink-dim);
  font-size: 11px;
  font-weight: 400;
}

[data-component~='template-library__cards--list'] {
  grid-template-columns: 1fr;
}
[data-component~='template-library__card'] {
  transition:
    border-color 0.15s,
    box-shadow 0.15s,
    transform 0.15s;
}

[data-component~='template-library__card--active'] {
  border-color: var(--td-brand-color);
  box-shadow: 0 0 0 1px var(--td-brand-color);
}
[data-component~='template-library__card']:focus-visible,
[data-component~='template-library__filter']:focus-visible,
[data-component~='template-library'] button:focus-visible,
[data-component~='template-library'] select:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 2px;
}
[data-component~='template-library__card-art'] {
  background: linear-gradient(
    135deg,
    var(--td-brand-color-light),
    var(--color-panel-2)
  );
}
[data-component~='template-library__card-art'] svg {
  width: 32px;
  height: 32px;
  opacity: 0.7;
}

[data-component~='template-library__card-description'] {
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

[data-component~='template-library__card-meta'] span,
[data-component~='template-library__preview-meta'] span {
  padding: 3px 7px;
  border-radius: 4px;
  background: var(--color-panel-2);
}

[data-component~='template-library__cards--list']
  [data-component~='template-library__card'] {
  flex-direction: row;
  align-items: stretch;
}
[data-component~='template-library__cards--list']
  [data-component~='template-library__card-art'] {
  flex: 0 0 78px;
  width: 78px;
  height: auto;
  min-height: 78px;
}
[data-component~='template-library__cards--list']
  [data-component~='template-library__card-body'] {
  padding-right: 60px;
}

[data-component~='template-library__empty'],
[data-component~='template-library__loading'],
[data-component~='template-library__state'] {
  padding: 24px;
  color: var(--color-ink-dim);
}
[data-component~='template-library__empty'] p,
[data-component~='template-library__state'] p {
  margin: 0;
}

[data-component~='template-library__summary'] {
  flex: none;
  margin: 0;
  padding-top: 12px;
  color: var(--color-ink-dim);
  font-size: 11px;
}

[data-component~='template-library__preview-meta'] span {
  background: var(--color-panel);
}

[data-component~='template-library__preview-controls'] button:hover {
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}
[data-component~='template-library__preview-controls'] button:disabled {
  opacity: 0.4;
  cursor: default;
}

[data-component~='template-library__spinner'],
[data-component~='template-library__spin'] {
  animation: template-library-spin 1s linear infinite;
}
@keyframes template-library-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 1100px) {
  [data-component~='template-library__filters'] {
    display: none;
  }
  [data-component~='template-library__compact-filters'] {
    display: flex;
  }
}
@media (max-width: 700px) {
  [data-component~='template-library__browse'] {
    padding: 14px;
  }
  [data-component~='template-library__preview'] {
    display: none;
    flex: 1;
    min-width: 0;
    border-left: 0;
    padding: 14px;
  }
  [data-component~='template-library--mobile-preview']
    [data-component~='template-library__browse'] {
    display: none;
  }
  [data-component~='template-library--mobile-preview']
    [data-component~='template-library__preview'] {
    display: flex;
  }
  [data-component~='template-library__back'] {
    display: block;
  }
}
@media (prefers-reduced-motion: reduce) {
  [data-component~='template-library__card'] {
    transition: none;
  }
  [data-component~='template-library__card']:hover {
    transform: none;
  }
  [data-component~='template-library__spinner'],
  [data-component~='template-library__spin'] {
    animation: none;
  }
}
</style>
