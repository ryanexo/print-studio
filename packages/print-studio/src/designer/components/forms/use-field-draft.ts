import { ref } from 'vue'

/**
 * 管理被拒绝的表单草稿：提交时显示错误并刷新编辑控件，以恢复当前模型值。
 *
 * @example
 * ```ts
 * const draft = useFieldDraft()
 * if (draft.accept(validate(value))) model.value = value
 * // 失焦时调用 draft.finish()，将 draft.revision 用作控件的 key。
 * ```
 */
export function useFieldDraft() {
  const error = ref('')
  const revision = ref(0)
  let pendingError = ''

  function accept(message = ''): boolean {
    pendingError = message
    error.value = ''
    return !message
  }

  function finish(): void {
    if (pendingError) {
      error.value = pendingError
      pendingError = ''
      revision.value += 1
    }
  }

  function reset(): void {
    pendingError = ''
    error.value = ''
    revision.value += 1
  }

  return { accept, error, finish, reset, revision }
}
