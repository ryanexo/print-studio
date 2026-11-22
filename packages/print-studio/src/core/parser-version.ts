/** 文档未声明解析器版本时的缺省版本号。 */
export const INITIAL_PARSER_VERSION = '1.0.0'

/** 解析文档声明的解析器版本：缺省回落 {@link INITIAL_PARSER_VERSION}，空白或非字符串抛 `Error`。 */
export function resolveParserVersion(value: unknown): string {
  if (value === undefined) {
    return INITIAL_PARSER_VERSION
  }
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('Invalid parser version')
  }
  return value
}
