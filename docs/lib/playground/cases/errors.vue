<script setup lang="ts">
import { createErrorRuntime, createDesigner } from '@printstack/print-studio'
import { DesignerException } from '@printstack/print-studio/core'

import CaseRunner from './case-runner.vue'
import type { RunnerCase } from '../runner'

function createErrorWorkspace(
  reported: string[],
  onUserMessage: (message: string) => void,
) {
  const errors = createErrorRuntime({
    report(event) {
      const message =
        event.error instanceof Error ? event.error.message : String(event.error)
      reported.push(`${event.context.source} ← ${message}`)
    },
  })
  const removeRule = errors.addRule(
    {
      match() {
        return true
      },
      handle(event) {
        onUserMessage(
          event.error instanceof DesignerException
            ? event.error.userMessage
            : '操作失败，请重试或联系管理员',
        )
        return { handled: true }
      },
    },
    { prepend: true },
  )
  const studio = createDesigner({ errors, storage: false })
  return { studio, errors, removeRule }
}

async function runErrorRule() {
  const reported: string[] = []
  let userMessage = ''
  const { studio, errors, removeRule } = createErrorWorkspace(
    reported,
    (message) => {
      userMessage = message
    },
  )
  try {
    try {
      studio.document.loadJson('{invalid json')
    } catch (error) {
      await errors.capture(error, { source: 'business.import' })
    }
    return {
      summary: '领域异常已转换为用户提示并记录',
      lines: [
        `页面展示：${userMessage}`,
        '导入未完成，允许用户重新选择文件',
        `记录回调：${reported.join('；') || '无'}`,
      ],
    }
  } finally {
    removeRule()
    studio.dispose()
  }
}

async function runWarnings() {
  const studio = createDesigner({ storage: false })
  try {
    const page = studio.page.active
    const notice = page.elements.add({
      type: 'text',
      x: 20,
      y: 20,
      width: 120,
      height: 12,
    })
    page.elements.updateProps(notice, {
      content: { format: 'plain', value: '您好，{{ customer.name }}' },
    })
    const result = await studio.toHTML({})
    return {
      summary: `输出仍返回结果；告警 ${result.warnings.length} 条`,
      lines: [
        ...result.warnings.map((warning) => `⚠ ${warning}`),
        '仅以 Promise 成功判断输出完整会漏掉以上提示',
      ],
      html: result.html,
    }
  } finally {
    studio.dispose()
  }
}

const cases: RunnerCase[] = [
  { id: 'rule', label: '统一错误提示与记录', run: runErrorRule },
  { id: 'warnings', label: '输出告警不等于异常', run: runWarnings },
]
</script>

<template>
  <CaseRunner :cases="cases" />
</template>
