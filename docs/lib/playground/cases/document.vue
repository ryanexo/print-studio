<script setup lang="ts">
import { onScopeDispose } from 'vue'
import { createPrintStudio } from '@printstack/print-studio'

import CaseRunner from './case-runner.vue'
import type { RunnerCase } from '../runner'
import {
  addBoundElements,
  configureDataSources,
  renderSampleAndReal,
} from '../snippets/data-binding'

const storageKey = 'print-demo:document'
const studio = createPrintStudio({
  storage: {
    get() {
      return localStorage.getItem(storageKey)
    },
    set(json) {
      localStorage.setItem(storageKey, json)
    },
  },
  async onSave(document) {
    localStorage.setItem(storageKey, JSON.stringify(document))
  },
})
configureDataSources(studio)
addBoundElements(studio)

const cases: RunnerCase[] = [
  {
    id: 'sources',
    label: '查看已配置数据源',
    run() {
      const sources = studio.dataSource.list
      return {
        summary: `共 ${sources.length} 个数据源`,
        lines: sources.map(
          (source) => `${source.key}（${source.label}）：${source.schema.length} 个字段`,
        ),
      }
    },
  },
  {
    id: 'sample',
    label: '使用示例数据输出',
    async run() {
      const { sample } = await renderSampleAndReal(studio)
      return {
        summary: `示例数据输出完成；告警 ${sample.warnings.length} 条`,
        html: sample.html,
      }
    },
  },
  {
    id: 'real',
    label: '使用真实数据输出',
    async run() {
      const { real } = await renderSampleAndReal(studio)
      return {
        summary: `真实数据输出完成；告警 ${real.warnings.length} 条`,
        html: real.html,
      }
    },
  },
  {
    id: 'save',
    label: '保存并重新加载模板',
    async run() {
      await studio.document.save()
      const json = localStorage.getItem(storageKey)
      studio.document.create()
      if (json) {
        studio.document.loadJson(json)
      }
      return {
        summary: '已保存并重新加载',
        lines: [
          `模板 JSON：${json?.length ?? 0} 字符`,
          `恢复后页面：${studio.page.list.length} 个`,
        ],
      }
    },
  },
]

onScopeDispose(() => studio.dispose())
</script>

<template>
  <CaseRunner :cases="cases" />
</template>
