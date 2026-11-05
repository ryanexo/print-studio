<script setup lang="ts">
import { Button, ColorPicker, Input } from 'tdesign-vue-next'
import { computed } from 'vue'

import { withPopupLayer } from '@/components/popup-layer/with-popup-layer'
import { trans } from '@/locales/runtime'

defineProps<{
  allowNone?: boolean
}>()

const PopupColorPicker = withPopupLayer(ColorPicker)

const emit = defineEmits<{
  blur: [value: unknown]
  commit: []
}>()

const model = defineModel<string>()

const swatchValue = computed(function () {
  const value = model.value
  return value || '#ffffff'
})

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
    <popup-color-picker
      :model-value="swatchValue"
      :show-primary-color-preview="false"
      format="CSS"
      :popup-props="{ onVisibleChange: commitOnClose }"
      :color-modes="['monochrome']"
      enable-alpha
      @update:model-value="model = String($event)"
    >
      <Button
        shape="square"
        variant="outline"
        :aria-label="trans('designer.canvasColorDialog.colorLabel')"
      >
        <span
          class="field-color__swatch"
          :style="{ backgroundColor: swatchValue }"
        ></span>
      </Button>
    </popup-color-picker>
    <Input
      :model-value="model ?? ''"
      :aria-label="trans('designer.canvasColorDialog.colorLabel')"
      @update:model-value="model = $event"
      @blur="commitBlur"
    />
    <Button
      v-if="allowNone"
      variant="outline"
      :title="trans('designer.fieldColor.transparentTitle')"
      :aria-label="trans('designer.fieldColor.transparentTitle')"
      @click="setNone"
    >
      {{ trans('designer.fieldColor.clearSymbol') }}
    </Button>
  </div>
</template>
<style scoped>
.field-color__swatch {
  width: 14px;
  height: 14px;
  border: 1px solid var(--color-edge-2);
  border-radius: var(--td-radius-small);
}
</style>
