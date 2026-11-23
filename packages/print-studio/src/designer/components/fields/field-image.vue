<script setup lang="ts">
import { computed, h, normalizeClass, ref } from 'vue'

import type { ActionProps } from '@/components/button-group'

import { ButtonGroup } from '@/components/button-group'
import { useClassPrefix } from '@/composables/use-class-prefix'
import { DesignerException } from '@/core/errors'
import Icon from '@/designer/components/ui/icon.vue'
import { readFile } from '@/designer/services/file-reader'
import { trans } from '@/locales/runtime'

defineProps<{ compact?: boolean }>()

const bem = useClassPrefix()
const emit = defineEmits<{
  blur: [value: unknown]
  commit: []
}>()

const model = defineModel<string>()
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

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) {
    return
  }
  input.value = ''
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

function clear(): void {
  model.value = ''
  emit('commit')
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <div
      :data-component="
        normalizeClass([
          [
            'field-image__source',
            { ['field-image__source--compact']: compact },
          ],
        ])
      "
      class="flex flex-wrap items-center gap-2"
      :class="[
        bem('field-image__source'),
        { [bem('field-image__source--compact')]: compact },
      ]"
    >
      <t-input
        v-model="model"
        class="min-w-0 flex-1"
        :placeholder="trans('designer.fieldImage.sourcePlaceholder')"
        @blur="commitBlur"
      />
      <button-group class="shrink-0" :actions="uploadActions" :gap="1" />
    </div>
    <div
      v-if="model && !compact"
      class="flex h-20 items-center justify-center rounded-sm border border-edge bg-(--td-bg-color-specialcomponent) p-1"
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
[data-component~='field-image__source'] > .t-input__wrap {
  flex: 1 1 140px;
  min-width: 0;
}

[data-component~='field-image__source--compact'] {
  flex-wrap: nowrap;
}
</style>
