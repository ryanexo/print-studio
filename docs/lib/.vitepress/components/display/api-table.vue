<script setup lang="ts">
import { computed } from 'vue'

/**
 * API 参数表格：名称 / 功能 / 类型 / 必填 / 默认值 / 说明。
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
    rows: ApiTableRow[]
    /** 是否显示「功能」列 */
    summary?: boolean
  }>(),
  { defaults: true, label: '参数', summary: true },
)

const showSummary = computed(() => props.summary)
const showDefaults = computed(() => props.defaults)
</script>

<template>
  <div class="api-table">
    <table>
      <thead>
        <tr>
          <th>{{ props.label }}</th>
          <th v-if="showSummary">功能</th>
          <th>类型</th>
          <th>必填</th>
          <th v-if="showDefaults">默认值</th>
          <th class="api-table__desc-col">说明</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in props.rows" :key="row.name">
          <td>
            <code>{{ row.name }}</code>
          </td>
          <td v-if="showSummary">{{ row.summary ?? '—' }}</td>
          <td>
            <code v-if="row.type" class="api-table__type">{{ row.type }}</code>
            <span v-else>—</span>
          </td>
          <td>
            <span :class="row.required ? 'api-table__yes' : 'api-table__no'">
              {{ row.required ? '是' : '否' }}
            </span>
          </td>
          <td v-if="showDefaults">
            <code v-if="row.default">{{ row.default }}</code>
            <span v-else>—</span>
          </td>
          <td class="api-table__desc-col">{{ row.description ?? '' }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.api-table {
  margin: 16px 0;
  overflow-x: auto;
}

.api-table table {
  display: table;
  width: 100%;
  margin: 0;
  border-collapse: collapse;
  font-size: 13.5px;
}

.api-table th,
.api-table td {
  padding: 9px 12px;
  border: 1px solid var(--vp-c-divider);
  text-align: left;
  vertical-align: top;
}

.api-table thead th {
  background: var(--vp-c-bg-soft);
  font-weight: 600;
  white-space: nowrap;
}

.api-table tbody tr:hover {
  background: var(--vp-c-bg-soft);
}

.api-table__type {
  word-break: break-all;
  white-space: normal;
}

.api-table__yes {
  color: #d54941;
  font-weight: 600;
}

.api-table__no {
  color: var(--vp-c-text-3);
}

.api-table__desc-col {
  min-width: 200px;
}

@media (max-width: 768px) {
  .api-table table {
    display: block;
    overflow-x: auto;
  }
}
</style>
