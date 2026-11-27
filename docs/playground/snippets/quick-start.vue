<script setup lang="ts">
import { PrintDesigner, useDesigner } from '@printstack/print-studio/vue'
import { computed, ref } from 'vue'

const storageKey = 'print-studio:notice'
const status = ref('可以编辑、保存或预览')
const busy = ref(false)
// 未传 initialDocument：默认打开内置欢迎模板（自洽、可直接试用）
const studio = useDesigner({
  async onSave(document) {
    localStorage.setItem(storageKey, JSON.stringify(document))
  },
  storage: false,
})
const dirty = computed(() => studio.document.dirty)

async function runTask(operation: () => Promise<void> | void) {
  busy.value = true
  try {
    await operation()
  } catch (error) {
    status.value = '操作失败，请重试'
    await studio.errors.capture(error, { source: 'demo.task' })
  } finally {
    busy.value = false
  }
}

async function save() {
  await runTask(async () => {
    await studio.document.save()
    status.value = '模板已保存'
  })
}

async function restore() {
  await runTask(() => {
    const json = localStorage.getItem(storageKey)
    if (!json) {
      status.value = '请先保存一份模板'
      return
    }
    studio.document.loadJson(json)
    status.value = '模板已恢复'
  })
}

async function preview() {
  await runTask(async () => {
    const result = await studio.preview()
    status.value = `预览已打开，告警 ${result.warnings.length} 条`
  })
}

async function print() {
  await runTask(async () => {
    const result = await studio.print(undefined, { target: 'browser' })
    status.value = `已调用浏览器打印，告警 ${result.warnings.length} 条；请确认打印结果`
  })
}
</script>

<template>
  <main class="ps-quick-start">
    <div class="ps-quick-start__actions">
      <button :disabled="busy" @click="save">保存模板</button>
      <button :disabled="busy" @click="restore">恢复模板</button>
      <button :disabled="busy" @click="preview">预览</button>
      <button :disabled="busy" @click="print">打印</button>
      <span>{{ dirty ? '未保存 · ' : '' }}{{ status }}</span>
    </div>
    <PrintDesigner :studio="studio" />
  </main>
</template>

<style scoped>
.ps-quick-start {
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

.ps-quick-start__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ps-quick-start__actions button {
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

.ps-quick-start__actions button:hover:not(:disabled) {
  border-color: #1473e6;
  color: #1473e6;
}

.ps-quick-start__actions button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ps-quick-start__status {
  margin-left: auto;
  color: #646a73;
  font-weight: 400;
}
</style>
