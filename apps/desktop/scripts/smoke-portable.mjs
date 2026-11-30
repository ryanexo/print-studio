import { strict as assert } from 'node:assert'
import { execFile, spawn } from 'node:child_process'
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { createConnection } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'

import { prepareSmokeProfile, selectSmokePort } from './smoke-profile.mjs'

/** 检查客户端是否已在测试端口提供服务。 */
function checkConnection(port) {
  return new Promise((resolve, reject) => {
    const connection = createConnection({
      host: '127.0.0.1',
      port,
      timeout: 500,
    })
    connection.once('error', reject)
    connection.once('timeout', () =>
      connection.destroy(new Error('连接测试端口超时')),
    )
    connection.once('connect', () => {
      connection.destroy()
      resolve()
    })
  })
}

/** 启动便携版，等待连接服务可用，随后释放测试进程树。 */
async function startPortable(executable, profile, temporary, port) {
  const child = spawn(executable, [`--user-data-dir=${profile}`], {
    env: {
      ...process.env,
      APPDATA: profile,
      ELECTRON_ENABLE_LOGGING: '1',
      TEMP: temporary,
      TMP: temporary,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  let output = ''
  let launchError
  child.on('error', (error) => {
    launchError = error
  })
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => {
      output += chunk
    })
  }

  try {
    const deadline = Date.now() + 60_000
    while (true) {
      try {
        await checkConnection(port)
        return
      } catch (error) {
        if (launchError || child.exitCode !== null || Date.now() >= deadline) {
          throw new Error(
            `便携版启动失败（退出码 ${child.exitCode}）\n${output}`,
            {
              cause: launchError ?? error,
            },
          )
        }
        await delay(250)
      }
    }
  } finally {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      await promisify(execFile)('taskkill', [
        '/pid',
        String(child.pid),
        '/t',
        '/f',
      ])
    }
  }
}

/** 验证数据库、任务产物及设置分配到各自的用户数据目录。 */
async function checkPortableStorage(directory, theme) {
  for (const name of ['trust.sqlite', 'print-jobs.sqlite']) {
    assert(
      (await stat(join(directory, name))).isFile(),
      `${name} 必须位于用户数据目录`,
    )
  }
  assert((await stat(join(directory, 'artifacts'))).isDirectory())

  const database = new DatabaseSync(join(directory, 'settings.sqlite'), {
    readOnly: true,
  })
  try {
    const statement = database.prepare(
      'SELECT value FROM settings WHERE key = ?',
    )
    const row = statement.get('preferences')
    assert(row, '未找到已保存的偏好')
    assert.equal(
      JSON.parse(row.value).theme,
      theme,
      '未使用该用户数据目录的主题设置',
    )
  } finally {
    database.close()
  }
}

if (process.platform !== 'win32') {
  throw new Error('便携版冒烟测试需要在 Windows 运行')
}

const project = join(import.meta.dirname, '..')
const { build, version } = JSON.parse(
  await readFile(join(project, 'package.json'), 'utf8'),
)
const artifact = join(
  project,
  build.directories.output,
  `${build.productName} ${version}.exe`,
)
const directory = await mkdtemp(join(tmpdir(), 'print-studio-portable-'))
try {
  const executable = join(directory, `${build.productName}.exe`)
  const temporary = join(directory, 'temp')
  await mkdir(temporary)
  await copyFile(artifact, executable)

  for (const theme of ['dark', 'light']) {
    const port = await selectSmokePort()
    const profile = join(directory, `profile-${theme}`)
    await prepareSmokeProfile(profile, port)
    await writeFile(
      join(profile, 'preferences.json'),
      JSON.stringify({ theme }),
    )

    await startPortable(executable, profile, temporary, port)
    await checkPortableStorage(profile, theme)
  }
} finally {
  await rm(directory, {
    force: true,
    maxRetries: 20,
    recursive: true,
    retryDelay: 500,
  })
}
console.log('便携版已在各自的用户数据目录建库并读取对应设置')
