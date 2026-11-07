import { computed, ref } from 'vue'

import type { DataSourceField } from '@/core/types'

import { sampleFromFields } from '@/core/data-source'
import { trans } from '@/locales/runtime'

export function useDataSourceSample(options: {
  fields: () => DataSourceField[]
  sourceKey: () => string
}) {
  const sampleJson = ref('')
  const sampleErrorKey = ref('')
  const sampleErrorDetail = ref('')
  const sampleFeedback = ref('')
  const previewJson = computed(() => {
    let value: unknown = sampleFromFields(options.fields())
    if (sampleJson.value.trim()) {
      try {
        value = JSON.parse(sampleJson.value) as unknown
      } catch {
        return trans('designer.dataSourceDialog.previewInvalidHint')
      }
    }

    return JSON.stringify(
      { [options.sourceKey().trim() || 'data']: value },
      null,
      2,
    )
  })

  function clearSampleFeedback(): void {
    sampleErrorKey.value = ''
    sampleErrorDetail.value = ''
    sampleFeedback.value = ''
  }

  function resetSample(value?: unknown): void {
    sampleJson.value = value === undefined ? '' : JSON.stringify(value, null, 2)

    clearSampleFeedback()
  }

  function parseSample(): null | { value: unknown } {
    clearSampleFeedback()

    const text = sampleJson.value.trim()
    if (!text) {
      sampleErrorKey.value = 'designer.dataSourceDialog.emptySampleMessage'
      return null
    }

    try {
      return { value: JSON.parse(text) as unknown }
    } catch (error) {
      sampleErrorKey.value = 'designer.dataSourceDialog.jsonParseFailedMessage'
      sampleErrorDetail.value = error instanceof Error ? error.message : ''
      return null
    }
  }

  function validateSample(format: boolean): void {
    const parsed = parseSample()
    if (!parsed) {
      return
    }

    if (format) {
      sampleJson.value = JSON.stringify(parsed.value, null, 2)
    }

    sampleFeedback.value = 'designer.dataSourceDialog.sampleValidHint'
  }

  function generateSample(): void {
    resetSample(sampleFromFields(options.fields()))
    sampleFeedback.value = 'designer.dataSourceDialog.sampleGeneratedHint'
  }

  return {
    clearSampleFeedback,
    generateSample,
    parseSample,
    previewJson,
    resetSample,
    sampleErrorDetail,
    sampleErrorKey,
    sampleFeedback,
    sampleJson,
    validateSample,
  }
}
