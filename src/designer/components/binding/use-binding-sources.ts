import { computed, ref, watch } from 'vue'

import type { DataSource, DataSourceField } from '@/core/types'

import {
  containsCollection,
  findSourceCollection,
  transparentSourceRoot,
} from '@/core/data-source-path'

export function useBindingSources(options: {
  mode?: 'collection' | 'field'
  relativeTo?: string
  sources: DataSource[]
}) {
  const activeSource = ref<DataSource | null>(null)
  const search = ref('')
  const availableSources = computed(() => {
    const path = options.relativeTo
    return path
      ? options.sources.filter((source) =>
          Boolean(findSourceCollection(source, path)),
        )
      : options.sources
  })
  const relativeFields = computed<DataSourceField[] | null>(() => {
    if (!options.relativeTo) {
      return null
    }
    const source = availableSources.value[0]
    return source
      ? (findSourceCollection(source, options.relativeTo)?.children ?? [])
      : []
  })
  const treeFields = computed(
    () => relativeFields.value ?? activeSource.value?.schema ?? [],
  )
  const treePrefix = computed(() =>
    relativeFields.value ? '' : (activeSource.value?.key ?? ''),
  )
  const isTransparentRoot = computed(() => {
    return (
      !relativeFields.value &&
      Boolean(activeSource.value && transparentSourceRoot(activeSource.value))
    )
  })

  function setActiveSource(source: DataSource | null): void {
    activeSource.value = source
    search.value = ''
  }

  watch(
    availableSources,
    (sources) => {
      if (!sources.length) {
        setActiveSource(null)
        return
      }
      if (!activeSource.value || !sources.includes(activeSource.value)) {
        const preferred =
          options.mode === 'collection'
            ? sources.find((source) => containsCollection(source.schema))
            : undefined
        setActiveSource(preferred ?? sources[0])
      }
    },
    { immediate: true },
  )

  return {
    activeSource,
    availableSources,
    isTransparentRoot,
    relativeFields,
    search,
    setActiveSource,
    treeFields,
    treePrefix,
  }
}
