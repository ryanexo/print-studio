<script setup lang="ts">
import { createDesigner } from '@printstack/print-studio'

import CaseRunner from './case-runner.vue'
import type { RunnerCase } from '../runner'

const cases: RunnerCase[] = [
  {
    id: 'table-fill',
    label: '出入库单固定行数补空行',
    async run() {
      const studio = createDesigner({ storage: false })
      try {
        studio.document.create() // 从空白文档开始搭建
        const page = studio.page.active
        page.update({
          name: '出库单',
          width: 210,
          height: 297,
          margins: { top: 20, right: 10, bottom: 15, left: 10 },
        })
        page.elements.add({
          type: 'text',
          x: 10,
          y: 22,
          width: 190,
          height: 10,
          props: {
            content: { format: 'plain', value: '出库单' },
            fontSize: 16,
            fontWeight: '700',
            textAlign: 'center',
          },
        })
        page.elements.add({
          type: 'text',
          x: 10,
          y: 36,
          width: 190,
          height: 8,
          props: {
            content: {
              format: 'plain',
              value: '单号：CK-2026-0118    日期：2026-01-18',
            },
          },
        })
        // fillEmptyRows: true → 不足 rowsPerPage 时自动补空白行，保持单据版式稳定
        page.elements.add({
          type: 'table',
          x: 10,
          y: 48,
          width: 190,
          bindings: { rows: 'items' },
          props: {
            columns: [
              { title: '序号', bind: '$index', width: 1, align: 'center' },
              { title: '品名', bind: 'name', width: 4, align: 'left' },
              { title: '规格', bind: 'spec', width: 2, align: 'left' },
              { title: '数量', bind: 'quantity', width: 1, align: 'right' },
              { title: '出库人', bind: 'operator', width: 2, align: 'left' },
            ],
            rows: [],
            fontSize: 10,
            minRowHeightMm: 7,
            heightMode: 'auto',
            pagination: {
              crossPage: false,
              rowsPerPage: 12,
              fillEmptyRows: true,
              positionMode: 'fixed',
            },
          },
        })
        const input = {
          items: [
            {
              name: '热敏纸 80mm',
              spec: '80×60',
              quantity: 20,
              operator: '李明',
            },
            { name: '碳带', spec: '110×300', quantity: 5, operator: '李明' },
            { name: '扫描枪', spec: 'HD-6621', quantity: 2, operator: '王强' },
          ],
        }
        const result = await studio.toHTML(input)
        return {
          summary: `不足 12 行的数据自动补齐空白行；告警 ${result.warnings.length} 条`,
          html: result.html,
        }
      } finally {
        studio.dispose()
      }
    },
  },
]
</script>

<template>
  <CaseRunner :cases="cases" />
</template>
