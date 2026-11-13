<script setup lang="ts">
import CaseRunner from './case-runner.vue'
import type { RunnerCase } from '../runner'
import {
  downloadBlobs,
  exportShippingLabelsBatch,
} from '../../examples/snippets/batch-pdf'

const recipients = [
  {
    name: '张女士',
    phone: '13800000000',
    address: '上海市浦东新区世纪大道 100 号',
    trackingNo: 'SF102600118',
  },
  {
    name: '李先生',
    phone: '13900000000',
    address: '杭州市西湖区文一西路 96 号',
    trackingNo: 'SF102600119',
  },
  {
    name: '王先生',
    phone: '13700000000',
    address: '深圳市南山区科技园南区 8 栋',
    trackingNo: 'SF102600120',
  },
]

async function runExport() {
  const results = await exportShippingLabelsBatch(recipients)
  return {
    summary: `批量导出完成；共 ${results.length} 份 PDF`,
    lines: results.map(
      ({ file, result }) =>
        `${file}：${result.blob.size} 字节，告警 ${result.warnings.length} 条`,
    ),
  }
}

async function runDownload() {
  const results = await exportShippingLabelsBatch(recipients)
  downloadBlobs(results)
  return {
    summary: `已生成 ${results.length} 份 PDF 并开始下载`,
  }
}

const cases: RunnerCase[] = [
  { id: 'export', label: '批量生成快递面单 PDF', run: runExport },
  { id: 'download', label: '生成并下载全部 PDF', run: runDownload },
]
</script>

<template>
  <CaseRunner :cases="cases" />
</template>
