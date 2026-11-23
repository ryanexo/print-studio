<script setup lang="ts">
import { onScopeDispose, ref } from 'vue'
import { PrintDesigner, useDesigner } from '@printstack/print-studio/vue'

import { alignLeftPlugin, brandBlock } from '../snippets/customization'

const status = ref(
  '选中元素后，通过「编辑」菜单或 Ctrl+Shift+L 执行业务向左对齐',
)
const html = ref('')
const busy = ref(false)
const studio = useDesigner({
  storage: false,
  elements: [brandBlock],
})
const plugins = [alignLeftPlugin]
const page = studio.page.active

page.elements.add({ type: 'text', x: 20, y: 24, width: 120, height: 12 })
page.elements.add({ type: brandBlock.type, x: 20, y: 60 })

function addBrandBlock() {
  page.elements.add({ type: brandBlock.type, x: 30, y: 90 })
  status.value = '已添加品牌色块；可选中后用菜单命令对齐'
}

function addText() {
  page.elements.add({ type: 'text', x: 30, y: 40, width: 120, height: 12 })
  status.value = '已添加文本元素'
}

async function renderHtml() {
  busy.value = true
  try {
    const result = await studio.toHTML({})
    html.value = result.html
    status.value = `HTML 已生成；告警 ${result.warnings.length} 条`
  } catch (error) {
    status.value = error instanceof Error ? error.message : String(error)
    await studio.errors.capture(error, { source: 'docs.customization' })
  } finally {
    busy.value = false
  }
}

onScopeDispose(() => studio.dispose())
</script>

<template>
  <main class="ps-customization-demo ps-pg-page">
    <div class="ps-pg-toolbar">
      <button class="ps-pg-button" type="button" @click="addBrandBlock">
        添加品牌色块
      </button>
      <button class="ps-pg-button" type="button" @click="addText">
        添加文本
      </button>
      <span class="ps-pg-toolbar__spacer" />
      <button
        class="ps-pg-button ps-pg-button--primary"
        :disabled="busy"
        type="button"
        @click="renderHtml"
      >
        输出 HTML
      </button>
    </div>
    <p class="ps-pg-status" role="status">
      <span class="ps-pg-status__dot" />
      {{ status }}
    </p>
    <div class="ps-pg-designer-frame ps-customization-demo__designer">
      <PrintDesigner :studio="studio" :plugins="plugins" />
    </div>
    <section v-if="html" class="ps-customization-demo__result">
      <iframe
        :srcdoc="html"
        class="ps-customization-demo__frame"
        sandbox=""
        title="自定义元素 HTML 输出"
      />
    </section>
  </main>
</template>

<style scoped>
.ps-customization-demo__result {
  flex: none;
  height: 240px;
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  background: #fff;
  overflow: hidden;
}

.ps-customization-demo__frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}
</style>
