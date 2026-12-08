<script setup lang="ts">
import { computed, shallowRef } from 'vue'

import type { DecimalDisplayOptions } from '../../../core/binding-number-formats'

import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { MAX_DECIMAL_DIGITS } from '../../../core/decimal-value'
import { trans } from '../../../locales/runtime'
import ValidatedNumberField from '../forms/validated-number-field.vue'
import FieldBoolean from './field-boolean.vue'

type DecimalMode = 'fixed' | 'maximum' | 'range' | 'unlimited'
const modes: DecimalMode[] = ['fixed', 'maximum', 'range', 'unlimited']
const model = defineModel<DecimalDisplayOptions>({ required: true })
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const lastEdit = shallowRef<{
  mode: DecimalMode
  value: DecimalDisplayOptions
}>()
const modeOptions = computed(() => {
  return modes.map((value) => {
    return { label: trans(`designer.decimalMode.${value}`), value }
  })
})
const mode = computed<DecimalMode>(() => {
  const { maxFractionDigits: max, minFractionDigits: min } = model.value
  const previous = lastEdit.value
  if (
    previous?.value.maxFractionDigits === max &&
    previous.value.minFractionDigits === min
  ) {
    return previous.mode
  }
  if (max === min) {
    return 'fixed'
  }
  if (min === 0) {
    return max === null ? 'unlimited' : 'maximum'
  }
  return 'range'
})

function updateDigits(
  mode: DecimalMode,
  min: number,
  max: null | number,
): void {
  const value = {
    ...model.value,
    maxFractionDigits: max,
    minFractionDigits: min,
  }
  lastEdit.value = { mode, value }
  model.value = value
}

function selectMode(next: unknown): void {
  if (next === mode.value) {
    return
  }
  const upper = model.value.maxFractionDigits ?? 2
  switch (next) {
    case 'fixed':
      updateDigits(next, upper, upper)
      break
    case 'maximum':
      updateDigits(next, 0, upper)
      break
    case 'range': {
      const lower = model.value.minFractionDigits
      updateDigits(
        next,
        lower,
        Math.min(MAX_DECIMAL_DIGITS, Math.max(lower + 2, upper)),
      )
      break
    }
    case 'unlimited':
      updateDigits(next, 0, null)
  }
}

function updateCount(value: number | undefined): void {
  if (value !== undefined) {
    updateDigits(mode.value, mode.value === 'fixed' ? value : 0, value)
  }
}

function updateMin(value: number | undefined): void {
  if (value !== undefined) {
    const upper = model.value.maxFractionDigits
    updateDigits('range', value, upper === null ? null : Math.max(upper, value))
  }
}

function updateMax(value: number | undefined): void {
  if (value !== undefined) {
    updateDigits('range', Math.min(model.value.minFractionDigits, value), value)
  }
}

function updateGrouping(value: boolean | undefined): void {
  model.value = { ...model.value, useGrouping: value === true }
}
</script>

<template>
  <div
    class="@container flex min-w-0 flex-wrap items-end gap-x-3 gap-y-1"
    data-component="decimal-display-fields"
  >
    <fieldset
      class="m-0 min-w-0 grow basis-[min(100%,var(--designer-control-width-long))] border-0 p-0"
    >
      <legend class="mb-1 p-0 text-xs text-ink-dim">
        {{ trans('designer.formatters.fractionDigits') }}
      </legend>
      <div
        class="grid grid-cols-1 items-start gap-2"
        :class="[
          mode === 'fixed' || mode === 'maximum'
            ? '@min-[10rem]:grid-cols-[repeat(2,minmax(0,var(--designer-control-width-short)))]'
            : '@min-[10rem]:grid-cols-[minmax(0,var(--designer-control-width-short))]',
          mode === 'range' &&
            '@min-[18rem]:grid-cols-[minmax(0,var(--designer-control-width-short))_minmax(0,1fr)] @min-[18rem]:items-end',
        ]"
      >
        <t-select
          :model-value="mode"
          :options="modeOptions"
          :popup-props="popupProps"
          :aria-label="trans('designer.formatters.fractionDigitsMode')"
          @popup-visible-change="onVisibleChange"
          @change="selectMode"
        />
        <validated-number-field
          v-if="mode === 'fixed' || mode === 'maximum'"
          theme="normal"
          integer
          :min="0"
          :max="MAX_DECIMAL_DIGITS"
          :model-value="model.maxFractionDigits ?? undefined"
          :aria-label="trans('designer.formatters.digitsParam')"
          @update:model-value="updateCount"
        />
        <div
          v-else-if="mode === 'range'"
          class="grid gap-2 grid-cols-[repeat(2,minmax(0,var(--designer-control-width-short)))] @max-[10rem]:grid-cols-1"
        >
          <div class="flex min-w-0 flex-col gap-0.5">
            <span class="text-xs text-ink-dim">
              {{ trans('designer.formatters.minFractionDigits') }}
            </span>
            <validated-number-field
              theme="normal"
              integer
              :min="0"
              :max="MAX_DECIMAL_DIGITS"
              :model-value="model.minFractionDigits"
              :aria-label="trans('designer.formatters.minFractionDigits')"
              @update:model-value="updateMin"
            />
          </div>
          <div class="flex min-w-0 flex-col gap-0.5">
            <span class="text-xs text-ink-dim">
              {{ trans('designer.formatters.maxFractionDigits') }}
            </span>
            <validated-number-field
              theme="normal"
              integer
              :min="0"
              :max="MAX_DECIMAL_DIGITS"
              :model-value="model.maxFractionDigits ?? undefined"
              :placeholder="trans('designer.decimalMode.unlimited')"
              :aria-label="trans('designer.formatters.maxFractionDigits')"
              @update:model-value="updateMax"
            />
          </div>
        </div>
      </div>
    </fieldset>
    <field-boolean
      :label="trans('designer.formatters.useGrouping')"
      :model-value="model.useGrouping"
      @update:model-value="updateGrouping"
    />
  </div>
</template>
