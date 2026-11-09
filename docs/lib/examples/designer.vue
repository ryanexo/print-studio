<script setup lang="ts">
import { PrintDesigner, usePrintStudio } from 'print-studio/vue'
import { ref } from 'vue'

const status = ref('未保存')
const studio = usePrintStudio({
  async onSave(document) {
    const response = await fetch('/api/print-templates/current', {
      body: JSON.stringify(document),
      headers: { 'Content-Type': 'application/json' },
      method: 'PUT',
    })
    if (!response.ok) {
      throw new Error(`保存失败：${response.status}`)
    }
  },
  storage: false,
})
const input = { customer: { name: '张女士' } }

async function save() {
  try {
    await studio.document.save()
    status.value = '已保存'
  } catch (error) {
    status.value = '保存失败，请重试'
    await studio.errors.capture(error, { source: 'docs.designer.save' })
  }
}

async function preview() {
  try {
    await studio.preview(input)
  } catch (error) {
    status.value = '预览失败，请检查数据与资源'
    await studio.errors.capture(error, { source: 'docs.designer.preview' })
  }
}

function addMessage() {
  const page = studio.page.active ?? studio.page.create()
  page.elements.add({
    props: { text: '您好，{{ customer.name }}' },
    type: 'text',
    width: 170,
    x: 15,
    y: 20,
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
