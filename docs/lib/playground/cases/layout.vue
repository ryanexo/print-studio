<script setup lang="ts">
import CaseRunner from './case-runner.vue'
import type { RunnerCase } from '../runner'
import {
  createBooklet,
  createLabelsWithFollowChain,
} from '../snippets/layout'

const labelInput = {
  batch: { number: 'B2026-001' },
  items: Array.from({ length: 7 }, (_, index) => {
    return {
      name: `标签商品 ${index + 1}`,
      price: (index + 1) * 12.5,
      url: 'https://example.com/label',
    }
  }),
}

async function runBooklet() {
  const { studio, base, booklet } = createBooklet()
  try {
    const result = await studio.toHTML({})
    const names = studio.template.list
      .map((handle) => handle.data?.name)
      .filter((name) => typeof name === 'string')
    return {
      summary: `已创建「${booklet.data?.name ?? ''}」并应用到 2 个页面`,
      lines: [
        `模板列表：${names.join('、')}`,
        `基础模板：${base.data?.name ?? ''}（双面继承）`,
        `告警 ${result.warnings.length} 条`,
      ],
      html: result.html,
    }
  } finally {
    studio.dispose()
  }
}

async function runLabels() {
  const { studio, repeat, summary } = createLabelsWithFollowChain()
  try {
    const result = await studio.toHTML(labelInput)
    return {
      summary: `标签网格（${repeat.data?.columns} 列）与跟随链输出完成`,
      lines: [
        `循环区块：${repeat.data?.name ?? ''}；跟随区块：${summary.data?.name ?? ''}`,
        `告警 ${result.warnings.length} 条`,
      ],
      html: result.html,
    }
  } finally {
    studio.dispose()
  }
}

const cases: RunnerCase[] = [
  { id: 'booklet', label: '页面模板与奇偶页', run: runBooklet },
  { id: 'labels', label: '循环标签与跟随链', run: runLabels },
]
</script>

<template>
  <CaseRunner :cases="cases" />
</template>
