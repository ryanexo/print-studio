<script setup lang="ts">
import { ref } from 'vue'

import type { RunnerCase, RunnerCaseResult } from '../runner'

const props = defineProps<{ cases: RunnerCase[] }>()

const busy = ref(false)
const status = ref('点击案例按钮运行')
const statusTone = ref<'idle' | 'success' | 'error' | 'busy'>('idle')
const lines = ref<string[]>([])
const html = ref('')

function setStatus(
  message: string,
  tone: 'idle' | 'success' | 'error' | 'busy' = 'idle',
) {
  status.value = message
  statusTone.value = tone
}

function appendLine(line: string) {
  lines.value = [...lines.value, line]
}

function clearOutput() {
  lines.value = []
  html.value = ''
  setStatus('输出已清空')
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
  setStatus(`正在运行：${kase.label}`, 'busy')
  try {
    const result = normalizeResult(await kase.run())
    for (const line of result.lines ?? []) {
      appendLine(line)
    }
    setStatus(result.summary ?? `完成：${kase.label}`, 'success')
    if (result.html) {
      html.value = result.html
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (error instanceof Error && error.stack) {
      console.error(error.stack)
    }
    setStatus(`运行失败：${message}`, 'error')
    appendLine(`✗ ${kase.label}：${message}`)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="ps-case-runner ps-pg-page">
    <div class="ps-pg-toolbar">
      <button
        v-for="kase in props.cases"
        :key="kase.id"
        class="ps-pg-button"
        :disabled="busy"
        type="button"
        @click="runCase(kase)"
      >
        {{ kase.label }}
      </button>
      <span class="ps-pg-toolbar__spacer" />
      <button
        class="ps-pg-button ps-pg-button--ghost"
        :disabled="busy"
        type="button"
        @click="clearOutput"
      >
        清空输出
      </button>
    </div>
    <p
      class="ps-pg-status"
      :class="`ps-pg-status--${statusTone}`"
      role="status"
    >
      <span class="ps-pg-status__dot" />
      {{ status }}
    </p>
    <pre v-if="lines.length > 0" class="ps-pg-log">{{ lines.join('\n') }}</pre>
    <section class="ps-case-runner__result">
      <iframe
        v-if="html"
        :srcdoc="html"
        class="ps-case-runner__frame"
        sandbox=""
        title="HTML 输出结果"
      />
      <p v-else class="ps-case-runner__placeholder">
        运行案例后在此查看输出结果
      </p>
    </section>
  </main>
</template>

<style scoped>
.ps-case-runner__result {
  position: relative;
  flex: 1 1 0;
  min-height: 120px;
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  background: #fff;
  overflow: hidden;
}

.ps-case-runner__frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}

.ps-case-runner__placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0;
  color: var(--pg-text-tertiary);
  background: var(--pg-bg-raised);
  font-size: 13px;
}
</style>
