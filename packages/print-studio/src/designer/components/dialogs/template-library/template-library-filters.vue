<script setup lang="ts">
import { useClassPrefix } from '../../../../composables/use-class-prefix'
import { trans } from '../../../../locales/runtime'

defineProps<{
  categoryFilter: null | string
  categoryOptions: { count: number; label: string }[]
  providerFilter: string
  providerOptions: { count: number; label: string; value: string }[]
  totalCount: number
}>()

const emit = defineEmits<{
  'update:categoryFilter': [value: null | string]
  'update:providerFilter': [value: string]
}>()

const bem = useClassPrefix()
</script>

<template>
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
        data-component="template-library__filter"
        :data-active="providerFilter === option.value"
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
        @click="emit('update:providerFilter', option.value)"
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
        data-component="template-library__filter"
        :data-active="categoryFilter === null"
        type="button"
        class="flex items-center justify-between gap-2 w-full border-0 rounded-md bg-transparent text-ink-dim text-left cursor-pointer p-2"
        :class="[
          bem('template-library__filter'),
          {
            [bem('template-library__filter--active')]: categoryFilter === null,
          },
        ]"
        :aria-pressed="categoryFilter === null"
        @click="emit('update:categoryFilter', null)"
      >
        <span>{{ trans('designer.templateLibrary.filterAll') }}</span>
        <span>{{ totalCount }}</span>
      </button>
      <button
        v-for="option in categoryOptions"
        :key="option.label"
        data-component="template-library__filter"
        :data-active="categoryFilter === option.label"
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
        @click="emit('update:categoryFilter', option.label)"
      >
        <span>{{ option.label }}</span>
        <span>{{ option.count }}</span>
      </button>
    </div>
  </aside>
</template>

<style scoped>
[data-component='template-library__filters'] h3 {
  margin: 0 8px 20px;
  font-size: 14px;
}

[data-component='template-library__filter-group'] h4 {
  margin: 0 8px 8px;
  color: var(--color-ink-dim);
  font-size: 11px;
}

[data-component='template-library__filter'] span:first-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
[data-component='template-library__filter']
  + [data-component='template-library__filter'] {
  margin-top: 4px;
}
[data-component='template-library__filter']:not(
    [data-component='template-library__filter'][data-active='true']
  ):hover {
  background: var(--td-bg-color-container-hover);
  color: var(--color-ink);
}
[data-component='template-library__filter'][data-active='true'] {
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
}

[data-component='template-library__filter']:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 2px;
}
</style>
