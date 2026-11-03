<template>
  <div class="flex flex-col gap-1.5">
    <div class="flex items-center gap-1">
      <button
        type="button"
        class="rounded-sm border border-edge bg-panel-3 px-2 py-1 text-ink hover:border-accent"
        @click="pickFile"
      >
        上传图片
      </button>
      <button
        v-if="model"
        type="button"
        class="rounded-sm border border-edge bg-panel-3 px-2 py-1 text-ink-dim hover:border-danger hover:text-danger"
        @click="clear"
      >
        清除
      </button>
    </div>
    <img
      v-if="model"
      :src="model"
      class="h-16 w-full rounded-sm border border-edge bg-panel-3 object-contain"
    />
    <input
      type="text"
      :value="model ?? ''"
      class="w-full rounded-sm border border-edge bg-panel-3 px-1.5 py-1 text-ink outline-none focus:border-accent"
      placeholder="或粘贴图片 URL / dataURL"
      @change="model = ($event.target as HTMLInputElement).value; $emit('commit')"
    />
    <input ref="fileRef" type="file" accept="image/*" class="hidden" @change="onFileChange" />
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'

defineEmits<{
  commit: []
}>()

const model = defineModel<string>()
const fileRef = ref<HTMLInputElement | null>(null)

function pickFile(): void {
  fileRef.value?.click()
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) {
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    model.value = String(reader.result)
  }
  reader.readAsDataURL(file)
  input.value = ''
}

function clear(): void {
  model.value = ''
}
</script>
