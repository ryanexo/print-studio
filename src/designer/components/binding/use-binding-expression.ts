import { computed, ref, watch } from 'vue'

import type { DataSource, DataSourceField } from '@/core/types'

import { findBindingField } from '@/core/data-source-path'
import { documentVariableRegistry } from '@/core/document-variables'

import { bindingPresets } from './binding-presets'

export function useBindingExpression(
  options: {
    initialPath?: string
    mode?: 'collection' | 'field'
    relativeTo?: string
    sources: DataSource[]
  },
  onSourceSelect: (source: DataSource) => void,
) {
  const selectedPath = ref('')
  const selectedField = ref<DataSourceField | null>(null)
  const presetKey = ref('original')
  const unsupportedFormat = ref(false)
  const rejectedHintKey = ref('')
  const rejectedField = ref<DataSourceField | null>(null)
  const allowsFormatting = computed(
    () => options.mode !== 'collection' && !options.relativeTo,
  )
  const expression = computed(() => {
    const preset = bindingPresets.find((entry) => entry.key === presetKey.value)
    return allowsFormatting.value && preset?.expression && selectedPath.value
      ? `${selectedPath.value} | ${preset.expression}`
      : selectedPath.value
  })
  const canSubmit = computed(() =>
    Boolean(
      selectedPath.value && selectedField.value && !unsupportedFormat.value,
    ),
  )

  function canSelect(field: DataSourceField): boolean {
    return options.mode === 'collection'
      ? field.type === 'array'
      : field.type !== 'array' && field.type !== 'object'
  }

  function onSelect(path: string, field: DataSourceField): void {
    rejectedHintKey.value = ''
    rejectedField.value = field
    if (!canSelect(field)) {
      rejectedHintKey.value =
        options.mode === 'collection'
          ? 'designer.bindingPicker.arrayRequiredMessage'
          : 'designer.bindingPicker.scalarRequiredMessage'
      return
    }
    selectedPath.value = path
    selectedField.value = field
    presetKey.value = 'original'
    unsupportedFormat.value = false
  }

  function initializeSelection(value: string): void {
    rejectedHintKey.value = ''
    const normalized = value.trim().replace(/^\{\{\s*|\s*\}\}$/g, '')
    const [path = '', ...formats] = normalized.split('|')
    selectedPath.value = path.trim()
    const format = formats.join('|').trim()
    const preset = bindingPresets.find((entry) => entry.expression === format)
    presetKey.value = preset?.key ?? 'original'
    unsupportedFormat.value =
      !preset || (!allowsFormatting.value && Boolean(format))
    selectedField.value = resolveField()
  }

  function resolveField(): DataSourceField | null {
    const variable = documentVariableRegistry.list().find((definition) => {
      return `$document.${definition.name}` === selectedPath.value
    })
    if (variable && allowsFormatting.value) {
      return {
        label: variable.label(),
        name: variable.name,
        type: variable.type,
      }
    }
    const match = findBindingField(
      options.sources,
      selectedPath.value,
      options.relativeTo,
    )
    if (!match) {
      return null
    }
    onSourceSelect(match.source)
    return canSelect(match.field) ? match.field : null
  }

  function selectPreset(value: unknown): void {
    if (bindingPresets.some((preset) => preset.key === value)) {
      presetKey.value = String(value)
      unsupportedFormat.value = false
    }
  }

  watch(
    () => options.initialPath,
    (value) => {
      initializeSelection(value ?? '')
    },
    { immediate: true },
  )
  watch(
    () => [options.sources, options.mode, options.relativeTo],
    () => {
      selectedField.value = resolveField()
    },
  )

  return {
    allowsFormatting,
    canSubmit,
    expression,
    initializeSelection,
    onSelect,
    presetKey,
    rejectedField,
    rejectedHintKey,
    selectedField,
    selectedPath,
    selectPreset,
    unsupportedFormat,
  }
}
