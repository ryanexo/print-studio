import { trans } from '@/locales/runtime'

import type { ConnectionState } from './transport'

/** 返回当前语言的连接状态名称。 */
export function connectionStateLabel(state: ConnectionState): string {
  switch (state) {
    case 'connected':
      return trans('client.connection.connected')
    case 'connecting':
      return trans('client.connection.connecting')
    case 'pairing-required':
      return trans('client.connection.pairingRequired')
    default:
      return trans('client.connection.disconnected')
  }
}
