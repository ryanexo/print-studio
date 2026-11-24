import { WebSocket } from 'ws'

import type { TextTransport } from '../../rpc/transport.js'

const closeCodes = { internal: 1011, policy: 1008, protocol: 1002 }

/** 将 Node WebSocket 转换为文本传输。 */
export function bindNodeWebSocket(socket: WebSocket): TextTransport {
  socket.on('error', () => socket.terminate())
  return {
    close(reason) {
      if (reason) {
        socket.close(closeCodes[reason.kind], reason.message)
      } else {
        socket.close()
      }
    },
    send(text) {
      if (socket.readyState !== WebSocket.OPEN) {
        throw new Error('WebSocket is not open')
      }
      socket.send(text)
    },
    subscribe(listener) {
      function message(bytes: { toString(): string }, binary: boolean): void {
        if (binary) {
          socket.close(1003, 'Text messages only')
          return
        }
        if (socket.readyState === WebSocket.OPEN) {
          listener.message(bytes.toString())
        }
      }
      socket.on('close', listener.close)
      socket.on('message', message)
      return () => {
        socket.off('close', listener.close)
        socket.off('message', message)
      }
    },
  }
}
