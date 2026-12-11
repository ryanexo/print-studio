import type { Ref } from 'vue'

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

import type { KeyboardShortcut } from '../../../composables/use-keyboard-shortcuts'
import type VariableTextField from '../variable-text/variable-text-field.vue'
import type { useTableGrid } from './use-table-grid'

import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { parseGridClipboard } from './table-clipboard'

/** 统一网格的键盘导航与静态数据单元格编辑。 */
export function useTableGridEditor(options: {
  appendBodyRow: (col: number) => void
  bodyEditable: Ref<boolean>
  grid: ReturnType<typeof useTableGrid>
  rejectPaste: () => void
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
  const shortcuts: KeyboardShortcut[] = [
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
    { preventDefault: false, run: advanceCell, shortcut: ['Tab', 'Shift+Tab'] },
  ]
  const editorShortcuts: KeyboardShortcut[] = [
    {
      preventDefault: false,
      run: advanceCell,
      shortcut: ['Enter', 'Tab', 'Shift+Tab'],
    },
    { run: finishEditing, shortcut: 'Escape' },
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

  /** 编辑状态下连续录入；Shift+Enter 仍交给变量编辑器换行，边界 Tab 保持原生焦点顺序。 */
  function advanceCell(event: KeyboardEvent): void {
    if (event.keyCode === 229 || !bodyEditable.value || !bodyCell.value) {
      return
    }
    const editing = inlineEditing.value && event.target !== table.value
    const { col, colspan, row, rowspan } = bodyCell.value
    let c = col,
      r = row
    if (event.key === 'Enter') {
      r += rowspan
    } else {
      const step = event.shiftKey ? -1 : 1
      let at =
        row * grid.columnCount.value + col + (event.shiftKey ? -1 : colspan)
      while (
        at >= 0 &&
        at < grid.bodyRows.value.length * grid.columnCount.value
      ) {
        r = Math.floor(at / grid.columnCount.value)
        c = at % grid.columnCount.value
        if (!grid.bodyMap.value.covered.has(`${r}:${c}`)) {
          break
        }
        at += step
      }
      if (at < 0 || at >= grid.bodyRows.value.length * grid.columnCount.value) {
        return
      }
    }
    event.preventDefault()
    event.stopPropagation()
    resetEditing()
    void nextTick(() => {
      if (r >= grid.bodyRows.value.length) {
        options.appendBodyRow(c)
        return
      }
      grid.select(grid.headerCount.value + r, c)
      focusGrid()
      scrollSelection()
      if (editing) {
        startEditing()
      }
    })
  }

  function pasteCells(event: ClipboardEvent): void {
    const cell = bodyCell.value
    if (!bodyEditable.value || !cell || !event.clipboardData) {
      return
    }
    const text = event.clipboardData.getData('text/plain')
    const inEditor =
      inlineEditing.value &&
      event.target instanceof HTMLElement &&
      event.target.isContentEditable
    if (event.target !== table.value && !inEditor) {
      return
    }
    if (!text || (inEditor && !text.includes('\t'))) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    const values = parseGridClipboard(text)
    if (!grid.pasteBodyBlock(cell.row, cell.col, values)) {
      options.rejectPaste()
      return
    }
    draftText.value = undefined
    inlineEditing.value = false
    void nextTick(() => {
      grid.select(grid.headerCount.value + cell.row, cell.col)
      focusGrid()
      scrollSelection()
    })
  }

  function finishEditing(event: KeyboardEvent): void {
    event.stopPropagation()
    resetEditing()
    void nextTick(focusGrid)
  }

  useKeyboardShortcuts(shortcuts, {
    filter: (event) => event.target === table.value,
    isolate: true,
    onTextInput: (event) => startEditing(event.key),
    target: table,
  })

  watch(
    bodyCell,
    (cell, previous) => {
      if (cell?.row !== previous?.row || cell?.col !== previous?.col) {
        draftText.value = undefined
        inlineEditing.value = false
      }
    },
    { flush: 'sync' },
  )
  onBeforeUnmount(commitText)

  return {
    activeText,
    beginSelection,
    bodyCell,
    commitText,
    editBodyCell,
    editorShortcuts,
    inlineEditing,
    pasteCells,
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
