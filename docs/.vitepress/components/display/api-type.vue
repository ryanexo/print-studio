<script setup lang="ts">
import { computed } from 'vue'

import { highlightTs } from './api-highlight'

/**
 * ApiType：类型定义展示。
 * 支持成员属性表格（含嵌套属性）与原始类型代码两种形态。
 */
export interface ApiTypeMember {
  /** 说明 */
  description?: string
  /** 成员或属性名称 */
  name: string
  /** 是否必填，默认否 */
  required?: boolean
  /** TypeScript 类型 */
  type?: string
}

const props = defineProps<{
  /** 原始类型定义代码；提供时渲染为代码形态 */
  code?: string
  /** 类型来源，如打印文档 / 元素节点 */
  from?: string
  /** 类型成员；提供时渲染为表格形态 */
  members?: ApiTypeMember[]
  /** 类型名称，显示在标题栏 */
  name: string
}>()

const html = computed(() => (props.code ? highlightTs(props.code) : ''))
</script>

<template>
  <section class="ps-api-doc ps-api-type">
    <div class="ps-api-doc__heading">
      类型
      <code class="ps-api-type__name">{{ props.name }}</code>
      <span v-if="props.from" class="ps-api-type__from">{{ props.from }}</span>
    </div>

    <pre v-if="html" class="ps-api-doc__code" v-html="html"></pre>

    <div v-else-if="props.members?.length" class="ps-api-doc__table-wrap">
      <table class="ps-api-doc__table">
        <thead>
          <tr>
            <th>属性</th>
            <th>类型</th>
            <th>必填</th>
            <th class="ps-api-type__desc">说明</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="member in props.members" :key="member.name">
            <td>
              <code>{{ member.name }}</code>
            </td>
            <td>
              <span
                v-if="member.type"
                class="ps-api-doc__tag ps-api-doc__tag--type"
              >
                {{ member.type }}
              </span>
              <span v-else class="ps-api-type__empty">—</span>
            </td>
            <td>
              <span v-if="member.required" class="ps-api-type__required">
                必填
              </span>
              <span v-else class="ps-api-type__empty">可选</span>
            </td>
            <td class="ps-api-type__desc ps-api-doc__desc">
              {{ member.description ?? '' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.ps-api-type__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--api-text-1);
}

.ps-api-type__from {
  color: var(--api-text-3);
  font-size: 12px;
  letter-spacing: 0;
  text-transform: none;
}

.ps-api-type__required {
  color: var(--api-required);
  font-weight: 600;
}

.ps-api-type__empty {
  color: var(--api-text-3);
}

.ps-api-type__desc {
  min-width: 200px;
}

.ps-api-doc__tag--type {
  word-break: break-all;
  white-space: normal;
}
</style>
