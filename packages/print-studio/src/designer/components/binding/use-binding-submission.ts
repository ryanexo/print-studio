import type { Ref } from 'vue'

import { nextTick, ref, watch } from 'vue'

type BindingApplyMode = 'append' | 'replace'

export function useBindingSubmission(options: {
  canSubmit: Ref<boolean>
  expression: Ref<string>
  needsReplaceConfirmation: () => boolean
  onApply: (path: string, mode: BindingApplyMode) => void
  onInvalid: () => void
}) {
  const visible = ref(true)
  const confirmingReplace = ref(false)

  function setConfirmingReplace(value: boolean): void {
    confirmingReplace.value = value
  }

  async function apply(mode: BindingApplyMode): Promise<void> {
    const path = options.expression.value.trim()
    visible.value = false
    await nextTick()
    options.onApply(path, mode)
  }

  function submit(mode: BindingApplyMode): void {
    if (!options.canSubmit.value) {
      options.onInvalid()
      return
    }
    if (mode === 'replace' && options.needsReplaceConfirmation()) {
      setConfirmingReplace(true)
      return
    }
    void apply(mode)
  }

  function confirmReplace(): void {
    setConfirmingReplace(false)
    if (options.canSubmit.value) {
      void apply('replace')
    }
  }

  watch(
    [options.expression, options.canSubmit],
    () => {
      setConfirmingReplace(false)
    },
    { flush: 'sync' },
  )

  return {
    confirmingReplace,
    confirmReplace,
    setConfirmingReplace,
    submit,
    visible,
  }
}
