<script setup lang="ts">
import { computed, nextTick, normalizeClass, onBeforeUnmount, ref } from 'vue'

import { useClassPrefix } from '@/composables/use-class-prefix'
import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { trans } from '@/locales/runtime'

import HintText from '../ui/hint-text.vue'
import VariableTextField from '../variable-text/variable-text-field.vue'
import VariableTextPreview from '../variable-text/variable-text-preview.vue'
import { useTableCells } from './use-table-cells'
import { useTableDraft } from './use-table-draft'

const bem = useClassPrefix()
const props = defineProps<{
  propsObject: Record<string, unknown>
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
  <div
    data-test-part="table-rows"
    class="flex flex-col gap-2 min-w-0"
    :class="bem('table-rows')"
  >
    <div
      class="sticky p-3 border border-edge bg-panel rounded-[var(--td-radius-default)] [top:calc(var(--form-block-sticky-offset,_0px)_+_8px)] [z-index:2] [box-shadow:0_2px_6px_var(--color-shadow-soft)]"
      :class="bem('table-rows__controls')"
    >
      <div
        class="flex flex-wrap gap-1.5 mb-2"
        :class="bem('table-rows__toolbar')"
      >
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
      <div
        data-test-part="table-rows__formula"
        class="flex items-center gap-2 min-w-0"
        :class="bem('table-rows__formula')"
      >
        <span
          data-test-part="table-rows__address"
          class="text-center [flex:0_0_52px] tabular-nums [color:var(--td-brand-color)]"
          :class="bem('table-rows__address')"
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
        <span
          v-else
          class="text-ink-dim text-xs min-h-8 [line-height:32px]"
          :class="bem('table-rows__editing')"
        >
          {{ trans('designer.fieldTable.inlineEditing') }}
        </span>
      </div>
    </div>
    <div class="overflow-x-auto" :class="bem('table-rows__viewport')">
      <div
        ref="grid"
        class="grid border-t border-edge border-l border-edge select-none [grid-auto-rows:minmax(36px,_auto)] outline-none focus-visible:[outline:2px_solid_var(--td-brand-color)] focus-visible:[outline-offset:2px]"
        :class="bem('table-rows__grid')"
        data-table-rows-grid
        role="grid"
        tabindex="0"
        :aria-label="trans('designer.fieldTable.dataGrid')"
        :aria-rowcount="rows.length"
        :aria-colcount="columnCount"
        aria-multiselectable="true"
        :style="{ gridTemplateColumns: gridColumns }"
      >
        <span
          data-component="table-rows__heading"
          class="bg-(--td-bg-color-secondarycontainer) text-ink-dim text-compact overflow-hidden text-ellipsis whitespace-nowrap border-r border-edge border-b border-edge min-w-0"
          :class="bem('table-rows__heading')"
        >
          #
        </span>
        <span
          v-for="(column, col) in columns"
          :key="`title-${col}`"
          data-component="table-rows__heading"
          class="bg-(--td-bg-color-secondarycontainer) text-ink-dim text-compact overflow-hidden text-ellipsis whitespace-nowrap border-r border-edge border-b border-edge min-w-0"
          :class="bem('table-rows__heading')"
          :title="column.title"
        >
          {{ address(0, col).replace(/1$/, '') }} · {{ column.title }}
        </span>
        <template v-for="(row, rowIndex) in rows" :key="rowIndex">
          <button
            data-component="table-rows__index"
            class="text-ink-dim text-compact cursor-pointer border-r border-edge border-b border-edge min-w-0"
            :class="bem('table-rows__index')"
            tabindex="-1"
            :style="{ gridRow: rowIndex + 2, gridColumn: 1 }"
            @click="cells.select(rowIndex, 0)"
          >
            {{ rowIndex + 1 }}
          </button>
          <template v-for="(_, colIndex) in columns" :key="colIndex">
            <div
              v-if="!cells.coveredCells.value.has(`${rowIndex}:${colIndex}`)"
              :data-component="
                normalizeClass([
                  [
                    'table-rows__cell',
                    {
                      ['table-rows__cell--selected']: cells.contains(
                        rowIndex,
                        colIndex,
                      ),
                      ['table-rows__cell--merged']: Boolean(
                        cells.mergedCellTitle(rowIndex, colIndex),
                      ),
                    },
                  ],
                ])
              "
              class="flex items-center text-xs overflow-hidden cursor-cell wrap-anywhere border-r border-edge border-b border-edge min-w-0"
              role="gridcell"
              :class="[
                bem('table-rows__cell'),
                {
                  [bem('table-rows__cell--selected')]: cells.contains(
                    rowIndex,
                    colIndex,
                  ),
                  [bem('table-rows__cell--merged')]: Boolean(
                    cells.mergedCellTitle(rowIndex, colIndex),
                  ),
                },
              ]"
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
                class="w-full"
                :class="bem('table-rows__inline')"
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
[data-component~='table-rows__heading'],
[data-component~='table-rows__index'],
[data-component~='table-rows__cell'] {
  padding: 8px;
}

[data-component~='table-rows__cell'] > span {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: pre-wrap;
}
[data-component~='table-rows__cell--merged'] {
  background: var(--td-bg-color-secondarycontainer);
}
[data-component~='table-rows__cell--selected'] {
  background: var(--td-brand-color-1);
  box-shadow: inset 0 0 0 1px var(--td-brand-color);
}
[data-component~='table-rows__cell']:has([data-component~='variable-text']) {
  padding: 0;
  user-select: text;
}
</style>
