<script setup lang="ts">
import { createPrintStudio } from '@printstack/print-studio'

import CaseRunner from './case-runner.vue'
import type { RunnerCase } from '../runner'
import {
  buildProductLabels,
  productLabelInput,
  renderProductLabels,
} from '../../examples/snippets/product-label'

async function runBuild() {
  const studio = createPrintStudio({ storage: false })
  try {
    buildProductLabels(studio)
    return {
      summary: `商品标签模板搭建完成；告警检查见渲染步骤`,
      lines: [
        `页面 ${studio.page.list.length} 个；数据源 ${studio.dataSource.list.length} 个`,
        `循环区块 ${studio.repeatGroup.list.length} 个`,
        `示例数据 ${productLabelInput.items.length} 条`,
      ],
    }
  } finally {
    studio.dispose()
  }
}

async function runRender() {
  const html = await renderProductLabels()
  return {
    summary: '商品标签 HTML 输出完成',
    html,
  }
}

const cases: RunnerCase[] = [
  { id: 'build', label: '搭建商品标签模板', run: runBuild },
  { id: 'render', label: '渲染商品标签', run: runRender },
]
</script>

<template>
  <CaseRunner :cases="cases" />
</template>
