import { ref } from 'vue'

export function useJsonObjectInput(messages: {
  objectRequired: string
  parseFailed: string
}) {
  const text = ref('')
  const errorKey = ref('')
  const errorDetail = ref('')

  function parse(): null | Record<string, unknown> {
    errorDetail.value = ''
    try {
      const value: unknown = JSON.parse(text.value)
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        errorKey.value = messages.objectRequired
        return null
      }
      errorKey.value = ''
      return value as Record<string, unknown>
    } catch (error) {
      errorKey.value = messages.parseFailed
      errorDetail.value = error instanceof Error ? error.message : ''
      return null
    }
  }

  function reset(value: Record<string, unknown>): void {
    text.value = JSON.stringify(value, null, 2)
    errorKey.value = ''
    errorDetail.value = ''
  }

  return { errorDetail, errorKey, parse, reset, text }
}
