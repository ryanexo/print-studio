<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'

import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { trans } from '@/locales/runtime'

import HintText from '../ui/hint-text.vue'
import VariableTextField from '../variable-text/variable-text-field.vue'
import VariableTextPreview from '../variable-text/variable-text-preview.vue'
import { useTableCells } from './use-table-cells'
import { useTableDraft } from './use-table-draft'

const props = defineProps<{
  propsObject: Record<string, unknown>
  rowsBinding?: string
}>()
const emit = defineEmits<{
  commit: []
  'update:propsObject': [value: Record<string, unknown>]
}>()
const { columnCount, columns, commit, merges, rows } = useTableDraft(
  () => props.propsObject,
  submit,
)
const cells = useTableCells({ columnCount, commit, merges, rows })
const { selectedCell, selection } = cells
const grid = ref<HTMLElement>()
const editor = ref<InstanceType<typeof VariableTextField>>()
const inlineEditing = ref(false)
const dirty = ref(false)
const activeText = computed({
  get() {
    const cell = selectedCell.value
    return cell ? (rows.value[cell.row]?.[cell.col] ?? '') : ''
  },
  set(value: string) {
    const cell = selectedCell.value
    if (cell && rows.value[cell.row] && activeText.value !== value) {
      rows.value[cell.row][cell.col] = value
      dirty.value = true
    }
  },
})
const activeAddress = computed(() => {
  const cell = selectedCell.value
  return cell ? address(cell.row, cell.col) : '—'
})
const gridColumns = computed(
  () => `36px repeat(${Math.max(1, columnCount.value)}, minmax(90px, 1fr))`,
)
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

function setInlineEditor(instance: unknown): void {
  editor.value = instance as InstanceType<typeof VariableTextField> | undefined
}

function submit(value: Record<string, unknown>): void {
  emit('update:propsObject', value)
  emit('commit')
}

function address(row: number, col: number): string {
  let label = ''
  let index = col + 1
  while (index > 0) {
    index -= 1
    label = String.fromCharCode(65 + (index % 26)) + label
    index = Math.floor(index / 26)
  }
  return `${label}${row + 1}`
}

function commitText(): void {
  if (dirty.value) {
    dirty.value = false
    commit()
  }
}

function beginSelection(event: PointerEvent, row: number, col: number): void {
  if (event.button !== 0) {
    return
  }
  commitText()
  inlineEditing.value = false
  grid.value?.focus({ preventScroll: true })
  cells.begin(event, row, col)
}

function clickCell(event: MouseEvent, row: number, col: number): void {
  // Keyboard / assistive activation has no preceding pointer session.
  if (event.detail === 0) {
    commitText()
    cells.select(row, col, event.shiftKey)
    grid.value?.focus({ preventScroll: true })
  }
}

function move(rowDelta: number, colDelta: number, extend: boolean): void {
  const range = selection.value
  if (!rows.value.length || !columnCount.value) {
    return
  }
  const end = cells.end.value
  let row = range?.row ?? 0
  let col = range?.col ?? 0
  if (extend && end) {
    row = end.row + rowDelta
    col = end.col + colDelta
  } else if (range) {
    row += rowDelta > 0 ? range.rowspan : rowDelta
    col += colDelta > 0 ? range.colspan : colDelta
  }
  cells.select(
    Math.max(0, Math.min(rows.value.length - 1, row)),
    Math.max(0, Math.min(columnCount.value - 1, col)),
    extend,
  )
  void nextTick(() => {
    grid.value
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
}

function editCell(row: number, col: number): void {
  commitText()
  cells.select(row, col)
  startEditing()
}

function startEditing(text?: string): void {
  if (!selection.value) {
    cells.select(0, 0)
  }
  if (!rows.value.length || !columnCount.value) {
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
  commitText()
  inlineEditing.value = false
  void nextTick(() => grid.value?.focus({ preventScroll: true }))
}

function mergeSelection(): void {
  commitText()
  cells.mergeSelection()
}

function splitSelection(): void {
  commitText()
  cells.cancelMerge()
}

function addRow(): void {
  commitText()
  cells.addNewRow()
  void nextTick(() => {
    cells.select(rows.value.length - 1, 0)
    grid.value
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' })
  })
}

function removeRow(): void {
  const row = selection.value?.row
  if (row !== undefined) {
    commitText()
    inlineEditing.value = false
    cells.removeRowEntry(row)
  }
}

useKeyboardShortcuts(shortcuts, {
  filter: (event) => event.target === grid.value,
  isolate: true,
  onTextInput: (event) => startEditing(event.key),
  target: grid,
})
useKeyboardShortcuts([{ run: finishEditing, shortcut: 'Escape' }], {
  isolate: true,
  target: () => editor.value?.$el,
})

onBeforeUnmount(commitText)
</script>

<template>
  <div class="table-rows">
    <hint-text
      v-if="rowsBinding"
      :text="trans('designer.fieldTable.boundRowsHint')"
    />
    <div class="table-rows__controls">
      <div class="table-rows__toolbar">
        <t-button
          size="small"
          variant="outline"
          :disabled="!cells.canMergeSelection.value"
          @click="mergeSelection"
        >
          {{ trans('designer.tableStructure.mergeSelection') }}
        </t-button>
        <t-button
          size="small"
          variant="outline"
          :disabled="!cells.canCancelMerge.value"
          @click="splitSelection"
        >
          {{ trans('designer.tableStructure.splitSelection') }}
        </t-button>
        <t-button size="small" variant="text" @click="addRow">
          {{ trans('designer.fieldTable.addRowButton') }}
        </t-button>
        <t-button
          size="small"
          variant="text"
          theme="danger"
          :disabled="!selection"
          @click="removeRow"
        >
          {{ trans('designer.fieldTable.deleteRowTitle') }}
        </t-button>
      </div>
      <div class="table-rows__formula">
        <span
          class="table-rows__address"
          :title="trans('designer.fieldTable.currentCell')"
        >
          {{ activeAddress }}
        </span>
        <variable-text-field
          v-if="!inlineEditing"
          ref="editor"
          v-model="activeText"
          :disabled="!selection"
          :aria-label="trans('designer.fieldTable.cellContent')"
          :placeholder="trans('designer.fieldTable.selectCell')"
          @commit="commitText"
        />
        <span v-else class="table-rows__editing">
          {{ trans('designer.fieldTable.inlineEditing') }}
        </span>
      </div>
    </div>
    <hint-text :text="trans('designer.fieldTable.gridHelp')" />
    <hint-text :text="trans('designer.fieldTable.mergePreservesContent')" />
    <div class="table-rows__viewport">
      <div
        ref="grid"
        class="table-rows__grid"
        role="grid"
        tabindex="0"
        :aria-label="trans('designer.fieldTable.dataGrid')"
        :aria-rowcount="rows.length"
        :aria-colcount="columnCount"
        aria-multiselectable="true"
        :style="{ gridTemplateColumns: gridColumns }"
      >
        <span class="table-rows__heading">#</span>
        <span
          v-for="(column, col) in columns"
          :key="`title-${col}`"
          class="table-rows__heading"
          :title="column.title"
        >
          {{ address(0, col).replace(/1$/, '') }} · {{ column.title }}
        </span>
        <template v-for="(row, rowIndex) in rows" :key="rowIndex">
          <button
            class="table-rows__index"
            tabindex="-1"
            :style="{ gridRow: rowIndex + 2, gridColumn: 1 }"
            @click="cells.select(rowIndex, 0)"
          >
            {{ rowIndex + 1 }}
          </button>
          <template v-for="(_, colIndex) in columns" :key="colIndex">
            <div
              v-if="!cells.coveredCells.value.has(`${rowIndex}:${colIndex}`)"
              class="table-rows__cell"
              role="gridcell"
              :class="{
                'table-rows__cell--selected': cells.contains(
                  rowIndex,
                  colIndex,
                ),
                'table-rows__cell--merged': Boolean(
                  cells.mergedCellTitle(rowIndex, colIndex),
                ),
              }"
              :aria-label="address(rowIndex, colIndex)"
              :aria-selected="cells.contains(rowIndex, colIndex)"
              :aria-rowindex="rowIndex + 1"
              :aria-colindex="colIndex + 1"
              :data-row="rowIndex"
              :data-col="colIndex"
              :style="cells.sheetCellStyle(rowIndex, colIndex)"
              :title="cells.mergedCellTitle(rowIndex, colIndex)"
              @pointerdown.prevent="beginSelection($event, rowIndex, colIndex)"
              @click="clickCell($event, rowIndex, colIndex)"
              @dblclick="editCell(rowIndex, colIndex)"
            >
              <div
                v-if="
                  inlineEditing &&
                  selectedCell?.row === rowIndex &&
                  selectedCell?.col === colIndex
                "
                class="table-rows__inline"
                @pointerdown.stop
                @click.stop
                @dblclick.stop
              >
                <variable-text-field
                  :ref="setInlineEditor"
                  v-model="activeText"
                  :aria-label="trans('designer.fieldTable.cellContent')"
                  @commit="commitText"
                  @leave="inlineEditing = false"
                />
              </div>
              <variable-text-preview
                v-else-if="row[colIndex]?.includes('{{')"
                :text="row[colIndex]"
              />
              <span v-else>{{ row[colIndex] || '\u00a0' }}</span>
            </div>
          </template>
        </template>
      </div>
    </div>
    <hint-text
      v-if="columnCount === 0"
      :text="trans('designer.fieldTable.noColumnsMessage')"
    />
  </div>
</template>

<style scoped>
.table-rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.table-rows__controls {
  position: sticky;
  top: calc(var(--form-block-sticky-offset, 0px) + 8px);
  z-index: 2;
  padding: 12px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
  background: var(--color-panel);
  box-shadow: 0 2px 6px rgb(0 0 0 / 6%);
}
.table-rows__toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}
.table-rows__formula {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.table-rows__address {
  flex: 0 0 52px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  color: var(--td-brand-color);
}
.table-rows__editing {
  color: var(--color-ink-dim);
  font-size: 12px;
  min-height: 32px;
  line-height: 32px;
}
.table-rows__viewport {
  overflow-x: auto;
}
.table-rows__grid {
  display: grid;
  grid-auto-rows: minmax(36px, auto);
  border-top: 1px solid var(--color-edge);
  border-left: 1px solid var(--color-edge);
  outline: none;
  user-select: none;
}
.table-rows__grid:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 2px;
}
.table-rows__heading,
.table-rows__index,
.table-rows__cell {
  border-right: 1px solid var(--color-edge);
  border-bottom: 1px solid var(--color-edge);
  padding: 8px;
  min-width: 0;
}
.table-rows__heading {
  background: var(--td-bg-color-secondarycontainer);
  color: var(--color-ink-dim);
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.table-rows__index {
  color: var(--color-ink-dim);
  font-size: 11px;
  cursor: pointer;
}
.table-rows__cell {
  display: flex;
  align-items: center;
  font-size: 12px;
  overflow: hidden;
  cursor: cell;
  overflow-wrap: anywhere;
}
.table-rows__cell > span {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: pre-wrap;
}
.table-rows__cell--merged {
  background: var(--td-bg-color-secondarycontainer);
}
.table-rows__cell--selected {
  background: var(--td-brand-color-1);
  box-shadow: inset 0 0 0 1px var(--td-brand-color);
}
.table-rows__inline {
  width: 100%;
}
.table-rows__cell:has(.variable-text) {
  padding: 0;
  user-select: text;
}
</style>
