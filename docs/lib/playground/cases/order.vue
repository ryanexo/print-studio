<script setup lang="ts">
import { createDesigner } from '@printstack/print-studio'

import CaseRunner from './case-runner.vue'
import type { RunnerCase } from '../runner'
import { downloadBlob } from '../snippets/output'
import {
  buildOrder,
  orderInput,
  renderOrder,
} from '../../examples/snippets/order'

async function runBuild() {
  const studio = createDesigner({ storage: false })
  try {
    buildOrder(studio)
    const result = await studio.toHTML(orderInput)
    return {
      summary: `订单文档输出完成；告警 ${result.warnings.length} 条`,
      lines: [
        `页面 ${studio.page.list.length} 个；数据源 ${studio.dataSource.list.length} 个`,
        `循环区块 ${studio.repeatGroup.list.length} 个；跟随区块 ${studio.followBlock.list.length} 个`,
      ],
      html: result.html,
    }
  } finally {
    studio.dispose()
  }
}

async function runRender() {
  const { html, pdf } = await renderOrder()
  downloadBlob(pdf.blob, 'order-demo.pdf')
  return {
    summary: `HTML 告警 ${html.warnings.length} 条；PDF 已开始下载`,
    html: html.html,
  }
}

const cases: RunnerCase[] = [
  { id: 'build', label: '搭建订单文档并输出', run: runBuild },
  { id: 'render', label: '一键渲染完整订单', run: runRender },
]
</script>

<template>
  <CaseRunner :cases="cases" />
</template>
