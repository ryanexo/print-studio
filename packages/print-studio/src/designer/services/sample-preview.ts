import type { SchemaFieldType } from '../../core/types'

export const SAMPLE_PREVIEW_TEXT_LIMIT = 200
export const SAMPLE_PREVIEW_FORMAT_LIMIT = 4096

/** 示例数据单值预览摘要，用于数据绑定界面展示字段值状态与截断文本。 */
export interface SamplePreview {
  /** 当 `kind` 为 `'array'` 时的数组元素数量 */
  count?: number
  /** 是否因非文本、超长或类型不匹配而跳过了格式化函数 */
  formattingSkipped: boolean
  /** 值的分类结果 */
  kind:
    | 'array'
    | 'emptyString'
    | 'missing'
    | 'null'
    | 'object'
    | 'text'
    | 'unsupported'
  /** 当文本超出 `SAMPLE_PREVIEW_TEXT_LIMIT` 被截断时的原始字符长度 */
  length?: number
  /** 可直接展示的预览文本（非文本类型时为空字符串） */
  text: string
  /** 实际值与 `expectedType` 声明的字段类型是否不匹配 */
  typeMismatch: boolean
}

/** 生成示例数据预览摘要的选项。 */
export interface SamplePreviewOptions {
  /** 字段树声明的期望字段类型，用于检测类型不匹配 */
  expectedType?: SchemaFieldType
  /** 可选的值格式化函数，仅在文本值未超长且类型匹配时调用 */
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
