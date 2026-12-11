/** 自动换行方式：自然断点、超宽时拆分或任意字符间换行。 */
export type TextWrapMode = 'character' | 'normal' | 'overflow'

/** 缺省或无效配置使用超宽拆分。 */
export function resolveTextWrapMode(value: unknown): TextWrapMode {
  if (value === 'normal' || value === 'character') {
    return value
  }
  return 'overflow'
}

/** 生成文本流的 CSS；开启换行时保留空白和手动换行。 */
export function textWrapCss(
  value: unknown,
  wrap = true,
): Record<string, string> {
  if (!wrap) {
    return { whiteSpace: 'nowrap' }
  }

  const mode = resolveTextWrapMode(value)
  return {
    lineBreak: mode === 'character' ? 'anywhere' : 'auto',
    overflowWrap: mode === 'overflow' ? 'anywhere' : 'normal',
    whiteSpace: 'pre-wrap',
    wordBreak: 'normal',
  }
}
