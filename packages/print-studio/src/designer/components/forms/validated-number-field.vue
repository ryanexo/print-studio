<script setup lang="ts">
import type { InputNumberProps, InputProps } from 'tdesign-vue-next'

import { h, ref, watch } from 'vue'

import { vControlAttributes } from './control-attributes'
import {
  parseNumberDraft,
  readNumberInputText,
  validateNumber,
} from './number-validation'
import { useFieldDraft } from './use-field-draft'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  allowEmpty?: boolean
  ariaLabel?: string
  compact?: boolean
  decimalPlaces?: number
  disabled?: boolean
  exclusiveMax?: number
  inputProps?: InputProps
  integer?: boolean
  max?: number
  min?: number
  placeholder?: string
  readonly?: boolean
  size?: 'large' | 'medium' | 'small'
  step?: number
  suffix?: string
  theme?: 'column' | 'normal' | 'row'
}>()
const model = defineModel<number | undefined>()
const emit = defineEmits<{
  blur: []
  change: [value: number | undefined]
}>()
const { accept, error, finish, revision } = useFieldDraft()
const inputValue = ref(model.value)
let text: string | undefined

function readInput(event: Event): void {
  text = readNumberInputText(event)
}

function apply(value: number | undefined): void {
  const error = validateNumber(value, props)
  const nextValue =
    !error && value !== undefined && props.decimalPlaces !== undefined
      ? Number(value.toFixed(props.decimalPlaces))
      : value
  if (
    !accept(
      error ??
        (nextValue === value ? undefined : validateNumber(nextValue, props)),
    )
  ) {
    finish()
    inputValue.value = model.value
    return
  }
  inputValue.value = nextValue
  if (nextValue !== model.value) {
    model.value = nextValue
    emit('change', nextValue)
  }
}

function update(value: number | string | undefined): void {
  inputValue.value = typeof value === 'string' ? parseNumberDraft(value) : value
}

function onChange(
  value: Parameters<NonNullable<InputNumberProps['onChange']>>[0],
  context: Parameters<NonNullable<InputNumberProps['onChange']>>[1],
): void {
  if (context.type === 'reduce' || context.type === 'add') {
    text = undefined
    apply(typeof value === 'string' ? parseNumberDraft(value) : value)
  }
}

function commit(): void {
  if (text !== undefined) {
    const value = parseNumberDraft(text)
    text = undefined
    apply(value)
  }
  emit('blur')
}

function onEnter(_value: unknown, context: { e: KeyboardEvent }): void {
  if (context.e.target instanceof HTMLInputElement) {
    context.e.target.blur()
  }
}

function renderError() {
  return h(
    'span',
    {
      class: props.compact ? 'number-field-tooltip left-0' : undefined,
      role: 'alert',
    },
    error.value,
  )
}

watch(model, (value) => {
  inputValue.value = value
  text = undefined
})
</script>

<template>
  <t-form-item
    :class="[$attrs.class, { 'number-field--compact': compact }]"
    :status="error ? 'error' : undefined"
    :tips="error ? renderError : undefined"
    label-width="0"
  >
    <div class="w-full min-w-0" @input.capture="readInput">
      <t-input-number
        :key="revision"
        v-control-attributes="{ 'aria-label': ariaLabel }"
        v-bind="{ ...$attrs, class: undefined }"
        :data-has-suffix="Boolean(suffix)"
        :status="error ? 'error' : undefined"
        :model-value="inputValue"
        :min="min"
        :max="max"
        :disabled="disabled"
        :placeholder="placeholder"
        :readonly="readonly"
        :size="size"
        :step="step"
        :suffix="suffix"
        :theme="theme"
        allow-input-over-limit
        :input-props="inputProps"
        @update:model-value="update"
        @change="onChange"
        @blur="commit"
        @enter="onEnter"
      >
        <template v-if="$slots['suffix-icon']" #suffix-icon>
          <slot name="suffix-icon" />
        </template>
      </t-input-number>
    </div>
  </t-form-item>
</template>

<style scoped>
.t-form__item {
  margin-bottom: 0;
}
.number-field--compact :deep(.t-input-number) {
  width: 100%;
  min-width: 0;
}
.number-field--compact :deep(.t-tips) {
  margin: 0;
  padding: 0;
}
[data-has-suffix='true'] :deep(.t-input__suffix) {
  flex: none;
  white-space: nowrap;
  overflow-wrap: normal;
}
[data-has-suffix='true'] :deep(input + .t-input__suffix) {
  margin-inline-start: var(--spacing);
}
</style>
