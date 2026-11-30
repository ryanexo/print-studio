import type { Ref } from 'vue'

import { computed } from 'vue'

import type { DataSource, DataSourceField } from '../../../core/types'

import {
  createChildContext,
  createDataContext,
  resolvePath,
  resolveTemplateString,
  WarningCollector,
} from '../../../core/data-context'
import { createSamplePreview } from '../../services/sample-preview'

export function useBindingPreview(options: {
  expression: Ref<string>
  getRelativeTo: () => string | undefined
  getSources: () => DataSource[]
  selectedField: Ref<DataSourceField | null>
  selectedPath: Ref<string>
  unsupportedFormat: Ref<boolean>
}) {
  const sampleValue = computed(() => {
    const root = Object.fromEntries(
      options.getSources().map((source) => {
        return [source.key, source.sampleData]
      }),
    )
    let context = createDataContext(root)
    const relativeTo = options.getRelativeTo()
    if (relativeTo) {
      const collection = resolvePath(context, relativeTo)
      if (!Array.isArray(collection) || !collection.length) {
        return undefined
      }
      context = createChildContext(context, {
        collectionPath: relativeTo,
        index: 0,
        item: collection[0],
      })
    }
    return resolvePath(context, options.selectedPath.value)
  })
  const previewValue = computed(() => {
    if (!options.selectedField.value) {
      return null
    }
    const suffix = options.expression.value.slice(
      options.selectedPath.value.length,
    )
    return createSamplePreview(sampleValue.value, {
      expectedType: options.selectedField.value.type,
      format:
        suffix && !options.unsupportedFormat.value
          ? (value) =>
              resolveTemplateString(
                `{{ value${suffix} }}`,
                createDataContext({ value }),
                new WarningCollector(),
              )
          : undefined,
    })
  })
  const previewMessageKey = computed(() => {
    const preview = previewValue.value
    if (!preview || preview.kind === 'text') {
      return null
    }
    if (preview.kind === 'array') {
      return preview.count === 0
        ? 'designer.samplePreview.emptyArray'
        : 'designer.samplePreview.array'
    }
    return `designer.samplePreview.${preview.kind}`
  })

  return { previewMessageKey, previewValue, sampleValue }
}
