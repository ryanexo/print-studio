import type { Server } from 'node:http'

import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'

/** 在独立来源上提供构建后的浏览器 SDK。 */
export async function serveBrowserClient(): Promise<{
  close(): Promise<void>
  url: string
}> {
  const require = createRequire(import.meta.url)
  const script = await readFile(
    require.resolve('@printstack/bridge/browser/bridge.es.js'),
  )
  const server: Server = createServer((request, response) => {
    if (request.url === '/bridge.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript' })
      response.end(script)
      return
    }
    response.writeHead(200, { 'Content-Type': 'text/html' })
    response.end('<!doctype html><title>Browser Bridge test</title>')
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string')
    throw new Error('Missing HTTP port')
  return {
    close: () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
    url: `http://127.0.0.1:${address.port}`,
  }
}
