<script setup lang="ts">
/**
 * ApiParams：参数表格。
 * 展示名称、类型、必填、默认值与说明；紧凑但可读，移动端横向滚动。
 */
export interface ApiParamRow {
  /** 默认值；未传显示「—」 */
  default?: string
  /** 说明 */
  description?: string
  /** 参数名称 */
  name: string
  /** 是否必填，默认否 */
  required?: boolean
  /** TypeScript 类型 */
  type?: string
}

const props = defineProps<{
  /** 首列表头；嵌套属性展示时可传「属性」 */
  label?: string
  rows: ApiParamRow[]
}>()
</script>

<template>
  <section class="ps-api-doc ps-api-params">
    <div class="ps-api-doc__heading">
      {{ props.label ?? '参数' }}
    </div>
    <div class="ps-api-doc__table-wrap">
      <table class="ps-api-doc__table">
        <thead>
          <tr>
            <th>{{ props.label ?? '参数' }}</th>
            <th>类型</th>
            <th>必填</th>
            <th>默认值</th>
            <th class="ps-api-params__desc">说明</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in props.rows" :key="row.name">
            <td>
              <code>{{ row.name }}</code>
            </td>
            <td>
              <span
                v-if="row.type"
                class="ps-api-doc__tag ps-api-doc__tag--type"
              >
                {{ row.type }}
              </span>
              <span v-else class="ps-api-params__empty">—</span>
            </td>
            <td>
              <span v-if="row.required" class="ps-api-params__required">
                必填
              </span>
              <span v-else class="ps-api-params__empty">可选</span>
            </td>
            <td>
              <code v-if="row.default">{{ row.default }}</code>
              <span v-else class="ps-api-params__empty">—</span>
            </td>
            <td class="ps-api-params__desc ps-api-doc__desc">
              {{ row.description ?? '' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.ps-api-params__required {
  color: var(--api-required);
  font-weight: 600;
}

.ps-api-params__empty {
  color: var(--api-text-3);
}

.ps-api-params__desc {
  min-width: 160px;
}

.ps-api-doc__tag--type {
  word-break: break-all;
  white-space: normal;
}
</style>
