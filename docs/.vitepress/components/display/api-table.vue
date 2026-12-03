<script setup lang="ts">
import type { PrimaryTableCol } from 'tdesign-vue-next'

import { Table as TTable, Tag as TTag } from 'tdesign-vue-next'
import { computed } from 'vue'

/**
 * API 参数表格（基于 TDesign t-table）：名称 / 功能 / 类型 / 必填 / 默认值 / 说明。
 * 行数据由 markdown 页以 props 传入，保证表格结构与内容解耦。
 */
export interface ApiTableRow {
  /** 默认值；未提供时显示「—」 */
  default?: string
  /** 详细说明、注意事项 */
  description?: string
  /** 参数或成员名称 */
  name: string
  /** 是否必填 */
  required?: boolean
  /** 一句话功能说明 */
  summary?: string
  /** TypeScript 类型 */
  type?: string
}

const props = withDefaults(
  defineProps<{
    /** 是否显示「默认值」列 */
    defaults?: boolean
    /** 首列表头名称（参数 / 成员 / 属性） */
    label?: string
    requiredLabels?: { no: string; yes: string }
    rows: ApiTableRow[]
    /** 是否显示「功能」列 */
    summary?: boolean
  }>(),
  {
    defaults: true,
    label: '参数',
    requiredLabels: () => ({ no: '否', yes: '是' }),
    summary: true,
  },
)

const columns = computed<PrimaryTableCol[]>(() => {
  const cols: PrimaryTableCol[] = [
    { colKey: 'name', title: props.label, width: 150 },
  ]
  if (props.summary) {
    cols.push({ colKey: 'summary', title: '功能', width: 150 })
  }
  cols.push(
    { colKey: 'type', title: '类型', width: 190 },
    { colKey: 'required', title: '必填', width: 76 },
  )
  if (props.defaults) {
    cols.push({ colKey: 'default', title: '默认值', width: 120 })
  }
  cols.push({ colKey: 'description', minWidth: 200, title: '说明' })
  return cols
})
</script>

<template>
  <div class="ps-api-table ps-td-table-wrap">
    <TTable
      :data="props.rows"
      :columns="columns"
      row-key="name"
      size="small"
      bordered
      hover
      table-layout="auto"
    >
      <template #name="{ row }">
        <code>{{ row.name }}</code>
      </template>
      <template #summary="{ row }">
        <span>{{ row.summary ?? '—' }}</span>
      </template>
      <template #type="{ row }">
        <TTag
          v-if="row.type"
          theme="primary"
          variant="light"
          size="small"
          class="ps-api-table__type-tag"
        >
          {{ row.type }}
        </TTag>
        <span v-else class="ps-api-table__empty">—</span>
      </template>
      <template #required="{ row }">
        <TTag
          :theme="row.required ? 'danger' : 'default'"
          variant="light"
          size="small"
        >
          {{
            row.required ? props.requiredLabels.yes : props.requiredLabels.no
          }}
        </TTag>
      </template>
      <template #default="{ row }">
        <code v-if="row.default">{{ row.default }}</code>
        <span v-else class="ps-api-table__empty">—</span>
      </template>
      <template #description="{ row }">
        <span>{{ row.description ?? '' }}</span>
      </template>
    </TTable>
  </div>
</template>

<style scoped>
.ps-api-table {
  margin: 16px 0;
}

.ps-api-table__empty {
  color: var(--vp-c-text-3);
}

.ps-api-table__type-tag {
  font-family: var(--vp-font-family-mono);
  white-space: normal;
  word-break: break-all;
  height: auto;
  line-height: 1.45;
  padding-top: 2px;
  padding-bottom: 2px;
}
</style>
