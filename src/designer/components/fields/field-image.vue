<script setup lang="ts">
import { ref } from 'vue'

import { trans } from '@/locales/runtime'

const emit = defineEmits<{
  commit: []
}>()

const model = defineModel<string>()
const fileRef = ref<HTMLInputElement | null>(null)

function pickFile(): void {
  fileRef.value?.click()
}

/** 手输 URL 提交：写回模型并通知外层 */
function applyUrl(event: Event): void {
  model.value = (event.target as HTMLInputElement).value
  emit('commit')
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) {
    return
  }
  const reader = new FileReader()
  reader.onload = function () {
    model.value = String(reader.result)
    // 上传是明确的「编辑完成」动作：与手输 URL 一样提交历史
    emit('commit')
  }
  reader.readAsDataURL(file)
  input.value = ''
}

function clear(): void {
  model.value = ''
}
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <div class="flex items-center gap-1">
      <button
        type="button"
        class="rounded-sm border border-edge bg-panel-3 px-2 py-1 text-ink hover:border-accent"
        @click="pickFile"
      >
        {{ trans('designer.fieldImage.uploadButton') }}
      </button>
      <button
        v-if="model"
        type="button"
        class="rounded-sm border border-edge bg-panel-3 px-2 py-1 text-ink-dim hover:border-danger hover:text-danger"
        @click="clear"
      >
        {{ trans('designer.fieldImage.clearButton') }}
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
      :placeholder="trans('designer.fieldImage.sourcePlaceholder')"
      @change="applyUrl($event)"
    />
    <input
      ref="fileRef"
      type="file"
      accept="image/*"
      class="hidden"
      @change="onFileChange"
    />
  </div>
</template>
