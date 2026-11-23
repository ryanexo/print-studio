<script setup lang="ts">
import { onScopeDispose, ref } from 'vue'
import type { Designer } from '@printstack/print-studio'

import { openDesigner } from '../snippets/mount-designer'

const container = ref<HTMLElement>()
const busy = ref(false)
const status = ref('点击「挂载设计器」观察命令式接入')
let handle: { close(): void; studio: Designer } | undefined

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
  <main class="ps-mount-demo ps-pg-page">
    <div class="ps-pg-toolbar">
      <button
        class="ps-pg-button ps-pg-button--primary"
        :disabled="busy || handle !== undefined"
        type="button"
        @click="mount"
      >
        挂载设计器
      </button>
      <button
        class="ps-pg-button"
        :disabled="!handle"
        type="button"
        @click="close"
      >
        卸载
      </button>
      <span class="ps-pg-toolbar__spacer" />
      <p class="ps-pg-status" role="status">
        <span class="ps-pg-status__dot" />
        {{ status }}
      </p>
    </div>
    <div
      ref="container"
      class="ps-mount-demo__container ps-pg-designer-frame"
    ></div>
  </main>
</template>

<style scoped>
.ps-mount-demo__container {
  min-height: 0;
}
</style>
