<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type {
  BindingVariable,
  BindingVariableField,
} from '../../../core/binding-expression'
import type { FormatterParam } from '../../../core/binding-formatters'
import type { DecimalDisplayOptions } from '../../../core/binding-number-formats'

import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  bindingFormatterRegistry,
  createDefaultFormatterArgs,
  isFormatterCompatible,
  normalizeFormatterArgs,
} from '../../../core/binding-formatters'
import {
  createDecimalDisplayArgs,
  isDecimalDisplayFormat,
  isExcelPattern,
  parseDecimalDisplayArgs,
} from '../../../core/binding-number-formats'
import { formatValue } from '../../../core/data-context'
import { trans } from '../../../locales/runtime'
import DecimalDisplayFields from '../fields/decimal-display-fields.vue'
import { vControlAttributes } from '../forms/control-attributes'
import DesignerField from '../forms/designer-field.vue'
import ValidatedNumberField from '../forms/validated-number-field.vue'
import HintText from '../ui/hint-text.vue'
import Icon from '../ui/icon.vue'
import {
  getEditableFormatterName,
  getVariableFormatterGroup,
} from './variable-formatter-groups'

const bem = useClassPrefix()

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
const metadataValueClass =
  'inline-block max-w-full align-top wrap-anywhere rounded-sm px-1.5 py-0.5'
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')

const formatterOptions = computed(() => {
  const options = bindingFormatterRegistry
    .listForType(props.field?.type)
    .flatMap((definition) => {
      const group = getVariableFormatterGroup(
        definition.name,
        props.field?.type,
      )
      if (group && group.name !== definition.name) {
        return []
      }
      return [
        {
          label: group?.label?.() ?? definition.label(),
          value: definition.name,
        },
      ]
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
const formatterGroup = computed(() => {
  return getVariableFormatterGroup(
    props.variable.formatter ?? NO_FORMATTER,
    props.field?.type,
  )
})
const selectedFormatter = computed(() => {
  return isIncompatible.value
    ? undefined
    : (formatterGroup.value?.name ?? props.variable.formatter ?? NO_FORMATTER)
})
const variantOptions = computed(() => {
  const variants = formatterGroup.value?.variants
  return (variants?.names ?? []).flatMap((name) => {
    const definition = bindingFormatterRegistry.get(name)
    if (
      !definition ||
      getVariableFormatterGroup(name, props.field?.type) !==
        formatterGroup.value
    ) {
      return []
    }
    const label = variants?.labels?.[name]?.() ?? definition.label()
    return [{ label, value: name }]
  })
})
const paramValues = computed(() => {
  const definition = currentDefinition.value
  return definition
    ? normalizeFormatterArgs(definition, props.variable.args)
    : []
})
const decimalDisplay = computed(() => {
  const name = currentDefinition.value?.name
  return name && isDecimalDisplayFormat(name)
    ? parseDecimalDisplayArgs(name, paramValues.value)
    : undefined
})
const displayExamples = computed(() => {
  if (
    !decimalDisplay.value &&
    (props.field?.type !== 'number' || props.variable.formatter)
  ) {
    return []
  }
  return [12, 1234.5, 1234.56789].map((value) => {
    return {
      display: props.variable.formatter
        ? formatValue(value, props.variable.formatter, paramValues.value)
        : String(value),
      value,
    }
  })
})
const patternIndex = computed(() => {
  return (
    currentDefinition.value?.params.findIndex(
      (param) => param.kind === 'excelPattern',
    ) ?? -1
  )
})
const patternDraft = ref('')
const isInvalidPattern = computed(() => {
  return (
    !isIncompatible.value &&
    patternIndex.value >= 0 &&
    !isExcelPattern(patternDraft.value)
  )
})
const sourceName = computed(() => {
  const source = props.field?.source
  if (!source) {
    return trans('designer.variableText.unresolvedSource')
  }
  if (source.kind === 'document') {
    return trans('designer.documentVariables.sectionTitle')
  }
  return !source.label || source.key === source.label
    ? source.key
    : `${source.label} (${source.key})`
})

function selectFormatter(value: unknown): void {
  const name = String(value ?? NO_FORMATTER)
  if (name === selectedFormatter.value) {
    return
  }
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

function selectVariant(value: unknown): void {
  const option = variantOptions.value.find((variant) => variant.value === value)
  if (!option || option.value === props.variable.formatter) {
    return
  }
  const definition = bindingFormatterRegistry.get(option.value)
  if (!definition) {
    return
  }
  const name = definition.name
  const options = decimalDisplay.value
  // 同一类别下的货币和会计共用符号、小数位与分组设置。
  const args =
    options && isDecimalDisplayFormat(name)
      ? createDecimalDisplayArgs(name, options, paramValues.value[0])
      : createDefaultFormatterArgs(definition)
  emit('update:variable', { args, formatter: name, path: props.variable.path })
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

function updateDecimalDisplay(options: DecimalDisplayOptions): void {
  const name = getEditableFormatterName(
    props.variable.formatter ?? NO_FORMATTER,
    props.field?.type,
  )
  if (name && isDecimalDisplayFormat(name)) {
    emit('update:variable', {
      args: createDecimalDisplayArgs(name, options, paramValues.value[0]),
      formatter: name,
      path: props.variable.path,
    })
  }
}

function commitPattern(index: number): void {
  const value = patternDraft.value.trim()
  if (!isInvalidPattern.value && value !== paramValues.value[index]) {
    updateParam(index, value)
  }
}

function createParamOptions(param: FormatterParam) {
  if (param.kind !== 'select') {
    return []
  }

  return param.options.map((option) => {
    return { label: option.label(), value: option.value }
  })
}

watch(
  () => paramValues.value[patternIndex.value],
  (pattern) => {
    patternDraft.value = pattern ?? ''
  },
  { immediate: true },
)
</script>

<template>
  <div
    class="@container flex max-h-[calc(100dvh-2rem)] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden"
    :class="bem('variable-formatter')"
    role="dialog"
  >
    <div class="flex min-h-0 flex-col gap-2 overflow-y-auto p-3">
      <div
        class="flex items-center gap-1.5 text-xs"
        :class="bem('variable-formatter__heading')"
      >
        <icon name="link" class="h-3.5 w-3.5 text-accent" />
        <strong class="min-w-0 truncate">
          {{ field?.label || trans('designer.variableText.fieldLabel') }}
        </strong>
        <span
          v-if="field?.type"
          class="rounded-sm border border-edge px-1.5 py-px text-caption text-ink-dim"
          :class="bem('variable-formatter__type')"
        >
          {{ trans(`designer.fieldTree.${field.type}`) }}
        </span>
      </div>
      <dl
        class="mb-1 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-2 gap-y-1 rounded-md border border-edge/75 px-2 py-1.5 text-compact text-ink-dim"
      >
        <div class="col-span-2 grid grid-cols-subgrid items-center">
          <dt>{{ trans('designer.variableText.fieldPathLabel') }}</dt>
          <dd class="min-w-0">
            <code
              class="bg-panel-2 text-ink"
              :class="[bem('variable-formatter__path'), metadataValueClass]"
            >
              {{ variable.path }}
            </code>
          </dd>
        </div>
        <div
          data-component="variable-formatter__source"
          class="col-span-2 grid grid-cols-subgrid items-center"
          :class="bem('variable-formatter__source')"
        >
          <dt>{{ trans('designer.variableText.source') }}</dt>
          <dd class="min-w-0">
            <span
              :class="[
                metadataValueClass,
                field
                  ? 'bg-panel-2 text-ink'
                  : 'bg-warning-surface text-warning',
              ]"
              :title="sourceName"
            >
              {{ sourceName }}
            </span>
          </dd>
        </div>
      </dl>

      <div
        class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,var(--designer-control-width-medium)),1fr))] gap-x-3 gap-y-1 [&>[data-component=designer-field]]:m-0"
      >
        <designer-field
          :label="trans('designer.variableText.formatterLabel')"
          stacked
        >
          <t-select
            data-control-width="long"
            :model-value="selectedFormatter"
            :options="formatterOptions"
            :popup-props="popupProps"
            :placeholder="trans('designer.variableText.reselectFormatter')"
            :aria-label="trans('designer.variableText.formatterLabel')"
            @popup-visible-change="onVisibleChange"
            @change="selectFormatter"
          />
        </designer-field>
        <designer-field
          v-if="
            formatterGroup?.variants &&
            !isIncompatible &&
            variantOptions.length > 1
          "
          :label="formatterGroup.variants.label()"
          stacked
        >
          <t-select
            data-control-width="long"
            :model-value="variable.formatter"
            :options="variantOptions"
            :popup-props="popupProps"
            :aria-label="formatterGroup.variants.label()"
            @popup-visible-change="onVisibleChange"
            @change="selectVariant"
          />
        </designer-field>
        <template v-if="currentDefinition && !isIncompatible">
          <designer-field
            v-for="(param, index) in currentDefinition.params"
            :key="`${currentDefinition.name}:${param.key}`"
            :class="{ 'col-span-full': param.kind === 'excelPattern' }"
            :label="param.label()"
            stacked
          >
            <validated-number-field
              v-if="param.kind === 'number'"
              data-control-width="short"
              theme="normal"
              :integer="param.integer"
              :max="param.max"
              :min="param.min"
              :model-value="Number(paramValues[index])"
              :aria-label="param.label()"
              @update:model-value="updateParam(index, $event)"
            />
            <t-select
              v-else-if="param.kind === 'select'"
              data-control-width="long"
              :model-value="paramValues[index]"
              :options="createParamOptions(param)"
              :popup-props="popupProps"
              :aria-label="param.label()"
              @popup-visible-change="onVisibleChange"
              @change="updateParam(index, $event)"
            />
            <template v-else>
              <t-input
                v-model="patternDraft"
                v-control-attributes="{
                  'aria-label': param.label(),
                  'aria-invalid': String(isInvalidPattern),
                }"
                data-control-width="long"
                :status="isInvalidPattern ? 'error' : undefined"
                @blur="commitPattern(index)"
                @enter="commitPattern(index)"
              />
              <hint-text v-if="isInvalidPattern" role="alert" variant="danger">
                {{ trans('designer.formatters.invalidExcelPattern') }}
              </hint-text>
            </template>
          </designer-field>
        </template>
      </div>
      <hint-text v-if="isIncompatible" variant="danger">
        {{ trans('designer.variableText.incompatibleFormatter') }}
      </hint-text>
      <decimal-display-fields
        v-if="decimalDisplay && !isIncompatible"
        :key="variable.formatter"
        :model-value="decimalDisplay"
        @update:model-value="updateDecimalDisplay"
      />
      <div
        v-if="displayExamples.length"
        class="rounded-md bg-panel-2 px-2 py-1.5"
        data-component="variable-formatter__examples"
      >
        <p class="text-xs text-ink-dim">
          {{ trans('designer.formatters.samplePreview') }}
        </p>
        <dl
          class="m-0 grid gap-1 text-xs tabular-nums @min-[19rem]:grid-cols-3"
          aria-live="polite"
        >
          <div
            v-for="example in displayExamples"
            :key="example.value"
            class="min-w-0 wrap-anywhere @max-[19rem]:grid @max-[19rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] @max-[19rem]:gap-1"
          >
            <dt class="text-ink-dim">{{ example.value }}</dt>
            <dd class="m-0 font-medium">{{ example.display }}</dd>
          </div>
        </dl>
      </div>
    </div>

    <div
      class="flex shrink-0 flex-wrap justify-between gap-2 border-t border-edge px-3 py-2"
      :class="bem('variable-formatter__actions')"
    >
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
      <t-button
        theme="primary"
        size="small"
        :disabled="isInvalidPattern"
        @click="emit('close')"
      >
        {{ trans('designer.variableText.done') }}
      </t-button>
    </div>
  </div>
</template>
