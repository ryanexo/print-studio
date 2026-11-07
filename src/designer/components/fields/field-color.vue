<script setup lang="ts">
import type { ColorPickerProps } from 'tdesign-vue-next'

import { computed } from 'vue'

import { usePopupLayer } from '@/components/popup-layer/use-popup-layer'
import Icon from '@/designer/ui/icon.vue'
import { trans } from '@/locales/runtime'

defineProps<{
  allowNone?: boolean
}>()

const { popupProps } = usePopupLayer({ onVisibleChange: commitOnClose })
const colorModes: ColorPickerProps['colorModes'] = ['monochrome']

const emit = defineEmits<{
  blur: [value: unknown]
  commit: []
}>()

const model = defineModel<string>()

const swatchValue = computed(() => {
  const value = model.value
  return value || '#ffffff'
})

function setModel(value: unknown): void {
  model.value = String(value)
}

function commitBlur(value: unknown): void {
  emit('blur', value)
  emit('commit')
}

function commitOnClose(visible: boolean): void {
  if (!visible) {
    emit('commit')
  }
}

function setNone(): void {
  model.value = 'transparent'
  // 点「无颜色」是明确的编辑动作：与色板 / 文本输入一样提交历史
  emit('commit')
}
</script>

<template>
  <div class="flex min-w-0 items-center gap-1">
    <t-color-picker
      class="shrink-0"
      :model-value="swatchValue"
      :show-primary-color-preview="false"
      format="CSS"
      :popup-props="popupProps"
      :color-modes="colorModes"
      enable-alpha
      @update:model-value="setModel"
    >
      <t-button
        shape="square"
        variant="outline"
        :aria-label="trans('designer.canvasColorDialog.colorLabel')"
      >
        <span class="field-color__swatch" aria-hidden="true">
          <span
            class="field-color__fill"
            :style="{ backgroundColor: swatchValue }"
          />
        </span>
      </t-button>
    </t-color-picker>
    <t-input
      class="min-w-0 flex-1"
      :model-value="model ?? ''"
      :aria-label="trans('designer.canvasColorDialog.colorLabel')"
      @update:model-value="setModel"
      @blur="commitBlur"
    />
    <t-button
      v-if="allowNone"
      class="shrink-0"
      variant="outline"
      shape="square"
      :title="trans('designer.fieldColor.transparentTitle')"
      :aria-label="trans('designer.fieldColor.transparentTitle')"
      @click="setNone"
    >
      <icon name="close" class="h-3.5 w-3.5" />
    </t-button>
  </div>
</template>
<style scoped>
.field-color__swatch {
  display: block;
  width: 20px;
  height: 20px;
  overflow: hidden;
  border: 1px solid var(--color-edge-2);
  border-radius: var(--td-radius-small);
  background: repeating-conic-gradient(#fff 0% 25%, #ccc 0% 50%) 0 0 / 8px 8px;
}

.field-color__fill {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
