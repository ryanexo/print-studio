import { createPrintClient, PrintClientError } from '@printstack/print-client'
import { onBeforeUnmount, ref, shallowRef } from 'vue'

import { trans } from '../locales'

export function useDesktopPrint() {
  const client = createPrintClient({ account: trans('app.demo') })
  const state = shallowRef(client.state)
  const connectionError = ref('')
  const needsCode = ref(false)
  const unsubscribe = client.subscribe((next) => {
    state.value = next
  })

  async function connect(code?: string): Promise<void> {
    connectionError.value = ''
    try {
      if (code === undefined) {
        await client.connect()
      } else {
        await client.pair(code)
      }
      needsCode.value = false
    } catch (error) {
      if (
        error instanceof PrintClientError &&
        ['PAIRING_CODE_REQUIRED', 'PAIRING_INVALID'].includes(error.code)
      ) {
        needsCode.value = true
        connectionError.value = trans(
          error.code === 'PAIRING_INVALID'
            ? 'desktop.codeInvalid'
            : 'desktop.codeHint',
        )
        return
      }
      needsCode.value = false
      connectionError.value =
        error instanceof Error ? error.message : String(error)
    }
  }

  onBeforeUnmount(() => {
    unsubscribe()
    client.dispose()
  })

  return { client, connect, connectionError, needsCode, state }
}
