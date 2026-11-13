<script setup lang="ts">
import CaseRunner from './case-runner.vue'
import type { RunnerCase } from '../runner'
import { downloadBlob } from '../snippets/output'
import { createOrderDocument, orderInput } from '../../examples/snippets/order'
import { renderTemplate } from '../snippets/renderer'

async function runRender() {
  const source = createOrderDocument()
  const { html, pdf, skippedTypes } = await renderTemplate(source, orderInput)
  downloadBlob(pdf.blob, 'renderer-demo.pdf')
  return {
    summary: `反序列化与输出完成；PDF 已开始下载`,
    lines: [
      `跳过的未注册元素类型：${skippedTypes.length} 个`,
      `HTML 告警 ${html.warnings.length} 条；PDF 告警 ${pdf.warnings.length} 条`,
    ],
    html: html.html,
  }
}

const cases: RunnerCase[] = [
  { id: 'render', label: '反序列化模板并输出 HTML / PDF', run: runRender },
]
</script>

<template>
  <CaseRunner :cases="cases" />
</template>
