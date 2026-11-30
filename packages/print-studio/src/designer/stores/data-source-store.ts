import { defineStore } from 'pinia'
import { computed, toRefs } from 'vue'

import type { DataSource } from '../../core/types'
import type { createDocumentStore } from './document-store'
import type { createHistoryStore } from './history-store'

import { DesignerException } from '../../core/errors'
import { trans } from '../../locales/runtime'

export function createDataSourceStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
}) {
  return defineStore('editor-dataSource', () => {
    const { data: document } = toRefs(deps.document)
    const pushHistory = deps.history.commit

    const list = computed(() => document.value.dataSources ?? [])

    function getDataSource(key: string): DataSource | undefined {
      return list.value.find((source) => source.key === key)
    }

    function upsertDataSource(
      source: DataSource,
      originalKey = source.key,
    ): void {
      const sources =
        document.value.dataSources ?? (document.value.dataSources = [])
      const index = sources.findIndex((item) => item.key === originalKey)
      if (originalKey !== source.key) {
        if (sources.some((item) => item.key === source.key)) {
          throw new DesignerException(
            trans('designer.dataSourceDialog.duplicateKeyError', {
              sourceKey: source.key,
            }),
          )
        }
        if (index < 0) {
          throw new Error(`Data source not found: ${originalKey}`)
        }
      }
      if (index >= 0) {
        sources.splice(index, 1, source)
      } else {
        sources.push(source)
      }
      pushHistory()
    }

    function removeDataSource(key: string): void {
      const sources = document.value.dataSources
      if (!sources) {
        return
      }
      document.value.dataSources = sources.filter((item) => item.key !== key)
      pushHistory()
    }
    return {
      get: computed(() => getDataSource),
      has: computed(() => {
        return function has(key: string): boolean {
          return getDataSource(key) !== undefined
        }
      }),
      list,
      remove: removeDataSource,
      upsert: upsertDataSource,
    }
  })()
}
