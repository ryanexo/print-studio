import { WebSocket } from 'ws'

import type { TextTransport } from '../../rpc/transport.js'

import { closeCodes, toTransportClose } from '../close-codes.js'

/** 将 Node WebSocket 转换为文本传输。 */
export function bindNodeWebSocket(socket: WebSocket): TextTransport {
  socket.on('error', () => socket.terminate())
  return {
    close(reason) {
      if (reason) {
        socket.close(closeCodes.node[reason.kind], reason.message)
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
      function close(code: number, reason: Buffer): void {
        listener.close(toTransportClose({ code, reason: reason.toString() }))
      }
      socket.on('close', close)
      socket.on('message', message)
      return () => {
        socket.off('close', close)
        socket.off('message', message)
      }
    },
  }
}
