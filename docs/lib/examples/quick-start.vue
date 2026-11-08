<script setup lang="ts">
import { computed, ref } from 'vue'
import { PrintDesigner, usePrintStudio } from 'print-studio/vue'
import 'print-studio/style.css'

const storageKey = 'print-demo:notice'
const status = ref('可以编辑、保存或预览')
const busy = ref(false)
const studio = usePrintStudio({
  storage: false,
  async onSave(document) {
    localStorage.setItem(storageKey, JSON.stringify(document))
  },
})
const dirty = computed(() => studio.document.dirty)
const input = { customer: { name: '张女士' } }
const page = studio.page.active ?? studio.page.create()

studio.document.rename('客户通知单')
const notice = page.elements.add({
  type: 'text',
  x: 20,
  y: 30,
  width: 170,
  height: 20,
})
page.elements.updateProps(notice, { text: '您好，{{ customer.name }}', fontSize: 16 })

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
    const result = await studio.preview(input)
    status.value = `预览已打开，告警 ${result.warnings.length} 条`
  })
}

async function print() {
  await runTask(async () => {
    await document.fonts.ready
    const result = await studio.print(input)
    status.value = `已调用浏览器打印，告警 ${result.warnings.length} 条；请确认打印结果`
  })
}
</script>

<template>
  <main class="print-demo">
    <div class="print-demo__actions">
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
.print-demo {
  height: 90vh;
  min-width: 800px;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
}

.print-demo__actions {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
}
</style>
