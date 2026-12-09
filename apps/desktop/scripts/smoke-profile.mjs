import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'

/** 选择冒烟测试使用的本机临时端口。 */
export async function selectSmokePort() {
  const listener = createServer()
  await new Promise((resolve, reject) => {
    listener.once('error', reject)
    listener.listen(0, '127.0.0.1', resolve)
  })
  try {
    const address = listener.address()
    if (!address || typeof address === 'string') {
      throw new Error('Could not select a test port')
    }
    return address.port
  } finally {
    await new Promise((resolve, reject) =>
      listener.close((error) => (error ? reject(error) : resolve())),
    )
  }
}

/** 写入旧版连接设置，以便在隔离资料中验证首次启动及配置导入。 */
export async function prepareSmokeProfile(directory, port) {
  await mkdir(directory, { recursive: true })
  await writeFile(
    join(directory, 'connection.json'),
    JSON.stringify({
      certificatePath: '',
      host: '127.0.0.1',
      keyPath: '',
      port,
    }),
  )
}
