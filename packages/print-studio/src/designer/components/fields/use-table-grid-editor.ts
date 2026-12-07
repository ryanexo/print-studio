import type { Ref } from 'vue'

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

import type VariableTextField from '../variable-text/variable-text-field.vue'
import type { useTableGrid } from './use-table-grid'

import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'

/** 统一网格的键盘导航与静态数据单元格编辑。 */
export function useTableGridEditor(options: {
  bodyEditable: Ref<boolean>
  grid: ReturnType<typeof useTableGrid>
  table: Ref<HTMLTableElement | undefined>
}) {
  const { bodyEditable, grid, table } = options
  const editor = ref<InstanceType<typeof VariableTextField>>()
  const inlineEditing = ref(false)
  const draftText = ref<string>()
  const bodyCell = computed(() => {
    return grid.region.value === 'body' ? grid.localRange.value : null
  })
  const activeText = computed({
    get() {
      const cell = bodyCell.value
      if (!cell) {
        return ''
      }
      return draftText.value ?? grid.bodyRows.value[cell.row]?.[cell.col] ?? ''
    },
    set(value: string) {
      draftText.value = value
    },
  })
  const address = computed(() => {
    const cell = bodyCell.value
    return cell ? dataCellAddress(cell.row, cell.col) : '—'
  })
  const shortcuts = [
    ...[
      { col: -1, key: 'ArrowLeft', row: 0 },
      { col: 1, key: 'ArrowRight', row: 0 },
      { col: 0, key: 'ArrowUp', row: -1 },
      { col: 0, key: 'ArrowDown', row: 1 },
    ].flatMap((direction) => {
      return [false, true].map((extend) => {
        return {
          run: () => move(direction.row, direction.col, extend),
          shortcut: `${extend ? 'Shift+' : ''}${direction.key}`,
        }
      })
    }),
    { run: () => startEditing(), shortcut: ['Enter', 'F2'] },
  ]

  function commitText(): boolean {
    const cell = bodyCell.value
    const text = draftText.value
    draftText.value = undefined
    if (cell && text !== undefined) {
      grid.setBodyText(cell.row, cell.col, text)
      return true
    }
    return false
  }

  function resetEditing(): boolean {
    const committed = commitText()
    inlineEditing.value = false
    return committed
  }

  function focusGrid(): void {
    table.value?.focus({ preventScroll: true })
  }

  function setInlineEditor(instance: unknown): void {
    editor.value = instance as
      InstanceType<typeof VariableTextField> | undefined
  }

  function beginSelection(event: PointerEvent, row: number, col: number): void {
    if (event.button === 0) {
      resetEditing()
      focusGrid()
      grid.begin(event, row, col)
    }
  }

  function selectBodyCell(event: MouseEvent, row: number, col: number): void {
    if (event.detail === 0) {
      resetEditing()
      grid.select(row, col, event.shiftKey)
      focusGrid()
    }
  }

  function scrollSelection(): void {
    const end = grid.end.value
    if (end) {
      const target = table.value?.querySelector(
        `[data-grid-row="${end.row}"][data-grid-col="${end.col}"]`,
      )
      const selected =
        target ?? table.value?.querySelector('[aria-selected="true"]')
      selected?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }
  }

  function move(rowDelta: number, colDelta: number, extend: boolean): void {
    if (!grid.rowCount.value || !grid.columnCount.value) {
      return
    }
    resetEditing()
    const range = grid.selection.value
    const end = grid.end.value
    let row = range?.row ?? 0
    let col = range?.col ?? 0
    if (extend && end) {
      row = end.row + rowDelta
      col = end.col + colDelta
    } else if (range) {
      row += rowDelta > 0 ? range.rowspan : rowDelta
      col += colDelta > 0 ? range.colspan : colDelta
    }
    grid.select(
      Math.max(0, Math.min(grid.rowCount.value - 1, row)),
      Math.max(0, Math.min(grid.columnCount.value - 1, col)),
      extend,
    )
    void nextTick(scrollSelection)
  }

  function editBodyCell(row: number, col: number): void {
    resetEditing()
    grid.select(row, col)
    startEditing()
  }

  function startEditing(text?: string): void {
    if (
      !grid.selection.value &&
      grid.rowCount.value &&
      grid.columnCount.value
    ) {
      grid.select(
        bodyEditable.value && grid.bodyRows.value.length
          ? grid.headerCount.value
          : 0,
        0,
      )
    }
    const cell = grid.selection.value
    if (!cell) {
      return
    }
    if (grid.region.value === 'header') {
      table.value
        ?.querySelector<HTMLElement>(
          `[data-grid-row="${cell.row}"][data-grid-col="${cell.col}"] [contenteditable="true"]`,
        )
        ?.focus()
      return
    }
    if (!bodyCell.value || !bodyEditable.value) {
      return
    }
    inlineEditing.value = true
    if (text !== undefined) {
      activeText.value = text
    }
    void nextTick(() => {
      if (text === undefined) {
        editor.value?.select()
      } else {
        editor.value?.focus()
      }
    })
  }

  function finishEditing(): void {
    resetEditing()
    void nextTick(focusGrid)
  }

  useKeyboardShortcuts(shortcuts, {
    filter: (event) => event.target === table.value,
    isolate: true,
    onTextInput: (event) => startEditing(event.key),
    target: table,
  })
  useKeyboardShortcuts([{ run: finishEditing, shortcut: 'Escape' }], {
    enabled: inlineEditing,
    isolate: true,
    target: () => editor.value?.$el,
  })

  watch(bodyCell, (cell, previous) => {
    if (cell?.row !== previous?.row || cell?.col !== previous?.col) {
      draftText.value = undefined
      inlineEditing.value = false
    }
  })
  onBeforeUnmount(commitText)

  return {
    activeText,
    address,
    beginSelection,
    bodyCell,
    commitText,
    editBodyCell,
    inlineEditing,
    resetEditing,
    scrollSelection,
    selectBodyCell,
    setInlineEditor,
  }
}

/** 数据行地址单独编号，表头行数不影响地址。 */
export function dataCellAddress(row: number, col: number): string {
  let label = ''
  let index = col + 1
  while (index > 0) {
    index -= 1
    label = String.fromCharCode(65 + (index % 26)) + label
    index = Math.floor(index / 26)
  }
  return `${label}${row + 1}`
}
