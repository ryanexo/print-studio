<script setup lang="ts">
import { onScopeDispose } from 'vue'
import { createPrintStudio } from '@printstack/print-studio'

import CaseRunner from './case-runner.vue'
import type { RunnerCase } from '../runner'
import {
  buildElementShowcase,
  renderShowcase,
  showcaseInput,
} from '../snippets/elements'

const studio = createPrintStudio({ storage: false })
const showcase = buildElementShowcase(studio)

const cases: RunnerCase[] = [
  {
    id: 'render',
    label: '注入数据输出 HTML',
    async run() {
      const result = await renderShowcase(studio)
      return {
        summary: `输出完成；告警 ${result.warnings.length} 条`,
        html: result.html,
      }
    },
  },
  {
    id: 'json',
    label: '导出模板 JSON',
    run() {
      const json = studio.export.json()
      return {
        summary: `模板 JSON 已导出`,
        lines: [`元素数：${showcase.page.elements.list.length} 个`, json],
      }
    },
  },
]

onScopeDispose(() => studio.dispose())
</script>

<template>
  <CaseRunner :cases="cases" />
</template>
