import { computed, ref, watch } from 'vue'

import type { DataSource, DataSourceField } from '../../../core/types'

import { sourceAsField } from '../../../core/data-source'
import { findBindingField } from '../../../core/data-source-path'
import { documentVariableRegistry } from '../../../core/document-variables'
import { bindingPresets, listPresetsForType } from './binding-presets'

export function useBindingExpression(
  options: {
    initialPath?: string
    mode?: 'collection' | 'field'
    relativeTo?: string
    sources: DataSource[]
  },
  onSourceSelect: (source: DataSource) => void,
  getActiveSource: () => DataSource | null,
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
  /** 仅提供与所选字段类型兼容的格式预设 */
  const availablePresets = computed(() =>
    listPresetsForType(selectedField.value?.type),
  )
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
      if (options.mode === 'collection') {
        selectedPath.value = ''
        selectedField.value = null
        unsupportedFormat.value = false
      }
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
    rejectedField.value = null
    const activeSource = getActiveSource()
    if (
      !normalized &&
      options.mode === 'collection' &&
      !options.relativeTo &&
      activeSource?.type === 'array'
    ) {
      onSelect(activeSource.key, sourceAsField(activeSource))
      return
    }
    const [path = '', ...formats] = normalized.split('|')
    selectedPath.value = path.trim()
    const format = formats.join('|').trim()
    const preset = bindingPresets.find((entry) => entry.expression === format)
    presetKey.value = preset?.key ?? 'original'
    selectedField.value = resolveField()
    unsupportedFormat.value =
      !preset ||
      (!allowsFormatting.value && Boolean(format)) ||
      !availablePresets.value.includes(preset)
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
    if (availablePresets.value.some((preset) => preset.key === value)) {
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
    availablePresets,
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
