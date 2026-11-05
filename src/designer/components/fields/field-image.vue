<script setup lang="ts">
import { Button, Input } from 'tdesign-vue-next'
import { ref } from 'vue'

import { trans } from '@/locales/runtime'

const emit = defineEmits<{
  blur: [value: unknown]
  commit: []
}>()

const model = defineModel<string>()
const fileRef = ref<HTMLInputElement | null>(null)

function commitBlur(value: unknown): void {
  emit('blur', value)
  emit('commit')
}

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
  emit('commit')
}
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <div class="flex items-center gap-1">
      <Button variant="outline" @click="pickFile">
        {{ trans('designer.fieldImage.uploadButton') }}
      </Button>
      <Button v-if="model" variant="outline" theme="danger" @click="clear">
        {{ trans('designer.fieldImage.clearButton') }}
      </Button>
    </div>
    <img
      v-if="model"
      :src="model"
      class="h-16 w-full rounded-sm border border-edge bg-panel-3 object-contain"
    />
    <Input
      v-model="model"
      :placeholder="trans('designer.fieldImage.sourcePlaceholder')"
      @blur="commitBlur"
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
