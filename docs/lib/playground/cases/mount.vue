<script setup lang="ts">
import { onScopeDispose, ref } from 'vue'
import type { DesignStudio } from '@printstack/print-studio'

import { openDesigner } from '../snippets/mount-designer'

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
  <main class="mount-demo pg-page">
    <div class="pg-toolbar">
      <button
        class="pg-button pg-button--primary"
        :disabled="busy || handle !== undefined"
        type="button"
        @click="mount"
      >
        挂载设计器
      </button>
      <button
        class="pg-button"
        :disabled="!handle"
        type="button"
        @click="close"
      >
        卸载
      </button>
      <span class="pg-toolbar__spacer" />
      <p class="pg-status" role="status">
        <span class="pg-status__dot" />
        {{ status }}
      </p>
    </div>
    <div ref="container" class="mount-demo__container pg-designer-frame"></div>
  </main>
</template>

<style scoped>
.mount-demo__container {
  min-height: 0;
}
</style>
