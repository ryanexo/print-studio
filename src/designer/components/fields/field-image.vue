<script setup lang="ts">
import { computed, h, ref } from 'vue'

import type { ActionProps } from '@/components/button-group'

import { ButtonGroup } from '@/components/button-group'
import { DesignerException } from '@/core/errors'
import Icon from '@/designer/components/ui/icon.vue'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

const emit = defineEmits<{
  blur: [value: unknown]
  commit: []
}>()

const model = defineModel<string>()
const ctx = useEditorContext()
const fileRef = ref<HTMLInputElement | null>(null)

const uploadActions = computed<ActionProps[]>(() => {
  return [
    {
      id: 'upload',
      onClick: pickFile,
      slots: {
        icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'upload' })],
      },
      text: trans('designer.fieldImage.uploadButton'),
      variant: 'outline',
    },
    {
      id: 'clear',
      onClick: clear,
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'clear' })] },
      text: trans('designer.fieldImage.clearButton'),
      theme: 'danger',
      variant: 'outline',
      visible: Boolean(model.value),
    },
  ]
})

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
  reader.onerror = () => {
    void ctx.errors.capture(
      new DesignerException(
        trans('designer.pageView.imageReadFailed', { fileName: file.name }),
        { cause: reader.error },
      ),
      { source: 'image.read' },
    )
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
  <div class="flex flex-col gap-2">
    <div class="field-image__source">
      <t-input
        v-model="model"
        class="min-w-0 flex-1"
        :placeholder="trans('designer.fieldImage.sourcePlaceholder')"
        @blur="commitBlur"
      />
      <button-group class="shrink-0" :actions="uploadActions" :gap="1" />
    </div>
    <div
      v-if="model"
      class="flex h-20 items-center justify-center rounded-sm border border-edge bg-panel-3 p-1"
    >
      <img :src="model" class="h-full w-full object-contain" />
    </div>
    <input
      ref="fileRef"
      type="file"
      accept="image/*"
      class="hidden"
      @change="onFileChange"
    />
  </div>
</template>

<style scoped>
.field-image__source {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.field-image__source > .t-input__wrap {
  flex: 1 1 140px;
  min-width: 0;
}
</style>
