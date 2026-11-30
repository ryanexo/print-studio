import { cloneDeep } from 'es-toolkit'
import { computed, ref, watch } from 'vue'

import type { TableProps } from '../../../elements/table/table-style'

import { normalizeTableProps } from '../../../elements/table/table-style'

export function useTableDraft(
  getProps: () => Record<string, unknown>,
  onSubmit: (value: Record<string, unknown>) => void,
) {
  const draft = ref<TableProps>(createDraft())
  const columns = field('columns')
  const rows = field('rows')
  const merges = computed({
    get: () => draft.value.merges ?? [],
    set: (value) => {
      draft.value.merges = value
    },
  })
  const summary = field('summary')
  const columnCount = computed(() => columns.value.length)

  function createDraft(): TableProps {
    const source = normalizeTableProps(cloneDeep(getProps()))
    const table = source as unknown as TableProps
    table.rows = (table.rows ?? []).map((row) => {
      return Array.from({ length: table.columns.length }, (_, index) => {
        return typeof row[index] === 'string' ? row[index] : ''
      })
    })
    return table
  }

  function field<Key extends keyof TableProps>(key: Key) {
    return computed({
      get: () => draft.value[key],
      set: (value: TableProps[Key]) => {
        draft.value[key] = value
      },
    })
  }

  function replace(value: TableProps): void {
    draft.value = cloneDeep(value)
  }

  function commit(): void {
    onSubmit({
      ...getProps(),
      ...cloneDeep(draft.value),
    })
  }

  watch(getProps, () => {
    draft.value = createDraft()
  })

  return { columnCount, columns, commit, draft, merges, replace, rows, summary }
}
