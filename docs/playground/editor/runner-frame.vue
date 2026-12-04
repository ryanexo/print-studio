<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

export interface OutputActions {
  pdf: boolean
  print: boolean
}

export interface RunnerLog {
  level: 'error' | 'info' | 'log' | 'warn'
  text: string
  time: number
}

const emit = defineEmits<{
  log: [log: RunnerLog]
  outputReady: [actions: OutputActions]
  pdf: [blob: Blob, name?: string]
  status: [status: 'done' | 'error' | 'running']
}>()

const frame = ref<HTMLIFrameElement>()
const generation = ref(0)
let pendingFiles: null | Record<string, string> = null
let acceptMessages = false
// 会话级缓存击穿：每次打开编辑器页面取新值，保证加载最新 vendor 产物
const vendorVersion = String(Date.now())

function handleMessage(event: MessageEvent) {
  const data = event.data
  if (
    !acceptMessages ||
    event.source !== frame.value?.contentWindow ||
    event.origin !== window.location.origin ||
    !data ||
    data.source !== 'runner'
  ) {
    return
  }
  if (data.type === 'ready') {
    if (pendingFiles) {
      const files = pendingFiles
      pendingFiles = null
      sendMessage({ files, type: 'run', version: vendorVersion })
    }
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
    return
  }
  if (data.type === 'output-ready') {
    emit('outputReady', {
      pdf: data.actions?.pdf === true,
      print: data.actions?.print === true,
    })
    return
  }
  if (data.type === 'pdf-result') {
    if (data.blob instanceof Blob) emit('pdf', data.blob)
    if (Array.isArray(data.files)) {
      for (const file of data.files) {
        if (file?.blob instanceof Blob && typeof file.name === 'string')
          emit('pdf', file.blob, file.name)
      }
    }
  }
}

function invalidate() {
  acceptMessages = false
  pendingFiles = null
}

function loadFrame(files: Record<string, string>) {
  pendingFiles = files
  acceptMessages = true
  // 替换 iframe，而不是在同一 WindowProxy 上导航。
  generation.value += 1
}

function sendMessage(message: Record<string, unknown>) {
  frame.value?.contentWindow?.postMessage(
    { ...message, source: 'playground' },
    window.location.origin,
  )
}

function exportPdf() {
  sendMessage({ type: 'output-pdf' })
}

function print() {
  sendMessage({ type: 'output-print' })
}

defineExpose({ exportPdf, invalidate, print, run: loadFrame })

onMounted(() => {
  window.addEventListener('message', handleMessage)
})

onBeforeUnmount(() => {
  window.removeEventListener('message', handleMessage)
})
</script>

<template>
  <iframe
    :key="generation"
    ref="frame"
    :src="`runner.html?g=${generation}&v=${vendorVersion}`"
    title="Playground 运行预览"
    class="ps-runner-frame"
    sandbox="allow-scripts allow-same-origin allow-modals allow-downloads allow-popups"
  ></iframe>
</template>

<style scoped>
.ps-runner-frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #ffffff;
}
</style>
