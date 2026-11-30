import type { SchemaFieldType } from '../../core/types'

export const SAMPLE_PREVIEW_TEXT_LIMIT = 200
export const SAMPLE_PREVIEW_FORMAT_LIMIT = 4096

export interface SamplePreview {
  count?: number
  formattingSkipped: boolean
  kind:
    | 'array'
    | 'emptyString'
    | 'missing'
    | 'null'
    | 'object'
    | 'text'
    | 'unsupported'
  length?: number
  text: string
  typeMismatch: boolean
}

export interface SamplePreviewOptions {
  expectedType?: SchemaFieldType
  format?: (value: unknown) => unknown
}

export function createSamplePreview(
  value: unknown,
  options: SamplePreviewOptions = {},
): SamplePreview {
  const preview = summarizeValue(value)
  preview.typeMismatch = isTypeMismatch(value, options.expectedType)

  if (preview.kind !== 'text') {
    preview.formattingSkipped = Boolean(options.format)
    return preview
  }

  const exceedsFormatLimit =
    typeof value === 'string' && value.length > SAMPLE_PREVIEW_FORMAT_LIMIT
  if (exceedsFormatLimit || preview.typeMismatch) {
    preview.formattingSkipped = Boolean(options.format)
    return preview
  }

  if (!options.format) {
    return preview
  }

  return summarizeValue(options.format(value))
}

function summarizeValue(value: unknown): SamplePreview {
  const preview: SamplePreview = {
    formattingSkipped: false,
    kind: 'text',
    text: '',
    typeMismatch: false,
  }

  if (value === undefined) {
    preview.kind = 'missing'
  } else if (value === null) {
    preview.kind = 'null'
  } else if (Array.isArray(value)) {
    preview.kind = 'array'
    preview.count = value.length
  } else if (typeof value === 'object') {
    preview.kind = 'object'
  } else if (value === '') {
    preview.kind = 'emptyString'
  } else if (typeof value === 'string') {
    let end = SAMPLE_PREVIEW_TEXT_LIMIT
    const lastCode = value.charCodeAt(end - 1)
    if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
      end -= 1
    }
    preview.text = value.slice(0, end)
    if (value.length > end) {
      preview.text += '\u2026'
      preview.length = value.length
    }
  } else if (typeof value === 'number' || typeof value === 'boolean') {
    preview.text = String(value)
  } else {
    preview.kind = 'unsupported'
  }

  return preview
}

function isTypeMismatch(
  value: unknown,
  expectedType?: SchemaFieldType,
): boolean {
  if (!expectedType || value == null) {
    return false
  }
  if (expectedType === 'array') {
    return !Array.isArray(value)
  }
  if (expectedType === 'date') {
    return typeof value !== 'string' && typeof value !== 'number'
  }
  if (Array.isArray(value)) {
    return true
  }
  return typeof value !== expectedType
}
