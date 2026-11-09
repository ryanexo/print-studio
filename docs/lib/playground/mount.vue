<script setup lang="ts">
import { onScopeDispose, ref } from 'vue'
import type { DesignStudio } from 'print-studio'

import { openDesigner } from '../examples/mount-designer'

const container = ref<HTMLElement>()
const busy = ref(false)
const status = ref('点击「挂载设计器」观察命令式接入')
let handle: { close(): void; studio: DesignStudio } | undefined

async function mount() {
  if (!container.value || handle) {
    return
  }
  busy.value = true
  try {
    handle = await openDesigner(container.value)
    status.value = '设计器已挂载；控制台输出状态快照'
  } catch (error) {
    status.value = `挂载失败：${error instanceof Error ? error.message : String(error)}`
  } finally {
    busy.value = false
  }
}

function close() {
  handle?.close()
  handle = undefined
  status.value = '设计器已卸载'
}

onScopeDispose(() => {
  handle?.close()
  handle = undefined
})
</script>

<template>
  <main class="mount-demo">
    <div class="mount-demo__actions">
      <button :disabled="busy || handle !== undefined" @click="mount">
        挂载设计器
      </button>
      <button :disabled="!handle" @click="close">卸载</button>
      <span>{{ status }}</span>
    </div>
    <div ref="container" class="mount-demo__container"></div>
  </main>
</template>

<style scoped>
.mount-demo {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 90vh;
  font: 14px system-ui;
}

.mount-demo__actions {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
}

.mount-demo__actions button {
  border: 1px solid #d0d3d9;
  border-radius: 6px;
  background: #fff;
  padding: 6px 14px;
  cursor: pointer;
}

.mount-demo__container {
  min-height: 0;
  border-top: 1px solid #d0d3d9;
}
</style>
