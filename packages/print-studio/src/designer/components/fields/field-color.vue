<script setup lang="ts">
import type { ColorPickerProps } from 'tdesign-vue-next'

import { computed } from 'vue'

import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { DesignerException } from '../../../core/errors'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import Icon from '../ui/icon.vue'

const bem = useClassPrefix()
defineProps<{ disabled?: boolean; mixed?: boolean }>()

const ctx = useEditorContext()
const { popupProps } = usePopupLayer({ onVisibleChange: commitOnClose })
const colorModes: ColorPickerProps['colorModes'] = ['monochrome']

const emit = defineEmits<{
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

async function copyColor(): Promise<void> {
  try {
    await navigator.clipboard.writeText(model.value || swatchValue.value)
  } catch (cause) {
    throw new DesignerException(
      trans('designer.fieldColor.copyFailedMessage'),
      {
        cause,
        code: 'color.copy-failed',
      },
    )
  }
  ctx.store().ui.toast(trans('designer.fieldColor.copiedTitle'))
}

function commitOnClose(visible: boolean): void {
  if (!visible) {
    emit('commit')
  }
}
</script>

<template>
  <div
    data-component="field-color"
    class="flex min-w-0 flex-wrap items-center gap-1"
  >
    <t-color-picker
      class="shrink-0 leading-none"
      :disabled="disabled"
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
        :disabled="disabled"
        :aria-label="trans('designer.canvasColorDialog.colorLabel')"
      >
        <span
          data-test-part="field-color__swatch"
          class="block w-5 h-5 overflow-hidden [border:1px_solid_var(--color-edge-2)] [border-radius:var(--td-radius-small)] [background:repeating-conic-gradient(#fff_0%_25%,_#ccc_0%_50%)_0_0_/_8px_8px]"
          :class="bem('field-color__swatch')"
          aria-hidden="true"
        >
          <span
            data-test-part="field-color__fill"
            class="block w-full h-full"
            :class="bem('field-color__fill')"
            :style="{ backgroundColor: mixed ? undefined : swatchValue }"
          ></span>
        </span>
      </t-button>
    </t-color-picker>
    <t-button
      class="shrink-0"
      variant="outline"
      shape="square"
      :title="trans('designer.fieldColor.copyTitle')"
      :aria-label="trans('designer.fieldColor.copyTitle')"
      :disabled="disabled || !model"
      @click="copyColor"
    >
      <icon name="copy" class="h-3.5 w-3.5" />
    </t-button>
  </div>
</template>
