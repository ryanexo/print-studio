<script setup lang="ts">
import { computed, ref } from 'vue'

import type { TableColumn, TableSummary } from '@/elements/table/table-style'

import { usePopupLayer } from '@/components/popup-layer/use-popup-layer'
import Icon from '@/designer/components/ui/icon.vue'
import { useEditorContext } from '@/designer/context/editor-context'
import { useInspectorLayout } from '@/designer/context/inspector-layout'
import { trans } from '@/locales/runtime'

import BindingPicker from '../binding/binding-picker.vue'
import DesignerFieldGroup from '../forms/designer-field-group.vue'
import DesignerField from '../forms/designer-field.vue'
import VariableTextField from '../variable-text/variable-text-field.vue'
import FieldColor from './field-color.vue'
import FieldTableCellStyle from './field-table-cell-style.vue'
import FieldTableHeaderStyle from './field-table-header-style.vue'
import FieldTableMergeRules from './field-table-merge-rules.vue'
import FieldTableRows from './field-table-rows.vue'
import { useTableColumns } from './use-table-columns'
import { useTableDraft } from './use-table-draft'

const props = defineProps<{
  /** 节点数据绑定：bindings.rows 为行数据数组路径，列绑定字段相对其解析 */
  bindings?: Record<string, string>
  columnIndex?: number
  embedded?: boolean
  expanded?: boolean
  /** 只读输入，编辑副本经 update:propsObject 提交 */
  propsObject: Record<string, unknown>
  showMergeRules?: boolean
  tableMode: 'columns' | 'headers' | 'rows' | 'summary'
  widthOnly?: boolean
}>()

const emit = defineEmits<{
  commit: []
  'update:propsObject': [value: Record<string, unknown>]
}>()

const store = useEditorContext().store()
/** 属性区展示形态：弹窗宽容器用表格式行编辑，侧栏窄容器用逐行卡片 */
const layout = useInspectorLayout()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const { columns, commit, draft, replace, summary } = useTableDraft(
  () => props.propsObject,
  submitDraft,
)
const {
  addColumn: addNewColumn,
  dragColumnIndex,
  dragOverColumnIndex,
  onColumnDragEnd,
  onColumnDragOver,
  onColumnDragStart,
  onColumnDrop,
  removeColumn,
} = useTableColumns({
  createColumn(number) {
    return {
      align: 'left',
      title: trans('designer.fieldTable.defaultColumnTitle', {
        columnNumber: number,
      }),
      width: 1,
    }
  },
  getProps: () => draft.value,
  onBlocked() {
    store.ui.toast(trans('designer.tableStructure.mergeProtected'))
  },
  write(value) {
    replace(value)
    commit()
  },
})
/** 行数据绑定的数组路径（如 data.items）；未绑定时列不可从数据源选取 */
const rowsBinding = computed(() => {
  if (props.tableMode === 'headers') {
    return undefined
  }
  return props.bindings?.rows
})

/* ------------------------------------------------------------------ */
/* 列定义模式                                                          */
/* ------------------------------------------------------------------ */

const alignOptions = computed(() => {
  return [
    { label: trans('designer.fieldTable.leftAlignOption'), value: 'left' },
    { label: trans('designer.fieldTable.centerAlignOption'), value: 'center' },
    { label: trans('designer.fieldTable.rightAlignOption'), value: 'right' },
  ]
})

const vAlignOptions = computed(() => {
  return [
    { label: trans('designer.fieldTable.topAlignOption'), value: 'top' },
    { label: trans('designer.fieldTable.middleAlignOption'), value: 'middle' },
    { label: trans('designer.fieldTable.bottomAlignOption'), value: 'bottom' },
  ]
})

const widthModeOptions = computed(() => {
  return [
    { label: trans('designer.fieldTable.widthWeightOption'), value: 'weight' },
    {
      label: trans('designer.fieldTable.widthPercentOption'),
      value: 'percent',
    },
    { label: trans('designer.fieldTable.widthFixedOption'), value: 'fixed' },
  ]
})

const formatTypeOptions = computed(() => {
  return [
    { label: trans('designer.fieldTable.formatNoneOption'), value: 'none' },
    { label: trans('designer.fieldTable.formatNumberOption'), value: 'number' },
    {
      label: trans('designer.fieldTable.formatThousandOption'),
      value: 'thousand',
    },
    {
      label: trans('designer.fieldTable.formatCurrencyOption'),
      value: 'currency',
    },
    { label: trans('designer.fieldTable.formatDateOption'), value: 'date' },
    { label: trans('designer.fieldTable.formatUpperOption'), value: 'upper' },
    { label: trans('designer.fieldTable.formatLowerOption'), value: 'lower' },
  ]
})

/** 正在为该列选取绑定字段（列索引）；null 表示选择器关闭 */
const pickingColumnIndex = ref<null | number>(null)

/** 展开高级设置的列索引；null 表示全部收起 */
const expandedColumnIndex = ref<null | number>(null)

const pickingColumnBind = computed(() => {
  if (pickingColumnIndex.value === null) {
    return ''
  }
  return columns.value[pickingColumnIndex.value]?.bind ?? ''
})

/* ------------------------------------------------------------------ */
/* 汇总列配置模式                                                       */
/* ------------------------------------------------------------------ */

const summaryTypeOptions = computed(() => {
  return [
    {
      label: trans('designer.fieldTable.summaryTypeNoneOption'),
      value: 'none',
    },
    {
      label: trans('designer.fieldTable.summaryTypeSumOption'),
      value: 'sum',
    },
    {
      label: trans('designer.fieldTable.summaryTypeTextOption'),
      value: 'text',
    },
  ]
})

function ensureColumnFormat(
  column: TableColumn,
): NonNullable<TableColumn['format']> {
  if (!column.format) {
    column.format = { type: 'none' }
  }
  return column.format
}

function submitDraft(value: Record<string, unknown>): void {
  emit('update:propsObject', value)
  emit('commit')
}

function columnWidthSuffix(column: TableColumn): string | undefined {
  if (column.widthMode === 'percent') {
    return trans('designer.fieldTable.widthUnit')
  }
  if (column.widthMode === 'fixed') {
    return trans('elements.tableElement.distanceUnit')
  }
  return undefined
}

function removeColumnEntry(index: number): void {
  if (removeColumn(index) && expandedColumnIndex.value === index) {
    expandedColumnIndex.value = null
  }
}

function openColumnBinding(index: number): void {
  if (!rowsBinding.value) {
    return
  }
  pickingColumnIndex.value = index
}

function closeColumnBinding(): void {
  pickingColumnIndex.value = null
}

/** 选中字段写入列绑定（相对行数据元素的路径）并提交 */
function applyColumnBinding(path: string): void {
  const index = pickingColumnIndex.value
  closeColumnBinding()
  const column = index === null ? undefined : columns.value[index]
  if (!column) {
    return
  }
  column.bind = path
  commit()
}

function summaryEntry(index: number): TableSummary['columns'][string] {
  const key = String(index)
  if (!summary.value.columns[key]) {
    summary.value.columns[key] = { text: '', type: 'none' }
  }
  return summary.value.columns[key]
}

function setSummaryType(index: number, type: string): void {
  const entry = summaryEntry(index)
  entry.type = type === 'sum' || type === 'text' ? type : 'none'
  if (entry.type === 'text' && entry.text === undefined) {
    entry.text = ''
  }
  commit()
}

function setSummaryText(index: number, text: string): void {
  summaryEntry(index).text = text
}
</script>

<template>
  <div class="field-table">
    <!-- ============================== 列定义 ============================== -->
    <template v-if="tableMode === 'columns'">
      <div
        v-for="(column, index) in columns"
        v-show="columnIndex === undefined || columnIndex === index"
        :key="index"
        class="field-table__entry field-table__entry--sortable"
        :class="{
          'field-table__entry--wide': layout === 'wide',
          'field-table__entry--drop':
            dragOverColumnIndex === index && dragColumnIndex !== index,
          'field-table__entry--dragging': dragColumnIndex === index,
        }"
        :draggable="!embedded"
        @dragstart="onColumnDragStart(index)"
        @dragover="onColumnDragOver($event, index)"
        @drop="onColumnDrop(index)"
        @dragend="onColumnDragEnd"
      >
        <span
          v-if="!embedded"
          class="field-table__grip"
          :title="trans('designer.fieldTable.dragColumnTitle')"
        >
          <icon name="drag" class="h-3.5 w-3.5" />
        </span>
        <div v-if="!embedded" class="field-table__entry-head">
          <designer-field
            v-if="!embedded"
            :label="trans('designer.fieldTable.columnTitleLabel')"
            class="min-w-0 flex-1"
          >
            <variable-text-field
              v-model="column.title"
              :placeholder="trans('designer.fieldTable.columnTitlePlaceholder')"
              @commit="commit"
            />
          </designer-field>
          <t-button
            v-if="!embedded"
            variant="text"
            shape="square"
            :title="
              expandedColumnIndex === index
                ? trans('designer.fieldTable.collapseColumnTitle')
                : trans('designer.fieldTable.expandColumnTitle')
            "
            :aria-label="trans('designer.fieldTable.expandColumnTitle')"
            @click="
              expandedColumnIndex = expandedColumnIndex === index ? null : index
            "
          >
            <icon
              :name="
                expandedColumnIndex === index ? 'chevron-down' : 'chevron-right'
              "
              class="h-3.5 w-3.5"
            />
          </t-button>
          <t-button
            v-if="!embedded"
            variant="text"
            theme="danger"
            shape="square"
            :title="trans('designer.fieldTable.deleteColumnTitle')"
            :aria-label="trans('designer.fieldTable.deleteColumnTitle')"
            @click="removeColumnEntry(index)"
          >
            <icon name="trash" class="h-3.5 w-3.5" />
          </t-button>
        </div>
        <div class="field-table__entry-body">
          <designer-field
            v-if="rowsBinding"
            :label="trans('designer.fieldTable.bindingPlaceholder')"
          >
            <t-input
              v-model="column.bind"
              :readonly="widthOnly"
              :spellcheck="false"
              @blur="!widthOnly && commit()"
            />
            <template #actions>
              <t-button
                v-if="!widthOnly"
                variant="text"
                shape="square"
                :disabled="!rowsBinding"
                :title="
                  rowsBinding
                    ? trans('designer.fieldTable.pickFieldButtonTitle')
                    : trans('designer.fieldTable.bindRowsFirstTitle')
                "
                :aria-label="trans('designer.fieldTable.pickFieldButtonTitle')"
                @click="openColumnBinding(index)"
              >
                <icon name="link" class="h-3.5 w-3.5" />
              </t-button>
            </template>
          </designer-field>
          <designer-field :label="trans('designer.fieldTable.widthModeTitle')">
            <div class="field-table__width">
              <t-select
                :model-value="column.widthMode ?? 'weight'"
                :popup-props="popupProps"
                :options="widthModeOptions"
                class="field-table__width-mode"
                @popup-visible-change="onVisibleChange"
                @update:model-value="
                  (value: unknown) => {
                    column.widthMode = String(value) as TableColumn['widthMode']
                    commit()
                  }
                "
              />
              <t-input-number
                v-model="column.width"
                theme="normal"
                :min="0.2"
                :step="0.1"
                :suffix="columnWidthSuffix(column)"
                @blur="commit"
              />
            </div>
          </designer-field>
        </div>
        <field-table-header-style
          v-if="!widthOnly && draft.headerVisible !== false"
          v-model="column.headerStyle"
          :column="column"
          :table-props="draft"
          @commit="commit"
        />
        <!-- 高级设置：对齐 / 字体 / 颜色 / 格式化 / 空值 / 动态合并 / 宽度钳制 -->
        <div
          v-if="!widthOnly && (expanded || expandedColumnIndex === index)"
          class="field-table__advanced"
        >
          <designer-field-group
            :label="trans('designer.fieldTable.bodyStyleLabel')"
          >
            <div class="field-table__settings-grid">
              <designer-field :label="trans('designer.fieldTable.alignTitle')">
                <t-select
                  v-model="column.align"
                  :popup-props="popupProps"
                  :options="alignOptions"
                  @popup-visible-change="onVisibleChange"
                  @change="commit"
                />
              </designer-field>
              <designer-field :label="trans('designer.fieldTable.vAlignTitle')">
                <t-select
                  :model-value="column.vAlign ?? 'middle'"
                  :popup-props="popupProps"
                  :options="vAlignOptions"
                  @popup-visible-change="onVisibleChange"
                  @update:model-value="
                    (value: unknown) => {
                      column.vAlign = String(value) as TableColumn['vAlign']
                      commit()
                    }
                  "
                />
              </designer-field>
              <designer-field
                :label="trans('designer.fieldTable.fontSizeTitle')"
              >
                <t-input-number
                  :model-value="column.fontSize ?? 9"
                  theme="normal"
                  :min="4"
                  :max="60"
                  :step="0.5"
                  :suffix="trans('elements.tableElement.fontSizeUnit')"
                  @update:model-value="
                    (value: unknown) => {
                      column.fontSize = Number(value)
                      commit()
                    }
                  "
                />
              </designer-field>
              <designer-field :label="trans('designer.fieldTable.boldTitle')">
                <t-switch
                  :model-value="column.bold === true"
                  @update:model-value="
                    (value: unknown) => {
                      column.bold = value === true
                      commit()
                    }
                  "
                />
              </designer-field>
              <designer-field
                :label="trans('designer.fieldTable.textColorTitle')"
              >
                <field-color
                  :model-value="column.color ?? ''"
                  @update:model-value="
                    (value: unknown) => {
                      column.color = String(value)
                      commit()
                    }
                  "
                />
              </designer-field>
              <designer-field
                :label="trans('designer.fieldTable.backgroundTitle')"
              >
                <field-color
                  :model-value="column.background ?? ''"
                  allow-none
                  @update:model-value="
                    (value: unknown) => {
                      column.background = String(value)
                      commit()
                    }
                  "
                />
              </designer-field>
              <designer-field :label="trans('designer.fieldTable.wrapTitle')">
                <t-switch
                  :model-value="column.wrap !== false"
                  @update:model-value="
                    (value: unknown) => {
                      column.wrap = value === true
                      commit()
                    }
                  "
                />
              </designer-field>
            </div>
          </designer-field-group>
          <designer-field-group
            :label="trans('designer.fieldTable.dataFormatLabel')"
          >
            <div class="field-table__settings-grid">
              <designer-field :label="trans('designer.fieldTable.formatTitle')">
                <div class="field-table__stack">
                  <t-select
                    :model-value="column.format?.type ?? 'none'"
                    :popup-props="popupProps"
                    :options="formatTypeOptions"
                    @popup-visible-change="onVisibleChange"
                    @update:model-value="
                      (value: unknown) => {
                        ensureColumnFormat(column).type = String(
                          value,
                        ) as NonNullable<TableColumn['format']>['type']
                        commit()
                      }
                    "
                  />
                  <t-input-number
                    v-if="
                      column.format?.type === 'number' ||
                      column.format?.type === 'thousand' ||
                      column.format?.type === 'currency'
                    "
                    :model-value="column.format?.digits ?? 2"
                    theme="normal"
                    :min="0"
                    :max="10"
                    :step="1"
                    :placeholder="
                      trans('designer.fieldTable.formatDigitsTitle')
                    "
                    @update:model-value="
                      (value: unknown) => {
                        ensureColumnFormat(column).digits = Number(value)
                      }
                    "
                    @blur="commit"
                  />
                  <t-input
                    v-if="column.format?.type === 'date'"
                    :model-value="column.format?.pattern ?? 'yyyy-MM-dd'"
                    :spellcheck="false"
                    :placeholder="
                      trans('designer.fieldTable.formatPatternPlaceholder')
                    "
                    @update:model-value="
                      (value: unknown) => {
                        ensureColumnFormat(column).pattern = String(value)
                      }
                    "
                    @blur="commit"
                  />
                </div>
              </designer-field>
              <designer-field
                :label="trans('designer.fieldTable.nullTextTitle')"
              >
                <t-input
                  :model-value="column.nullText ?? ''"
                  :placeholder="
                    trans('elements.tableElement.nullTextPlaceholder')
                  "
                  @update:model-value="
                    (value: unknown) => {
                      column.nullText = String(value)
                    }
                  "
                  @blur="commit"
                />
              </designer-field>
              <designer-field
                v-if="rowsBinding"
                :label="trans('designer.fieldTable.mergeSameTitle')"
                :help="trans('designer.fieldTable.mergeSameHelp')"
              >
                <t-switch
                  :model-value="column.mergeSame === true"
                  @update:model-value="
                    (value: unknown) => {
                      column.mergeSame = value === true
                      commit()
                    }
                  "
                />
              </designer-field>
            </div>
          </designer-field-group>
          <designer-field-group
            :label="trans('designer.fieldTable.widthLimitsLabel')"
          >
            <div class="field-table__settings-grid">
              <designer-field
                :label="trans('designer.fieldTable.minWidthTitle')"
              >
                <t-input-number
                  :model-value="column.minWidthMm ?? 0"
                  theme="normal"
                  :min="0"
                  :max="200"
                  :step="1"
                  :suffix="trans('elements.tableElement.distanceUnit')"
                  @update:model-value="
                    (value: unknown) => {
                      column.minWidthMm = Number(value)
                    }
                  "
                  @blur="commit"
                />
              </designer-field>
              <designer-field
                :label="trans('designer.fieldTable.maxWidthTitle')"
              >
                <t-input-number
                  :model-value="column.maxWidthMm ?? 0"
                  theme="normal"
                  :min="0"
                  :max="200"
                  :step="1"
                  :suffix="trans('elements.tableElement.distanceUnit')"
                  @update:model-value="
                    (value: unknown) => {
                      column.maxWidthMm = Number(value)
                    }
                  "
                  @blur="commit"
                />
              </designer-field>
            </div>
          </designer-field-group>
        </div>
      </div>
      <t-button v-if="!embedded" block variant="outline" @click="addNewColumn">
        <template #icon><icon name="plus" class="h-3.5 w-3.5" /></template>
        {{ trans('designer.fieldTable.addColumnButton') }}
      </t-button>
      <field-table-merge-rules
        v-if="!embedded || showMergeRules"
        :props-object="propsObject"
        :bindings="bindings"
        @update:props-object="emit('update:propsObject', $event)"
        @commit="emit('commit')"
      />
    </template>

    <!-- ============================== 默认数据 ============================== -->
    <field-table-rows
      v-else-if="tableMode === 'rows' || tableMode === 'headers'"
      :props-object="propsObject"
      @update:props-object="emit('update:propsObject', $event)"
      @commit="emit('commit')"
    />

    <!-- ============================== 汇总列配置 ============================== -->
    <div v-else class="field-table__summary">
      <div
        v-for="(column, index) in columns"
        :key="index"
        class="field-table__summary-column"
      >
        <div class="field-table__summary-title">
          {{
            column.title || trans('designer.fieldTable.columnTitlePlaceholder')
          }}
        </div>
        <div class="field-table__summary-fields">
          <designer-field
            stacked
            :label="trans('designer.fieldTable.summaryTypeTitle')"
          >
            <t-select
              :model-value="summary.columns[String(index)]?.type ?? 'none'"
              :popup-props="popupProps"
              :options="summaryTypeOptions"
              @popup-visible-change="onVisibleChange"
              @update:model-value="
                (value: unknown) => {
                  setSummaryType(index, String(value))
                }
              "
            />
          </designer-field>
          <designer-field
            v-if="summary.columns[String(index)]?.type === 'text'"
            stacked
            :label="trans('designer.fieldTable.summaryTextTitle')"
          >
            <variable-text-field
              :model-value="summary.columns[String(index)]?.text ?? ''"
              @update:model-value="
                (value: unknown) => {
                  setSummaryText(index, String(value))
                }
              "
              @commit="commit"
            />
          </designer-field>
        </div>
        <field-table-cell-style
          :model-value="summary.columns[String(index)]?.style"
          @update:model-value="summaryEntry(index).style = $event"
          @commit="commit"
        />
      </div>
    </div>

    <!-- 列绑定选择器：以行数据绑定的数组为根，输出元素字段相对路径 -->
    <binding-picker
      v-if="pickingColumnIndex !== null"
      :sources="store.dataSource.list"
      mode="field"
      :relative-to="rowsBinding"
      :initial-path="pickingColumnBind"
      :title="trans('designer.fieldTable.pickBindingTitle')"
      @apply="applyColumnBinding"
      @close="closeColumnBinding"
    />
  </div>
</template>

<style scoped>
.field-table {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  min-width: 0;
}
.field-table__entry {
  padding: 8px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
}
/* 可排序列卡片：手柄独立于表单区（左缘垂直居中），标题/正文表单按统一标签宽对齐 */
.field-table__entry--sortable {
  position: relative;
  padding-left: 24px;
}
.field-table__entry--dragging {
  opacity: 0.5;
}
.field-table__entry--drop {
  box-shadow: inset 0 2px 0 var(--td-brand-color);
}
/* 宽容器形态：列定义卡片内部双列排布，减少纵向堆叠 */
.field-table__entry--wide .field-table__entry-body {
  display: grid;
  gap: 8px 12px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.field-table__entry--wide .field-table__settings-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.field-table__entry--wide .designer-field {
  margin-bottom: 0;
}
.field-table__entry-head {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 6px;
}
.field-table__entry-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.field-table__advanced {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.field-table__settings-grid {
  display: grid;
  gap: 8px 12px;
}
.field-table__grip {
  position: absolute;
  top: 50%;
  left: 6px;
  transform: translateY(-50%);
  display: inline-flex;
  color: var(--color-ink-dim);
  cursor: grab;
}
.field-table__width {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.field-table__width-mode {
  flex-shrink: 0;
  width: 84px;
}
.field-table__stack {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.field-table__summary {
  min-width: 0;
  container: table-summary / inline-size;
}
.field-table__summary-column {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 12px 0;
  border-top: 1px solid var(--color-edge);
}
.field-table__summary-title {
  color: var(--color-ink);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.field-table__summary-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px 16px;
}
.field-table__summary-fields > .designer-field {
  min-width: 0;
  margin-bottom: 0;
}
@container table-summary (min-width: 480px) {
  .field-table__summary-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
