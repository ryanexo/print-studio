<script setup lang="ts">
import type {
  TemplateLibraryEntry,
  TemplateLibraryFailure,
  TemplateLibrarySection,
} from '../../../template-library/types'

import { useClassPrefix } from '../../../../composables/use-class-prefix'
import { trans } from '../../../../locales/runtime'
import Icon from '../../ui/icon.vue'

defineProps<{
  failures: TemplateLibraryFailure[]
  filtering: boolean
  loading: boolean
  query: string
  sections: TemplateLibrarySection[]
  selectedEntry?: TemplateLibraryEntry
  viewMode: 'grid' | 'list'
}>()

const emit = defineEmits<{
  clear: []
  refresh: []
  select: [entry: TemplateLibraryEntry]
}>()

const bem = useClassPrefix()
</script>

<template>
  <div
    data-component="template-library__items"
    class="flex-1 min-h-0 overflow-auto -mx-[4px] px-[4px]"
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
        v-if="sections.length === 0"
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
          @click="emit('clear')"
        >
          {{ trans('designer.templateLibrary.clearFilter') }}
        </t-button>
      </div>
      <div
        v-for="section in sections"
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
          data-component="template-library__cards"
          :data-view="viewMode"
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
            data-component="template-library__card"
            :data-active="selectedEntry === entry"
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
            @click="emit('select', entry)"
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
        v-for="failure in failures"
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
          @click="emit('refresh')"
        >
          {{ trans('designer.templateLibrary.retryLabel') }}
        </t-button>
      </div>
    </template>
  </div>
</template>

<style scoped>
[data-component='template-library__section-title'] span {
  color: var(--color-ink-dim);
  font-size: 11px;
  font-weight: 400;
}

[data-component='template-library__cards'][data-view='list'] {
  grid-template-columns: 1fr;
}
[data-component='template-library__card'] {
  transition:
    border-color 0.15s,
    box-shadow 0.15s,
    transform 0.15s;
}

[data-component='template-library__card'][data-active='true'] {
  border-color: var(--td-brand-color);
  box-shadow: 0 0 0 1px var(--td-brand-color);
}
[data-component='template-library__card']:focus-visible,
[data-component='template-library__empty'] button:focus-visible,
[data-component='template-library__failure'] button:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 2px;
}
[data-component='template-library__card-art'] {
  background: linear-gradient(
    135deg,
    var(--td-brand-color-light),
    var(--color-panel-2)
  );
}
[data-component='template-library__card-art'] svg {
  width: 32px;
  height: 32px;
  opacity: 0.7;
}

[data-component='template-library__card-description'] {
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

[data-component='template-library__card-meta'] span {
  padding: 3px 7px;
  border-radius: 4px;
  background: var(--color-panel-2);
}

[data-component='template-library__cards'][data-view='list']
  [data-component='template-library__card'] {
  flex-direction: row;
  align-items: stretch;
}
[data-component='template-library__cards'][data-view='list']
  [data-component='template-library__card-art'] {
  flex: 0 0 78px;
  width: 78px;
  height: auto;
  min-height: 78px;
}
[data-component='template-library__cards'][data-view='list']
  [data-component='template-library__card-body'] {
  padding-right: 60px;
}

[data-component='template-library__empty'],
[data-component='template-library__loading'] {
  padding: 24px;
  color: var(--color-ink-dim);
}
[data-component='template-library__empty'] p {
  margin: 0;
}
[data-component='template-library__spinner'] {
  animation: template-library-results-spin 1s linear infinite;
}
@keyframes template-library-results-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  [data-component='template-library__card'] {
    transition: none;
  }
  [data-component='template-library__card']:hover {
    transform: none;
  }
  [data-component='template-library__spinner'] {
    animation: none;
  }
}
</style>
