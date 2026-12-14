<script setup lang="ts">
import type { UploadInstanceFunctions } from 'tdesign-vue-next'

import { computed, h, ref } from 'vue'

import type { ActionProps } from '../../../components/button-group'

import { ButtonGroup } from '../../../components/button-group'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { DesignerException } from '../../../core/errors'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import { readFile } from '../../services/file-reader'
import SplitTextInput from '../forms/split-text-input.vue'
import Icon from '../ui/icon.vue'

const props = defineProps<{
  compact?: boolean
  disabled?: boolean
  readonly?: boolean
}>()

const bem = useClassPrefix()
const emit = defineEmits<{
  blur: [value: unknown]
  commit: []
}>()

const model = defineModel<string>()
const uploadRef = ref<null | (UploadInstanceFunctions & { $el: HTMLElement })>(
  null,
)
const ctx = useEditorContext()

const uploadActions = computed<ActionProps[]>(() => {
  return [
    {
      disabled: props.disabled || props.readonly,
      id: 'upload',
      onClick: pickFile,
      slots: {
        icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'upload' })],
      },
      text: trans('designer.fieldImage.uploadButton'),
      variant: 'outline',
    },
    {
      disabled: props.disabled || props.readonly,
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
  const input = uploadRef.value?.$el.querySelector('input[type="file"]')
  if (input instanceof HTMLInputElement) {
    input.value = ''
  }
  uploadRef.value?.triggerUpload()
}

async function onFileChange(files: File[]): Promise<void> {
  const file = files[0]
  if (!file) {
    return
  }
  let result: string
  try {
    result = await readFile(file, 'dataUrl')
  } catch (cause) {
    throw new DesignerException(
      trans('designer.pageView.imageReadFailed', { fileName: file.name }),
      { cause, code: 'image.read-failed' },
    )
  }
  model.value = result
  emit('commit')
}

function onSelectFiles(files: File[]): void {
  void onFileChange(files).catch((error: unknown) => {
    void ctx.errors.capture(error, { source: 'fieldImage.upload' })
  })
}

function clear(): void {
  model.value = ''
  emit('commit')
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <div
      data-component="field-image__source"
      :data-compact="compact"
      class="flex flex-wrap items-center gap-2 data-[compact=true]:flex-nowrap"
      :class="[
        bem('field-image__source'),
        { [bem('field-image__source--compact')]: compact },
      ]"
    >
      <split-text-input
        v-model="model"
        class="min-w-0 flex-[1_1_var(--designer-control-width-medium)]"
        :disabled="disabled"
        :readonly="readonly"
        :aria-label="trans('designer.fieldImage.sourcePlaceholder')"
        :placeholder="trans('designer.fieldImage.sourcePlaceholder')"
        @blur="commitBlur"
      >
        <template v-if="$slots.append" #append>
          <slot name="append" />
        </template>
      </split-text-input>
      <button-group class="shrink-0" :actions="uploadActions" :gap="1" />
    </div>
    <div
      v-if="model && !compact"
      class="flex h-20 items-center justify-center rounded-sm border border-edge bg-(--td-bg-color-specialcomponent) p-1"
    >
      <img :src="model" class="h-full w-full object-contain" />
    </div>
    <t-upload
      ref="uploadRef"
      theme="custom"
      accept="image/*"
      :auto-upload="false"
      class="hidden"
      @select-change="onSelectFiles"
    />
  </div>
</template>
