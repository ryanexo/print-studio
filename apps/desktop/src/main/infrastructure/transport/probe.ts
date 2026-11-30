import { createConnection, createServer } from 'node:net'

import type { ListenerAddress } from '../../../shared/contracts'

/** 验证本机能否连接当前 TCP 监听端口。 */
export function probeListener({ host, port }: ListenerAddress): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port })
    socket.once('connect', () => {
      socket.destroy()
      resolve()
    })
    socket.once('error', reject)
    socket.setTimeout(3000, () => socket.destroy(new Error('监听测试超时')))
  })
}

/** 临时绑定待保存的端点，确认本机能监听后立即释放，不接受业务连接。 */
export function probeListenerBinding({
  host,
  port,
}: ListenerAddress): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => socket.destroy())
    server.once('error', reject)
    server.listen({ exclusive: true, host, port }, () => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  })
}
