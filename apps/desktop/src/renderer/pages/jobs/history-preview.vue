<script setup lang="ts">
import { attachPrintPreview } from '@printstack/print-studio/designer'
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'

import { decodeJobArtifact } from '@/renderer/services/job-artifact'

import { label } from './job-labels'

/** 使用 Studio 预览保存的任务版面，并在关闭时释放加载资源。 */
const props = defineProps<{
  load: () => Promise<null | string>
  title: string
}>()
const emit = defineEmits<{ close: [] }>()
const host = useTemplateRef<HTMLElement>('host')
const failed = ref(false)
let dispose: (() => void) | undefined

/** 读取选中的产物并转换为 Studio 识别的纸张版面。 */
async function loadPreview(signal: AbortSignal): Promise<string> {
  const content = await props.load()
  signal.throwIfAborted()
  if (!content) {
    throw new Error(label('previewUnavailable'))
  }
  const artifact = decodeJobArtifact(content)
  const { prepareHtmlArtifact, preparePdfArtifact } =
    await import('@/renderer/services/job-artifact-preview')
  signal.throwIfAborted()
  return artifact.format === 'html'
    ? prepareHtmlArtifact(artifact.artifact)
    : preparePdfArtifact(artifact.bytes, signal)
}

onMounted(() => {
  const container = host.value
  if (!container) {
    return
  }
  try {
    dispose = attachPrintPreview({
      container,
      dialog: { draggable: false },
      load: loadPreview,
      name: props.title,
      onClose: () => emit('close'),
      onError: (cause) => console.error('Job preview failed', cause),
      themeMode:
        document.documentElement.getAttribute('theme-mode') === 'light'
          ? 'light'
          : 'dark',
    })
  } catch (cause) {
    console.error('Could not open Print Studio preview', cause)
    failed.value = true
  }
})
onBeforeUnmount(() => dispose?.())
</script>

<template>
  <teleport to="body">
    <div
      v-if="!failed"
      ref="host"
      class="fixed inset-0 z-[2147483647] bg-black/40"
    ></div>
    <t-dialog
      v-else
      :visible="true"
      :header="title"
      :footer="false"
      @close="emit('close')"
    >
      <t-alert theme="warning" :message="label('previewUnavailable')" />
    </t-dialog>
  </teleport>
</template>
