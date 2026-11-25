import { createDesktopClient } from '@printstack/print-protocol/web'
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

import { trans } from '../locales'

export function useDesktopPrint() {
  const client = createDesktopClient()
  const snapshot = shallowRef(client.getStatus())
  const pairing = ref(false)
  const pairingError = ref('')
  const credentialsNotSaved = ref(false)
  const unsubscribe = client.subscribe((status) => {
    snapshot.value = status
  })

  async function connect(): Promise<void> {
    try {
      await client.connect()
    } catch {
      // The SDK publishes connection failures and schedules retries.
    }
  }

  async function pair(code: string): Promise<void> {
    if (pairing.value || snapshot.value.state !== 'pairing-required') {
      return
    }

    pairing.value = true
    pairingError.value = ''
    credentialsNotSaved.value = false
    try {
      const { persisted } = await client.pair(code, trans('app.demo'))
      credentialsNotSaved.value = !persisted
    } catch (error) {
      pairingError.value =
        error instanceof Error ? error.message : String(error)
    } finally {
      pairing.value = false
    }
  }

  onMounted(connect)
  onBeforeUnmount(() => {
    unsubscribe()
    client.dispose()
  })

  return {
    client,
    connect,
    credentialsNotSaved,
    pair,
    pairing,
    pairingError,
    snapshot,
  }
}
