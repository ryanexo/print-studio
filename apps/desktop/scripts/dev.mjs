import electron from 'electron'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const server = await createServer({
  server: { cors: false, host: '127.0.0.1', port: 0, strictPort: true },
})

try {
  await server.listen()
  const address = server.httpServer?.address()
  if (!address || typeof address === 'string') {
    throw new Error('Vite did not start a local development server')
  }

  const origin = `http://127.0.0.1:${address.port}`
  console.log(`Print Studio renderer: ${origin}`)
  const child = spawn(electron, ['.'], {
    env: { ...process.env, PRINT_STUDIO_DEV_ORIGIN: origin },
    stdio: 'inherit',
  })

  /** 终止开发客户端，随后关闭 Vite 和文件监听。 */
  function stop() {
    child.kill()
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  try {
    process.exitCode = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)))
    })
  } finally {
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
  }
} finally {
  await server.close()
}
