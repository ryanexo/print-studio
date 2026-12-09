import { randomUUID, verify } from 'node:crypto'
import { constants, existsSync } from 'node:fs'
import {
  copyFile,
  mkdir,
  mkdtemp,
  open,
  readFile,
  realpath,
  rename,
  rm,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import semver from 'semver'

import { buildDesktop } from './build-desktop.mjs'
import { signInstaller } from './sign-update.mjs'
import {
  encodeUpdatePublicKey,
  loadUpdateSigningKey,
} from './update-signing-key.mjs'

const usage =
  'Usage: pnpm desktop:publish-update --private-key <path> --destination <directory> [--public-key <OpenSSH .pub path>]'

if (import.meta.main) {
  await runCli()
}

/** 解析命令行选项并在指定目录准备离线升级包。 */
async function runCli() {
  const { values } = parseArgs({
    options: {
      destination: { type: 'string' },
      help: { type: 'boolean' },
      'private-key': { type: 'string' },
      'public-key': { type: 'string' },
    },
  })
  if (values.help) {
    console.log(usage)
    return
  }

  const { destination, 'private-key': privateKeyPath } = values
  if (!privateKeyPath || !destination) {
    throw new Error(usage)
  }
  await publishUpdate(
    privateKeyPath,
    values['public-key'],
    resolve(destination),
  )
}

/** 在独立暂存目录打包签名，并发布到站点静态目录。 */
async function publishUpdate(privateKeyPath, publicKeyPath, destination) {
  const { version } = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url), 'utf8'),
  )
  if (!/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(version)) {
    throw new Error(
      'Offline updates require a stable Desktop version such as 1.3.1',
    )
  }
  const name = `Print Studio Desktop v${version}.exe`
  const installer = join(destination, name)
  const manifest = `${installer}.update.json`
  const entry = join(destination, 'update.json')
  const adjacentPublicKey = `${privateKeyPath}.pub`
  const expectedPublicKey =
    publicKeyPath ??
    (existsSync(adjacentPublicKey) ? adjacentPublicKey : undefined)
  const key = loadUpdateSigningKey(
    await readFile(privateKeyPath),
    expectedPublicKey ? await readFile(expectedPublicKey) : undefined,
  )
  await mkdir(destination, { recursive: true })
  await withPublishLock(destination, async () => {
    for (const target of [installer, manifest]) {
      if (existsSync(target)) {
        throw new Error(
          `Release asset already exists: ${target}. Increase the Desktop version.`,
        )
      }
    }
    await checkCurrentRelease(entry, version, key)
    await withStagingDirectory(async (staging) => {
      buildDesktop(encodeUpdatePublicKey(key), staging)
      const builtExe = join(staging, name)
      await signInstaller(builtExe, key)
      await publishAssets(builtExe, installer, manifest, entry)
    })
  })
  console.log(`Prepared Desktop ${version} update assets in ${destination}`)
}

/** 避免多个发布进程同时检查或修改同一目录的更新入口。 */
async function withPublishLock(destination, action) {
  const path = join(destination, '.update-publish.lock')
  let lock
  try {
    lock = await open(path, 'wx')
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw new Error(
        `A Desktop update publish is already in progress: ${path}`,
      )
    }
    throw error
  }
  try {
    await action()
  } finally {
    await lock.close()
    await rm(path)
  }
}

/** 只在系统临时目录下清理本次创建的暂存目录。 */
async function withStagingDirectory(action) {
  const tempRoot = await realpath(tmpdir())
  const staging = await mkdtemp(join(tempRoot, 'print-studio-update-'))
  try {
    await action(staging)
  } finally {
    const actual = await realpath(staging)
    if (actual === staging && dirname(actual) === tempRoot) {
      await rm(actual, { force: true, recursive: true })
    }
  }
}

/** 拒绝更换已发布入口的签名密钥或回退版本。 */
async function checkCurrentRelease(entry, version, key) {
  let text
  try {
    text = await readFile(entry, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') {
      return
    }
    throw error
  }
  const { manifest, signature } = JSON.parse(text)
  if (
    typeof manifest !== 'string' ||
    typeof signature !== 'string' ||
    !verify(null, Buffer.from(manifest), key, Buffer.from(signature, 'base64'))
  ) {
    throw new Error('The current update entry does not match the signing key')
  }
  const current = JSON.parse(manifest).version
  if (!semver.gt(version, current)) {
    throw new Error(
      `Desktop ${version} must be newer than the published version ${current}`,
    )
  }
}

/** 复制不可覆盖的版本产物，最后原子替换固定入口。 */
async function publishAssets(source, installer, manifest, entry) {
  const pending = `${entry}.${randomUUID()}.tmp`
  const created = []
  try {
    for (const [from, to] of [
      [source, installer],
      [`${source}.update.json`, manifest],
      [manifest, pending],
    ]) {
      await copyFile(from, to, constants.COPYFILE_EXCL)
      created.push(to)
    }
    // Readers must not see the new manifest until both versioned assets exist.
    await rename(pending, entry)
  } catch (error) {
    await Promise.all(created.map((file) => rm(file, { force: true })))
    throw error
  }
}
