<script setup lang="ts">
import CaseRunner from './case-runner.vue'
import type { RunnerCase } from '../runner'
import { editPages, editSelection } from '../snippets/lifecycle'

function runPages() {
  const studio = editPages()
  try {
    return {
      summary: '页面与元素操作完成',
      lines: [
        `页面数：${studio.page.list.length}`,
        `元素数：${studio.page.list[0]?.elements.list.length ?? 0}`,
        `模板 JSON：${studio.export.json().length} 字符`,
      ],
    }
  } finally {
    studio.dispose()
  }
}

function runSelection() {
  const { studio, selected } = editSelection()
  try {
    return {
      summary: '选区与批量排版完成',
      lines: [`对齐与分布后的选中元素：${selected.ids.length} 个`],
    }
  } finally {
    studio.dispose()
  }
}

const cases: RunnerCase[] = [
  { id: 'pages', label: '页面与元素操作', run: runPages },
  { id: 'selection', label: '选区与批量排版', run: runSelection },
]
</script>

<template>
  <CaseRunner :cases="cases" />
</template>
