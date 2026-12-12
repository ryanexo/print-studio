<script setup lang="ts">
import { computed, nextTick, ref, watchPostEffect } from 'vue'

import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'

/** 单值滑块，拖动时更新数值，操作结束时提交。 */
const props = withDefaults(
  defineProps<{
    disabled?: boolean
    label: string
    max?: number
    min?: number
    modelValue: number
    showValue?: boolean
    valueText: string
  }>(),
  { max: 100, min: 0 },
)
const emit = defineEmits<{
  change: [value: number]
  commit: []
}>()
const root = ref<HTMLElement>()
const slider = computed(() =>
  root.value?.querySelector<HTMLElement>('.t-slider'),
)
const value = computed(() =>
  Math.min(props.max, Math.max(props.min, props.modelValue)),
)

useKeyboardShortcuts(
  [
    {
      run: () => setFromKeyboard(value.value - 1),
      shortcut: ['ArrowLeft', 'ArrowDown'],
    },
    {
      run: () => setFromKeyboard(value.value + 1),
      shortcut: ['ArrowRight', 'ArrowUp'],
    },
    { run: () => setFromKeyboard(value.value - 10), shortcut: 'PageDown' },
    { run: () => setFromKeyboard(value.value + 10), shortcut: 'PageUp' },
    { run: () => setFromKeyboard(props.min), shortcut: 'Home' },
    { run: () => setFromKeyboard(props.max), shortcut: 'End' },
  ],
  { enabled: () => !props.disabled, target: slider },
)

function focus(): void {
  if (!props.disabled) {
    slider.value?.focus({ preventScroll: true })
  }
}

defineExpose({ focus })

function keepSliderFocus(event: FocusEvent): void {
  if (event.target !== slider.value) {
    focus()
  }
}

function updateValue(next: number | number[]): void {
  if (typeof next === 'number' && next !== value.value && !props.disabled) {
    emit('change', next)
  }
}

function finishChange(): void {
  // TDesign 点击轨道时会先触发 change-end，再在同轮更新中触发 change。
  void nextTick(() => emit('commit'))
}

function setFromKeyboard(next: number): void {
  const limited = Math.min(props.max, Math.max(props.min, next))
  if (limited !== value.value) {
    updateValue(limited)
    emit('commit')
  }
}

watchPostEffect(() => {
  // TDesign 将滑块语义和键盘焦点放在两个元素上，统一到有 role 的元素。
  const control = slider.value
  if (!control) {
    return
  }
  const thumb = control.querySelector<HTMLElement>('.t-slider__button-wrapper')
  if (thumb) {
    thumb.tabIndex = -1
  }
  control.tabIndex = props.disabled ? -1 : 0
  control.setAttribute('aria-label', props.label)
  control.setAttribute('aria-valuenow', String(value.value))
  control.setAttribute('aria-valuetext', props.valueText)
})
</script>

<template>
  <div
    ref="root"
    class="flex w-full min-w-0 items-center gap-3"
    @focusin="keepSliderFocus"
    @pointercancel="finishChange"
  >
    <t-slider
      class="slider-field__control min-w-0 flex-1"
      :disabled="disabled"
      :label="false"
      :min="min"
      :max="max"
      :value="value"
      @change="updateValue"
      @change-end="finishChange"
    />
    <output
      v-if="showValue"
      aria-hidden="true"
      class="min-w-[var(--slider-field-value-width,4ch)] flex-none text-right whitespace-nowrap tabular-nums text-brand-ink"
    >
      {{ valueText }}
    </output>
  </div>
</template>

<style scoped>
.slider-field__control {
  padding-inline: calc(var(--td-comp-size-xxxs) / 2);
}

.slider-field__control :deep(.t-slider:focus-visible) {
  outline: none;
}

.slider-field__control :deep(.t-slider:focus-visible .t-slider__button) {
  outline: 2px solid var(--color-focus-border);
  outline-offset: 2px;
}

.slider-field__control :deep(.t-slider__button-wrapper) {
  touch-action: none;
}
</style>
