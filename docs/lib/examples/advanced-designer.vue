<script setup lang="ts">
import { h, ref } from 'vue'
import { PrintDesigner, usePrintStudio } from 'print-studio/vue'
import type { ElementNode } from 'print-studio/core'
import 'print-studio/style.css'
import { paginatedBands } from './paginated-bands'
import { businessPanelPlugin } from './business-panel'
import { downloadBlob } from './output'

const status = ref('选中色带，在属性面板调整数量与配色')
const html = ref('')
const studio = usePrintStudio({
  storage: false,
  elements: [
    {
      ...paginatedBands,
      previewComponent: (props: { node: ElementNode }) =>
        h('div', {
          style: {
            width: '100%',
            height: '100%',
            background:
              props.node.props.tone === 'green' ? '#167349' : '#164b85',
          },
        }),
    },
  ],
})
const plugins = [businessPanelPlugin]
const page = studio.page.active ?? studio.page.create()
studio.template.detach(page)
page.update({
  width: 100,
  height: 120,
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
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
  <main class="advanced-demo">
    <div class="advanced-demo__actions">
      <button @click="exportPdf">导出色带 PDF</button>
      <button @click="renderHtml">运行色带 HTML</button>
      <span role="status">{{ status }}</span>
    </div>
    <PrintDesigner :studio="studio" :plugins="plugins" />
  </main>
  <iframe
    v-if="html"
    :srcdoc="html"
    title="色带 HTML 输出"
    class="advanced-demo__result"
    sandbox=""
  />
</template>

<style scoped>
.advanced-demo {
  height: 90vh;
  min-width: 800px;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
}
.advanced-demo__actions {
  padding: 12px;
  display: flex;
  gap: 12px;
}
.advanced-demo__result {
  width: 100%;
  height: 600px;
}
</style>
