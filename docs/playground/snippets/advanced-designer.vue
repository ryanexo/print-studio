<script setup lang="ts">
import type { ElementNode } from '@printstack/print-studio/core'

import { PrintDesigner, useDesigner } from '@printstack/print-studio/vue'
import { h, ref } from 'vue'

import { businessPanelPlugin } from './business-panel'
import { downloadBlob } from './output'
import { paginatedBands } from './paginated-bands'

const status = ref('选中色带，在属性面板调整数量与配色')
const html = ref('')
const studio = useDesigner({
  elements: [
    {
      ...paginatedBands,
      previewComponent: (props: { node: ElementNode }) =>
        h('div', {
          style: {
            background:
              props.node.props.tone === 'green' ? '#167349' : '#164b85',
            height: '100%',
            width: '100%',
          },
        }),
    },
  ],
  storage: false,
})
const plugins = [businessPanelPlugin]
studio.document.create() // 从空白文档开始搭建（默认打开的欢迎模板仅用于设计器试用）
const page = studio.page.active
studio.template.detach(page)
page.update({
  height: 120,
  margins: { bottom: 10, left: 10, right: 10, top: 10 },
  width: 100,
})
const bands = page.elements.add({ type: paginatedBands.type, x: 10, y: 20 })
studio.selection.set([bands])

async function exportPdf() {
  try {
    const result = await studio.toPDF({})
    downloadBlob(result.blob, 'bands.pdf')
    status.value = `PDF 已生成；告警 ${result.warnings.length} 条`
  } catch (error) {
    await studio.errors.capture(error, { source: 'docs.bands' })
  }
}

async function renderHtml() {
  try {
    const result = await studio.toHTML({})
    html.value = result.html
    status.value = 'HTML 已生成'
  } catch (error) {
    await studio.errors.capture(error, { source: 'docs.bands' })
  }
}
</script>

<template>
  <main class="ps-advanced-demo">
    <div class="ps-advanced-demo__actions">
      <button class="ps-advanced-demo__button" type="button" @click="exportPdf">
        导出色带 PDF
      </button>
      <button
        class="ps-advanced-demo__button ps-advanced-demo__button--primary"
        type="button"
        @click="renderHtml"
      >
        运行色带 HTML
      </button>
      <span class="ps-advanced-demo__status" role="status">{{ status }}</span>
    </div>
    <PrintDesigner :studio="studio" :plugins="plugins" />
    <iframe
      v-if="html"
      :srcdoc="html"
      title="色带 HTML 输出"
      class="ps-advanced-demo__result"
      sandbox=""
    ></iframe>
  </main>
</template>

<style scoped>
.ps-advanced-demo {
  box-sizing: border-box;
  height: 90vh;
  min-width: 800px;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 10px;
  padding: 12px;
  background: #f6f7f9;
  border: 1px solid #e2e5ea;
  border-radius: 10px;
  font:
    500 13px/1.5 'Segoe UI',
    'PingFang SC',
    'Microsoft YaHei',
    -apple-system,
    system-ui,
    sans-serif;
}

.ps-advanced-demo__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ps-advanced-demo__button {
  height: 30px;
  padding: 0 14px;
  background: #fff;
  border: 1px solid #c9cfd8;
  border-radius: 6px;
  color: #1f2329;
  font: inherit;
  cursor: pointer;
  transition:
    border-color 0.15s,
    color 0.15s,
    background-color 0.15s;
}

.ps-advanced-demo__button:hover:not(:disabled) {
  border-color: #1473e6;
  color: #1473e6;
}

.ps-advanced-demo__button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ps-advanced-demo__button--primary {
  background: #1473e6;
  border-color: transparent;
  color: #fff;
}

.ps-advanced-demo__button--primary:hover:not(:disabled) {
  background: #3b86ea;
  color: #fff;
}

.ps-advanced-demo__status {
  margin-left: auto;
  color: #646a73;
  font-weight: 400;
}

.ps-advanced-demo__result {
  width: 100%;
  height: 240px;
  border: 1px solid #e2e5ea;
  border-radius: 8px;
  background: #fff;
}
</style>
