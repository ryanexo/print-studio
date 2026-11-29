import type { MaybeRefOrGetter } from 'vue'

import { useTimeoutFn } from '@vueuse/core'
import { computed, ref, toValue } from 'vue'

import { trans } from '../locales/runtime'
import { useInteraction } from '../services/interaction'

/** 复制当前服务地址，并在对应地址上短暂显示成功反馈。 */
export function useCopyServiceAddress(
  address: MaybeRefOrGetter<string | undefined>,
) {
  const { message } = useInteraction()
  const copiedAddress = ref<string>()
  const copied = computed(
    () =>
      copiedAddress.value !== undefined &&
      copiedAddress.value === toValue(address),
  )
  const { start: resetCopied } = useTimeoutFn(
    () => {
      copiedAddress.value = undefined
    },
    1500,
    { immediate: false },
  )

  /** 复制触发时的地址，失败时显示本地化提示。 */
  async function copyAddress(): Promise<void> {
    const url = toValue(address)
    if (!url) {
      return
    }
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      await message.warning(trans('client.connection.copyFailed'))
      return
    }
    copiedAddress.value = url
    resetCopied()
  }

  return { copied, copyAddress }
}
