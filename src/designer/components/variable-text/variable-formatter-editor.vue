<script setup lang="ts">
import { computed } from 'vue'

import type {
  BindingVariable,
  BindingVariableField,
} from '@/core/binding-expression'
import type { FormatterParam } from '@/core/binding-formatters'

import { usePopupLayer } from '@/components/popup-layer/use-popup-layer'
import {
  bindingFormatterRegistry,
  createDefaultFormatterArgs,
  isFormatterCompatible,
  normalizeFormatterArgs,
} from '@/core/binding-formatters'
import { trans } from '@/locales/runtime'

import DesignerField from '../forms/designer-field.vue'
import HintText from '../ui/hint-text.vue'
import Icon from '../ui/icon.vue'

const props = defineProps<{
  field?: BindingVariableField
  variable: BindingVariable
}>()

const emit = defineEmits<{
  close: []
  remove: []
  'update:variable': [value: BindingVariable]
}>()

const NO_FORMATTER = ''
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')

const formatterOptions = computed(() => {
  const options = bindingFormatterRegistry
    .listForType(props.field?.type)
    .map((definition) => {
      return { label: definition.label(), value: definition.name }
    })
  return [
    {
      label: trans('designer.variableText.originalFormat'),
      value: NO_FORMATTER,
    },
    ...options,
  ]
})
const currentDefinition = computed(() => {
  return props.variable.formatter
    ? bindingFormatterRegistry.get(props.variable.formatter)
    : undefined
})
const isIncompatible = computed(() => {
  const name = props.variable.formatter
  return Boolean(name) && !isFormatterCompatible(name ?? '', props.field?.type)
})
const selectedFormatter = computed(() => {
  return isIncompatible.value
    ? undefined
    : (props.variable.formatter ?? NO_FORMATTER)
})
const paramValues = computed(() => {
  const definition = currentDefinition.value
  return definition
    ? normalizeFormatterArgs(definition, props.variable.args)
    : []
})

function selectFormatter(value: unknown): void {
  const name = String(value ?? NO_FORMATTER)
  const definition = bindingFormatterRegistry.get(name)
  if (!name || !definition) {
    emit('update:variable', { args: [], path: props.variable.path })
    return
  }

  emit('update:variable', {
    args: createDefaultFormatterArgs(definition),
    formatter: name,
    path: props.variable.path,
  })
}

function updateParam(index: number, value: unknown): void {
  const definition = currentDefinition.value
  if (!definition) {
    return
  }

  const args = [...paramValues.value]
  args[index] = String(value ?? '')
  emit('update:variable', {
    args: normalizeFormatterArgs(definition, args),
    formatter: definition.name,
    path: props.variable.path,
  })
}

function createParamOptions(param: FormatterParam) {
  if (param.kind !== 'select') {
    return []
  }

  return param.options.map((option) => {
    return { label: option.label(), value: option.value }
  })
}
</script>

<template>
  <div class="variable-formatter" role="dialog">
    <div class="variable-formatter__heading">
      <icon name="link" class="h-3.5 w-3.5 text-accent" />
      <strong class="min-w-0 truncate">
        {{ field?.label ?? variable.path }}
      </strong>
      <span v-if="field?.type" class="variable-formatter__type">
        {{ trans(`designer.fieldTree.${field.type}`) }}
      </span>
    </div>
    <code class="variable-formatter__path">{{ variable.path }}</code>

    <designer-field
      :label="trans('designer.variableText.formatterLabel')"
      stacked
    >
      <t-select
        :model-value="selectedFormatter"
        :options="formatterOptions"
        :popup-props="popupProps"
        :placeholder="trans('designer.variableText.reselectFormatter')"
        :aria-label="trans('designer.variableText.formatterLabel')"
        @popup-visible-change="onVisibleChange"
        @change="selectFormatter"
      />
    </designer-field>
    <hint-text v-if="isIncompatible" variant="danger">
      {{ trans('designer.variableText.incompatibleFormatter') }}
    </hint-text>

    <template v-if="currentDefinition && !isIncompatible">
      <designer-field
        v-for="(param, index) in currentDefinition.params"
        :key="`${currentDefinition.name}:${param.key}`"
        :label="param.label()"
        stacked
      >
        <t-input-number
          v-if="param.kind === 'number'"
          theme="normal"
          :decimal-places="0"
          :max="param.max"
          :min="param.min"
          :model-value="Number(paramValues[index])"
          :aria-label="param.label()"
          @change="updateParam(index, $event)"
        />
        <t-select
          v-else
          :model-value="paramValues[index]"
          :options="createParamOptions(param)"
          :popup-props="popupProps"
          :aria-label="param.label()"
          @popup-visible-change="onVisibleChange"
          @change="updateParam(index, $event)"
        />
      </designer-field>
    </template>

    <div class="variable-formatter__actions">
      <t-button
        theme="danger"
        variant="outline"
        size="small"
        @click="emit('remove')"
      >
        <template #icon>
          <icon name="trash" class="h-3 w-3" />
        </template>
        {{ trans('designer.variableText.removeVariable') }}
      </t-button>
      <t-button theme="primary" size="small" @click="emit('close')">
        {{ trans('designer.variableText.done') }}
      </t-button>
    </div>
  </div>
</template>

<style scoped>
.variable-formatter {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 260px;
  padding: 12px;
}
.variable-formatter__heading {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}
.variable-formatter__type {
  padding: 1px 6px;
  border: 1px solid var(--color-edge);
  border-radius: 3px;
  font-size: 10px;
  color: var(--color-ink-dim);
}
.variable-formatter__path {
  overflow-wrap: anywhere;
  font-size: 11px;
  color: var(--color-ink-dim);
}
.variable-formatter__actions {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
</style>
