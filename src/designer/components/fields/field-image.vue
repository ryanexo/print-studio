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
    <t-input
      v-model="model"
      class="w-full"
      placeholder="或粘贴图片 URL / dataURL"
      size="small"
      @blur="emit('commit')"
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

<script setup lang="ts">
import { Input as TInput } from 'tdesign-vue-next'
import { ref } from 'vue'

const emit = defineEmits<{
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
    // 上传是明确的「编辑完成」动作：即时提交历史
    emit('commit')
  }
  reader.readAsDataURL(file)
  input.value = ''
}

function clear(): void {
  model.value = ''
}
</script>
