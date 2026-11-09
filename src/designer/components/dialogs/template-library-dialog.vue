<script setup lang="ts">
import { SearchIcon } from 'tdesign-icons-vue-next'
import { computed, h, ref, watch } from 'vue'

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
  frameRef,
  loadedDocument,
  loading: previewLoading,
  renderError: previewError,
  reset: resetPreview,
  retry: retryPreview,
  select: selectPreview,
  selectedEntry,
} = useTemplatePreview(ctx)

const query = ref('')
const providerFilter = ref<string>('all')
const confirmPending = ref(false)
const applying = ref(false)

const providerOptions = computed(() => {
  return [
    { label: trans('designer.templateLibrary.filterAll'), value: 'all' },
    ...catalog.value.sections.map((section) => {
      return { label: section.title, value: section.providerId }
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
            !keyword ||
            entry.name.toLowerCase().includes(keyword) ||
            (entry.description ?? '').toLowerCase().includes(keyword)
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

const filtering = computed(() => {
  return query.value.trim() !== '' || providerFilter.value !== 'all'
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

const footerHint = computed(() => {
  if (confirmPending.value) {
    return trans('designer.templateLibrary.applyArmedHint')
  }
  if (store.document.dirty) {
    return trans('designer.templateLibrary.dirtyWarning')
  }
  return undefined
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
      text: confirmPending.value
        ? trans('designer.templateLibrary.applyConfirmButton')
        : trans('designer.templateLibrary.applyButton'),
      theme: confirmPending.value ? 'danger' : 'primary',
      variant: 'base',
    },
  ]
})

function selectEntry(entry: TemplateLibraryEntry): void {
  confirmPending.value = false
  selectPreview(entry)
}

/** 应用选中模板；未保存的文档需两段式确认，成功反馈依赖命令关闭对话框 */
async function applySelected(): Promise<void> {
  const entry = selectedEntry.value
  if (!entry) {
    return
  }
  if (store.document.dirty && !confirmPending.value) {
    confirmPending.value = true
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
    void applySelected()
  }
}

function refreshCatalog(): void {
  resetPreview()
  confirmPending.value = false
  void load()
}

function clearFilters(): void {
  query.value = ''
  providerFilter.value = 'all'
}

watch(
  [() => store.ui.activeDialog.name, i18n.global.locale],
  ([name], _previous, onCleanup) => {
    onCleanup(invalidate)
    if (name === 'template-library') {
      confirmPending.value = false
      resetPreview()
      void load()
    }
  },
  { immediate: true },
)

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
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'template-library'"
    :title="trans('designer.templateLibrary.dialogTitle')"
    :width="720"
    :height="560"
    :body-padding="false"
    @close="store.ui.closeDialog()"
  >
    <template #header-actions>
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

    <div class="template-library">
      <aside class="template-library__list">
        <div class="template-library__toolbar">
          <t-input
            v-model="query"
            clearable
            :placeholder="trans('designer.templateLibrary.searchPlaceholder')"
          >
            <template #prefix-icon>
              <search-icon class="template-library__search-icon" />
            </template>
          </t-input>
          <div
            v-if="providerOptions.length > 1"
            class="template-library__filters"
          >
            <button
              v-for="option in providerOptions"
              :key="option.value"
              type="button"
              class="template-library__chip"
              :class="{
                'template-library__chip--active':
                  providerFilter === option.value,
              }"
              @click="providerFilter = option.value"
            >
              {{ option.label }}
            </button>
          </div>
        </div>

        <div class="template-library__items">
          <div
            v-if="loading"
            class="template-library__skeleton"
            aria-hidden="true"
          >
            <div
              v-for="key in 5"
              :key="key"
              class="template-library__card template-library__card--skeleton"
            >
              <span class="template-library__skeleton-icon"></span>
              <span class="template-library__skeleton-lines">
                <span
                  class="template-library__skeleton-line template-library__skeleton-line--short"
                ></span>
                <span class="template-library__skeleton-line"></span>
              </span>
            </div>
          </div>
          <template v-else>
            <div
              v-if="filteredSections.length === 0"
              class="template-library__empty"
            >
              <icon name="template" class="template-library__empty-icon" />
              <p v-if="filtering">
                {{
                  trans('designer.templateLibrary.emptyFiltered', {
                    query: query.trim(),
                  })
                }}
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
            <template v-else>
              <div
                v-for="section in filteredSections"
                :key="section.providerId"
                class="template-library__section"
              >
                <h4 class="template-library__section-title">
                  {{ section.title }}
                </h4>
                <button
                  v-for="entry in section.entries"
                  :key="`${section.providerId}:${entry.id}`"
                  type="button"
                  class="template-library__card"
                  :class="{
                    'template-library__card--active': selectedEntry === entry,
                  }"
                  @click="selectEntry(entry)"
                >
                  <icon name="template" class="template-library__card-icon" />
                  <span class="template-library__card-body">
                    <span class="template-library__card-name">
                      {{ entry.name }}
                    </span>
                    <span
                      v-if="entry.description"
                      class="template-library__card-description"
                    >
                      {{ entry.description }}
                    </span>
                  </span>
                  <span
                    v-if="entry.category"
                    class="template-library__card-tag"
                  >
                    {{ entry.category }}
                  </span>
                </button>
              </div>
            </template>
            <div
              v-if="catalog.failures.length > 0"
              class="template-library__failures"
            >
              <div
                v-for="failure in catalog.failures"
                :key="failure.providerId"
                class="template-library__failure"
                role="alert"
              >
                <span class="template-library__failure-text">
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
      </aside>

      <section class="template-library__preview">
        <template v-if="selectedEntry">
          <header class="template-library__preview-header">
            <h4 class="template-library__preview-name">
              {{ selectedEntry.name }}
            </h4>
            <p
              v-if="selectedEntry.description"
              class="template-library__preview-description"
            >
              {{ selectedEntry.description }}
            </p>
            <div class="template-library__preview-meta">
              <span
                v-if="selectedSectionTitle"
                class="template-library__meta-chip"
              >
                {{ selectedSectionTitle }}
              </span>
              <span
                v-if="selectedEntry.category"
                class="template-library__meta-chip"
              >
                {{ selectedEntry.category }}
              </span>
              <span v-if="documentMeta" class="template-library__meta-chip">
                {{
                  trans('designer.templateLibrary.pageCount', {
                    count: documentMeta.pageCount,
                  })
                }}
              </span>
              <span v-if="documentMeta" class="template-library__meta-chip">
                {{
                  trans('designer.templateLibrary.pageSize', {
                    height: documentMeta.pageSize.height,
                    width: documentMeta.pageSize.width,
                  })
                }}
              </span>
            </div>
          </header>
          <div class="template-library__viewport">
            <iframe
              v-show="!previewLoading && !previewError"
              ref="frameRef"
              :title="selectedEntry.name"
              class="template-library__frame"
              tabindex="-1"
              sandbox="allow-same-origin allow-modals"
            ></iframe>
            <div
              v-if="previewLoading"
              class="template-library__state"
              role="status"
            >
              <icon name="loop" class="template-library__spinner" />
            </div>
            <div
              v-else-if="previewError"
              class="template-library__state template-library__state--error"
              role="alert"
            >
              <span>{{ trans('designer.templateLibrary.previewFailed') }}</span>
              <t-button variant="outline" size="small" @click="retryPreview">
                {{ trans('designer.templateLibrary.previewRetry') }}
              </t-button>
            </div>
          </div>
        </template>
        <div v-else class="template-library__state">
          <icon name="template" class="template-library__empty-icon" />
          <p>{{ trans('designer.templateLibrary.previewEmptyHint') }}</p>
        </div>
      </section>
    </div>

    <template #footer>
      <div class="template-library__footer">
        <p
          v-if="footerHint"
          class="template-library__footer-hint"
          :class="{ 'template-library__footer-hint--armed': confirmPending }"
        >
          {{ footerHint }}
        </p>
        <button-group :actions="footerActions" @click="onFooterClick" />
      </div>
    </template>
  </base-dialog>
</template>

<style scoped>
.template-library {
  display: flex;
  flex: 1;
  gap: 12px;
  min-height: 0;
  padding: 12px;
}

.template-library__list {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 296px;
  min-height: 0;
}

.template-library__toolbar {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 8px;
}

.template-library__search-icon {
  width: 14px;
  height: 14px;
  color: var(--color-ink-dim);
}

.template-library__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.template-library__chip {
  padding: 2px 10px;
  border: 1px solid var(--color-edge);
  border-radius: 999px;
  background: transparent;
  color: var(--color-ink-dim);
  font-size: 11px;
  line-height: 1.6;
  cursor: pointer;
}

.template-library__chip:hover {
  border-color: var(--color-edge-2);
  color: var(--color-ink);
}

.template-library__chip--active {
  border-color: var(--td-brand-color);
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}

.template-library__items {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  padding-right: 2px;
}

.template-library__section {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-bottom: 8px;
}

.template-library__section-title {
  margin: 0;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-ink-dim);
}

.template-library__card {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  width: 100%;
  padding: 8px;
  border: 1px solid transparent;
  border-radius: var(--td-radius-default);
  background: transparent;
  color: var(--color-ink);
  text-align: left;
  cursor: pointer;
}

.template-library__card:hover {
  background: var(--td-bg-color-container-hover);
}

.template-library__card--active {
  border-color: var(--td-brand-color);
  background: var(--td-brand-color-light);
}

.template-library__card-icon {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  margin-top: 2px;
  color: var(--color-ink-dim);
}

.template-library__card--active .template-library__card-icon {
  color: var(--td-brand-color);
}

.template-library__card-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.template-library__card-name {
  font-weight: 500;
}

.template-library__card-description {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: var(--color-ink-dim);
  font-size: 11px;
}

.template-library__card-tag {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 3px;
  background: var(--color-panel-3);
  color: var(--color-ink-dim);
  font-size: 10px;
}

.template-library__card--skeleton {
  pointer-events: none;
}

.template-library__skeleton {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.template-library__skeleton-icon,
.template-library__skeleton-line {
  display: block;
  border-radius: 3px;
  background: var(--color-panel-3);
  animation: template-library-pulse 1.2s ease-in-out infinite;
}

.template-library__skeleton-icon {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
}

.template-library__skeleton-lines {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
}

.template-library__skeleton-line {
  width: 100%;
  height: 10px;
}

.template-library__skeleton-line--short {
  width: 55%;
}

@keyframes template-library-pulse {
  0%,
  100% {
    opacity: 0.5;
  }

  50% {
    opacity: 1;
  }
}

.template-library__failures {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 4px;
}

.template-library__failure {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px;
  border: 1px solid color-mix(in oklab, var(--color-danger) 40%, transparent);
  border-radius: var(--td-radius-default);
  color: var(--color-danger);
  font-size: 11px;
}

.template-library__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 32px 12px;
  color: var(--color-ink-dim);
  text-align: center;
}

.template-library__empty p {
  margin: 0;
}

.template-library__summary {
  flex-shrink: 0;
  margin: 0;
  padding-top: 8px;
  border-top: 1px solid var(--td-border-level-1-color);
  color: var(--color-ink-dim);
  font-size: 11px;
}

.template-library__preview {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
}

.template-library__preview-header {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: 4px;
}

.template-library__preview-name {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.template-library__preview-description {
  margin: 0;
  color: var(--color-ink-dim);
  font-size: 11px;
}

.template-library__preview-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.template-library__meta-chip {
  padding: 1px 8px;
  border-radius: 3px;
  background: var(--color-panel-2);
  color: var(--color-ink-dim);
  font-size: 11px;
}

.template-library__viewport {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
  background: var(--color-panel);
}

.template-library__frame {
  width: 100%;
  height: 100%;
  border: 0;
  background: var(--color-canvas);
}

.template-library__state {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 16px;
  color: var(--color-ink-dim);
}

.template-library__state p {
  margin: 0;
}

.template-library__state--error {
  color: var(--color-danger);
}

.template-library__empty-icon {
  width: 28px;
  height: 28px;
  opacity: 0.5;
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

.template-library__footer {
  display: flex;
  flex: 1;
  gap: 12px;
  align-items: center;
  min-width: 0;
}

.template-library__footer-hint {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
  color: color-mix(in oklab, var(--color-danger) 85%, transparent);
  font-size: 11px;
}

.template-library__footer-hint--armed {
  color: var(--color-danger);
  font-weight: 600;
}
</style>
