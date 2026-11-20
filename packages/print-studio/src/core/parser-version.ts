export const INITIAL_PARSER_VERSION = '1.0.0'

export function resolveParserVersion(value: unknown): string {
  if (value === undefined) {
    return INITIAL_PARSER_VERSION
  }
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('Invalid parser version')
  }
  return value
}
