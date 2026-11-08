<script setup lang="ts">
import { ref } from 'vue'
import { PrintDesigner, usePrintStudio } from 'print-studio/vue'
import 'print-studio/style.css'

const status = ref('未保存')
const studio = usePrintStudio({
  storage: false,
  async onSave(document) {
    const response = await fetch('/api/print-templates/current', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(document),
    })
    if (!response.ok) {
      throw new Error(`保存失败：${response.status}`)
    }
  },
})
const input = { customer: { name: '张女士' } }

async function save() {
  try {
    await studio.document.save()
    status.value = '已保存'
  } catch {
    status.value = '保存失败，请重试'
  }
}

async function preview() {
  try {
    await studio.preview(input)
  } catch {
    status.value = '预览失败，请检查数据与资源'
  }
}

function addMessage() {
  const page = studio.page.active ?? studio.page.create()
  page.elements.add({
    type: 'text',
    x: 15,
    y: 20,
    width: 170,
    props: { text: '您好，{{ customer.name }}' },
  })
}

function onDirtyChange(dirty: boolean) {
  status.value = dirty ? '有未保存修改' : '已保存'
}
</script>

<template>
  <div class="workspace">
    <div>
      <button @click="addMessage">添加通知文本</button>
      <button @click="save">保存</button>
      <button @click="preview">预览</button>
      <span>{{ status }}</span>
    </div>
    <PrintDesigner :studio="studio" @dirty-change="onDirtyChange" />
  </div>
</template>

<style scoped>
.workspace {
  height: 90vh;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
}
</style>
