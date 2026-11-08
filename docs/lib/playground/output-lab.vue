<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue'
import { createPrintStudio } from 'print-studio'
import { buildOutputCase, outputCases } from '../examples/output-cases'
import { downloadBlob, createPreviewController } from '../examples/output'

const studio = createPrintStudio({ storage: false })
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
    .querySelectorAll('.print-page').length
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
    await preview.show(input)
    status.value = '预览已打开'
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
  <main class="output-lab">
    <div class="output-lab__actions">
      <label>
        数据场景
        <select v-model="selected" :disabled="busy" @change="selectCase">
          <option
            v-for="scenario in outputCases"
            :key="scenario.id"
            :value="scenario.id"
          >
            {{ scenario.label }}
          </option>
        </select>
      </label>
      <button :disabled="busy" @click="render">运行 HTML</button>
      <button :disabled="busy" @click="showPreview">打开预览</button>
      <button :disabled="busy" @click="closePreview">关闭预览</button>
      <button :disabled="busy" @click="exportPdf">导出 PDF</button>
    </div>
    <p role="status">
      {{ status }} · 输出页数：
      <span data-testid="page-count">{{ pageCount }}</span>
    </p>
    <label>
      打印数据（JSON）
      <textarea
        v-model="inputText"
        :disabled="busy"
        class="output-lab__input"
      />
    </label>
    <iframe
      v-if="html"
      :srcdoc="html"
      title="HTML 输出结果"
      class="output-lab__result"
      sandbox=""
    />
    <div ref="previewContainer" data-testid="preview-container" />
  </main>
</template>

<style scoped>
.output-lab {
  font: 14px system-ui;
  padding: 12px;
}
.output-lab__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.output-lab__input {
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: 170px;
  margin: 8px 0;
  font-family: monospace;
}
.output-lab__result {
  width: 100%;
  height: 700px;
  border: 1px solid #ddd;
}
</style>
