<script setup lang="ts">
import { ref } from 'vue'

import type { RunnerCase, RunnerCaseResult } from './runner'

const props = defineProps<{ cases: RunnerCase[] }>()

const busy = ref(false)
const status = ref('点击案例按钮运行')
const lines = ref<string[]>([])
const html = ref('')

function appendLine(line: string) {
  lines.value = [...lines.value, line]
}

function clearOutput() {
  lines.value = []
  html.value = ''
  status.value = '输出已清空'
}

function normalizeResult(
  result: RunnerCaseResult | string | void,
): RunnerCaseResult {
  if (typeof result === 'string') {
    return { summary: result }
  }
  return result ?? {}
}

async function runCase(kase: RunnerCase) {
  busy.value = true
  status.value = `正在运行：${kase.label}`
  try {
    const result = normalizeResult(await kase.run())
    for (const line of result.lines ?? []) {
      appendLine(line)
    }
    status.value = result.summary ?? `完成：${kase.label}`
    if (result.html) {
      html.value = result.html
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (error instanceof Error && error.stack) {
      console.error(error.stack)
    }
    status.value = `运行失败：${message}`
    appendLine(`✗ ${kase.label}：${message}`)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="case-runner">
    <div class="case-runner__actions">
      <button
        v-for="kase in props.cases"
        :key="kase.id"
        :disabled="busy"
        type="button"
        @click="runCase(kase)"
      >
        {{ kase.label }}
      </button>
      <button :disabled="busy" type="button" @click="clearOutput">
        清空输出
      </button>
    </div>
    <p role="status">{{ status }}</p>
    <pre v-if="lines.length > 0" class="case-runner__log">{{
      lines.join('\n')
    }}</pre>
    <iframe
      v-if="html"
      :srcdoc="html"
      class="case-runner__result"
      sandbox=""
      title="HTML 输出结果"
    />
  </main>
</template>

<style scoped>
.case-runner {
  font: 14px system-ui;
  padding: 12px;
}

.case-runner__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.case-runner__actions button {
  border: 1px solid #d0d3d9;
  border-radius: 6px;
  background: #fff;
  padding: 6px 14px;
  cursor: pointer;
}

.case-runner__actions button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.case-runner__log {
  max-height: 220px;
  overflow: auto;
  border: 1px solid #d0d3d9;
  border-radius: 6px;
  padding: 10px;
  font-family: monospace;
  font-size: 12px;
  white-space: pre-wrap;
}

.case-runner__result {
  width: 100%;
  height: 700px;
  margin-top: 10px;
  border: 1px solid #d0d3d9;
  border-radius: 6px;
}
</style>
