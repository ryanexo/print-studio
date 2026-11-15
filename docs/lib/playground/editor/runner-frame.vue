<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

export interface RunnerLog {
  level: 'log' | 'info' | 'warn' | 'error'
  text: string
  time: number
}

const emit = defineEmits<{
  log: [log: RunnerLog]
  status: [status: 'running' | 'done' | 'error']
}>()

const frame = ref<HTMLIFrameElement>()
let pendingFiles: Record<string, string> | null = null
let generation = 0
// 会话级缓存击穿：每次打开编辑器页面取新值，保证加载最新 vendor 产物
const vendorVersion = String(Date.now())

function handleMessage(event: MessageEvent) {
  const data = event.data
  if (!data || data.source !== 'runner') {
    return
  }
  if (data.type === 'ready' && pendingFiles) {
    const files = pendingFiles
    pendingFiles = null
    frame.value?.contentWindow?.postMessage(
      { source: 'playground', type: 'run', files, version: vendorVersion },
      '*',
    )
    return
  }
  if (data.type === 'log') {
    emit('log', {
      level: data.level,
      text: data.args.join(' '),
      time: Date.now(),
    })
    return
  }
  if (data.type === 'status') {
    emit('status', data.status)
  }
}

function loadFrame(files?: Record<string, string>) {
  pendingFiles = files ?? null
  generation += 1
  // 每次运行重建 iframe，保证运行环境完全隔离；v 参数做会话级缓存击穿
  if (frame.value) {
    frame.value.src = `runner.html?g=${generation}&v=${vendorVersion}`
  }
}

onMounted(() => {
  window.addEventListener('message', handleMessage)
  loadFrame()
})

onBeforeUnmount(() => {
  window.removeEventListener('message', handleMessage)
})

defineExpose({ run: loadFrame })
</script>

<template>
  <iframe
    ref="frame"
    title="Playground 运行预览"
    class="runner-frame"
    sandbox="allow-scripts allow-same-origin allow-modals allow-downloads allow-popups"
  />
</template>

<style scoped>
.runner-frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #ffffff;
}
</style>
