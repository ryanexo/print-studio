<script setup lang="ts">
import CaseRunner from './case-runner.vue'
import type { RunnerCase } from '../runner'
import { createNoticeHtml } from '../snippets/code-first'

const cases: RunnerCase[] = [
  {
    id: 'notice',
    label: '生成客户通知单',
    async run() {
      const result = await createNoticeHtml()
      return {
        summary: `HTML 已生成；告警 ${result.warnings.length} 条`,
        lines: [
          `HTML 长度：${result.html.length} 字符`,
          `模板 JSON：${result.json.slice(0, 160)}…`,
        ],
        html: result.html,
      }
    },
  },
]
</script>

<template>
  <CaseRunner :cases="cases" />
</template>
