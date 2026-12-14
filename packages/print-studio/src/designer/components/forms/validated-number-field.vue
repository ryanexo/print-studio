<script setup lang="ts">
import type { InputNumberProps, InputProps } from 'tdesign-vue-next'

import { computed, h, ref, watch } from 'vue'

import { PopupLayerSelect } from '../../../components/popup-layer/popup-layer-select'
import { trans } from '../../../locales/runtime'
import Icon from '../ui/icon.vue'
import './form-presentation.css'
import { vControlAttributes } from './control-attributes'
import {
  parseNumberDraft,
  readNumberInputText,
  validateNumber,
} from './number-validation'
import SplitInputFrame from './split-input-frame.vue'
import { useFieldDraft } from './use-field-draft'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  allowEmpty?: boolean
  /** 追加操作打开时，高亮整个数字控件的外框。 */
  appendExpanded?: boolean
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
  presets?: readonly number[]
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
const presetsOpen = ref(false)
const presetOptions = computed(() => {
  return (props.presets ?? [])
    .filter((value) => !validateNumber(value, props))
    .map((value) => {
      return {
        label: props.suffix ? `${value} ${props.suffix}` : String(value),
        value,
      }
    })
})
const hasPresets = computed(() => presetOptions.value.length > 0)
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

function choosePreset(value: unknown): void {
  if (typeof value !== 'number') {
    return
  }
  text = undefined
  apply(value)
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
    <split-input-frame
      data-part="number-field__controls"
      :data-presets="hasPresets || undefined"
      :disabled="disabled"
      :expanded="hasPresets ? presetsOpen : appendExpanded"
      :status="error ? 'error' : undefined"
      :size="size"
    >
      <div class="min-w-0 flex-1" @input.capture="readInput">
        <t-input-number
          :key="revision"
          v-control-attributes="{
            'aria-label':
              ariaLabel ?? ($attrs['aria-label'] as string | undefined),
          }"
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
      <template v-if="hasPresets || $slots.append" #append>
        <popup-layer-select
          v-if="hasPresets"
          v-control-attributes="{
            'aria-label': trans('designer.fieldNumber.presetsLabel'),
            'aria-expanded': String(presetsOpen),
          }"
          data-part="number-presets"
          borderless
          :disabled="disabled || readonly"
          :model-value="model"
          :options="presetOptions"
          :popup-props="{
            overlayInnerStyle: {
              minWidth: 'var(--designer-control-width-compact-number)',
              width: 'max-content',
            },
          }"
          :size="size"
          @popup-visible-change="presetsOpen = $event"
          @update:model-value="choosePreset"
        >
          <template #valueDisplay>
            <span aria-hidden="true"></span>
          </template>
          <template #suffixIcon>
            <icon name="chevron-down" class="size-3.5" />
          </template>
        </popup-layer-select>
        <slot v-else name="append" />
      </template>
    </split-input-frame>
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
[data-presets] {
  max-inline-size: var(--designer-control-width-compact-number);
}
[data-joined] :deep(.t-input-number) {
  display: flex;
  width: 100%;
  min-width: 0;
}
[data-joined] :deep(.t-input-number .t-input) {
  padding-inline: 4px;
}
[data-joined] :deep(.t-input-number input) {
  text-align: end;
  font-variant-numeric: tabular-nums;
}
[data-part='number-presets'] {
  width: 100%;
}
[data-part='number-presets'] :deep(.t-input) {
  position: relative;
  justify-content: center;
  padding-inline: 0;
}
[data-part='number-presets'] :deep(.t-input__prefix) {
  display: none;
}
[data-part='number-presets'] :deep(.t-input__inner) {
  position: absolute;
  inset: 0;
  height: 100%;
  margin: 0;
  opacity: 0;
}
[data-part='number-presets'] :deep(.t-input__suffix-icon) {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  margin: 0;
  pointer-events: none;
  color: inherit;
}
[data-has-suffix='true'] :deep(.t-input__suffix:not(.t-input__suffix-icon)) {
  flex: none;
  white-space: nowrap;
  overflow-wrap: normal;
}
[data-has-suffix='true']
  :deep(input + .t-input__suffix:not(.t-input__suffix-icon)) {
  margin-inline-start: var(--spacing);
}
</style>
