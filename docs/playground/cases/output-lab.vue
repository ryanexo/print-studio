<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue'
import { createDesigner } from '@printstack/print-studio'

import { buildOutputCase, outputCases } from '../snippets/output-cases'
import { createPreviewController, downloadBlob } from '../snippets/output'

const studio = createDesigner({ storage: false })
const selected = ref('empty')
const inputText = ref(JSON.stringify(outputCases[0].input, null, 2))
const html = ref('')
const busy = ref(false)
const status = ref('选择数据后点击运行')
const previewContainer = ref<HTMLElement>()
const pageCount = computed(() => {
  if (!html.value) {
    return 0
  }
  return new DOMParser()
    .parseFromString(html.value, 'text/html')
    .querySelectorAll('[data-print-page]').length
})
let preview: ReturnType<typeof createPreviewController> | undefined

buildOutputCase(studio)

function selectCase() {
  const scenario = outputCases.find(
    (candidate) => candidate.id === selected.value,
  )
  if (scenario) {
    inputText.value = JSON.stringify(scenario.input, null, 2)
  }
}

function readInput(): Record<string, unknown> | undefined {
  let input: unknown
  try {
    input = JSON.parse(inputText.value)
  } catch {
    status.value = '请输入合法 JSON'
    return undefined
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    status.value = '打印数据必须是 JSON 对象'
    return undefined
  }
  return input as Record<string, unknown>
}

async function runTask(
  operation: (input: Record<string, unknown>) => Promise<void>,
) {
  const input = readInput()
  if (!input) {
    return
  }
  busy.value = true
  try {
    await document.fonts.ready
    await operation(input)
  } catch (error) {
    status.value = error instanceof Error ? error.message : String(error)
    await studio.errors.capture(error, { source: 'docs.outputLab' })
  } finally {
    busy.value = false
  }
}

async function render() {
  await runTask(async (input) => {
    const result = await studio.toHTML(input)
    html.value = result.html
    status.value = `运行完成；告警 ${result.warnings.length} 条`
  })
}

async function exportPdf() {
  await runTask(async (input) => {
    const result = await studio.toPDF(input)
    downloadBlob(result.blob, 'output-case.pdf')
    status.value = `PDF 已生成；告警 ${result.warnings.length} 条`
  })
}

async function showPreview() {
  await runTask(async (input) => {
    if (!previewContainer.value) {
      return
    }
    preview ??= createPreviewController(studio, previewContainer.value)
    await preview.show(input, 'iframe')
    status.value = '预览已打开'
  })
}

async function showDesignerPreview() {
  await runTask(async (input) => {
    if (!previewContainer.value) {
      return
    }
    preview ??= createPreviewController(studio, previewContainer.value)
    await preview.show(input, 'designer')
    status.value = '完整打印预览已打开'
  })
}

function closePreview() {
  preview?.close()
  status.value = '预览已关闭'
}

onScopeDispose(() => {
  preview?.close()
  studio.dispose()
})
</script>

<template>
  <main class="ps-output-lab ps-pg-page">
    <div class="ps-pg-toolbar">
      <label class="ps-pg-field">
        数据场景
        <select
          v-model="selected"
          class="ps-pg-select"
          :disabled="busy"
          @change="selectCase"
        >
          <option
            v-for="scenario in outputCases"
            :key="scenario.id"
            :value="scenario.id"
          >
            {{ scenario.label }}
          </option>
        </select>
      </label>
      <span class="ps-pg-toolbar__spacer" />
      <button
        class="ps-pg-button ps-pg-button--primary"
        :disabled="busy"
        type="button"
        @click="render"
      >
        运行 HTML
      </button>
      <button
        class="ps-pg-button"
        :disabled="busy"
        type="button"
        @click="showPreview"
      >
        打开 iframe 预览
      </button>
      <button
        class="ps-pg-button"
        :disabled="busy"
        type="button"
        @click="showDesignerPreview"
      >
        打开完整打印预览
      </button>
      <button
        class="ps-pg-button"
        :disabled="busy"
        type="button"
        @click="closePreview"
      >
        关闭预览
      </button>
      <button
        class="ps-pg-button"
        :disabled="busy"
        type="button"
        @click="exportPdf"
      >
        导出 PDF
      </button>
    </div>
    <p class="ps-pg-status" role="status">
      <span class="ps-pg-status__dot" />
      {{ status }} · 输出页数：
      <span data-testid="page-count">{{ pageCount }}</span>
    </p>
    <label class="ps-pg-field ps-output-lab__editor-label">
      打印数据（JSON）
      <textarea
        v-model="inputText"
        class="ps-pg-textarea ps-output-lab__input"
        :disabled="busy"
        spellcheck="false"
      />
    </label>
    <section class="ps-output-lab__result">
      <iframe
        v-if="html"
        :srcdoc="html"
        class="ps-output-lab__frame"
        sandbox=""
        title="HTML 输出结果"
      />
      <p v-else class="ps-output-lab__placeholder">
        选择数据场景并运行，在此查看输出结果
      </p>
    </section>
    <div ref="previewContainer" data-testid="preview-container" />
  </main>
</template>

<style scoped>
.ps-output-lab__editor-label {
  flex: none;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
}

.ps-output-lab__input {
  width: 100%;
  height: 140px;
}

.ps-output-lab__result {
  position: relative;
  flex: 1 1 0;
  min-height: 120px;
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  background: #fff;
  overflow: hidden;
}

.ps-output-lab__frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}

.ps-output-lab__placeholder {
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

.ps-output-lab > [data-testid='preview-container'] {
  position: relative;
  flex: 1 1 0;
  min-height: 360px;
  margin-top: 12px;
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  overflow: hidden;
}
</style>
