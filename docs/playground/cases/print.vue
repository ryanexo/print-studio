<script setup lang="ts">
import { onScopeDispose, ref } from 'vue'
import { createDesigner } from '@printstack/print-studio'

import { buildOrder, orderInput } from '../../examples/snippets/order'

const studio = createDesigner({ storage: false })
buildOrder(studio)

const status = ref('点击按钮调起浏览器打印对话框')
const busy = ref(false)

async function runPrint() {
  busy.value = true
  status.value = '正在调起打印对话框…'
  try {
    await document.fonts.ready
    const { warnings } = await studio.print(orderInput, { target: 'browser' })
    status.value = `打印任务已提交（resolve）；告警 ${warnings.length} 条。是否出纸由浏览器打印对话框决定`
  } catch (error) {
    status.value = error instanceof Error ? error.message : String(error)
    await studio.errors.capture(error, { source: 'docs.printCase' })
  } finally {
    busy.value = false
  }
}

onScopeDispose(() => studio.dispose())
</script>

<template>
  <main class="ps-print-case ps-pg-page">
    <div class="ps-pg-toolbar">
      <button
        class="ps-pg-button ps-pg-button--primary"
        :disabled="busy"
        type="button"
        @click="runPrint"
      >
        调起浏览器打印对话框
      </button>
    </div>
    <p class="ps-pg-status" role="status">
      <span class="ps-pg-status__dot" />
      {{ status }}
    </p>
    <p class="ps-print-case__note">
      打印对话框由浏览器提供：print() resolve
      只代表任务已提交，用户确认与设备出纸 API
      无法感知。打印前的效果确认请使用打印预览。
    </p>
  </main>
</template>

<style scoped>
.ps-print-case__note {
  margin: 0;
  padding: 10px 14px;
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  background: var(--pg-bg-raised);
  color: var(--pg-text-secondary);
  font-size: 12px;
}
</style>
