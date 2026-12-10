import 'reflect-metadata'
import {
  AuthorityKeyIdentifierExtension,
  BasicConstraintsExtension,
  ExtendedKeyUsage,
  ExtendedKeyUsageExtension,
  KeyUsageFlags,
  KeyUsagesExtension,
  SubjectAlternativeNameExtension,
  SubjectKeyIdentifierExtension,
  X509CertificateGenerator,
} from '@peculiar/x509'
import { KeyObject, randomUUID } from 'node:crypto'
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  realpath,
  rm,
  rmdir,
  writeFile,
} from 'node:fs/promises'
import { isIP } from 'node:net'
import { networkInterfaces } from 'node:os'
import { join, relative, resolve } from 'node:path'

import type {
  GeneratedTlsFiles,
  GeneratedTlsInventory,
  GeneratedTlsStorage,
} from '../../core/config'

import { DAY_MS } from '../../../shared/preferences'

const serverFile = 'server.pem'
const privateKeyFile = 'server-key.pem'
const rootFile = 'print-studio-root.crt'
const generatedFiles = [serverFile, privateKeyFile, rootFile] as const
const generatedDirectory = /^generated-[a-zA-Z0-9]{6}$/

/** 判断文件操作是否遇到预期的系统错误。 */
function hasCode(error: unknown, ...codes: string[]): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string' &&
    codes.includes(error.code)
  )
}

/** 检查文件本身，不沿符号链接或目录联接访问。 */
async function entryAt(path: string) {
  try {
    return await lstat(path)
  } catch (error) {
    if (!hasCode(error, 'ENOENT')) {
      throw error
    }
  }
}

/** 返回当前受管根目录；拒绝把受管根目录重定向到外部。 */
async function storageRoot(directory: string): Promise<string | undefined> {
  const entry = await entryAt(directory)
  if (!entry) {
    return undefined
  }
  if (!entry.isDirectory() || entry.isSymbolicLink()) {
    throw new Error('TLS 资料目录不是普通文件夹')
  }
  return realpath(directory)
}

/** 只删除生成器使用的普通文件，不递归删除目录或跟随链接。 */
async function discardFiles(root: string, output: string): Promise<void> {
  const currentRoot = await storageRoot(root)
  if (!currentRoot || relative(root, currentRoot) !== '') {
    throw new Error('TLS 资料目录已变更，无法安全清理')
  }
  const outputEntry = await entryAt(output)
  if (!outputEntry?.isDirectory()) {
    return
  }
  for (const file of generatedFiles) {
    const path = join(output, file)
    const entry = await entryAt(path)
    if (entry?.isFile()) {
      await rm(path, { force: true })
    }
  }
  try {
    await rmdir(output)
  } catch (error) {
    if (!hasCode(error, 'ENOENT', 'ENOTEMPTY', 'EEXIST')) {
      throw error
    }
  }
}

/** 收集浏览器可用于连接的监听地址、回环地址和网卡 IP。 */
function certificateAddresses(host: string): Set<string> {
  const addresses = new Set(['127.0.0.1', '::1', host])
  for (const entries of Object.values(networkInterfaces())) {
    for (const { address } of entries ?? []) {
      if (isIP(address) && !address.includes('%')) {
        addresses.add(address)
      }
    }
  }
  return addresses
}

/** 签发供本机监听使用的服务端证书；根证书私钥不允许导出。 */
async function issueCertificate(addresses: ReadonlySet<string>): Promise<{
  certificate: string
  privateKey: string
  rootCertificate: Uint8Array
}> {
  const algorithm = {
    hash: 'SHA-256',
    modulusLength: 2048,
    name: 'RSASSA-PKCS1-v1_5',
    publicExponent: new Uint8Array([1, 0, 1]),
  }
  const [rootKeys, serverKeys] = await Promise.all([
    crypto.subtle.generateKey(algorithm, false, ['sign', 'verify']),
    crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']),
  ])
  const now = Date.now()
  const validity = {
    notAfter: new Date(now + 365 * DAY_MS),
    notBefore: new Date(now - DAY_MS),
  }
  const root = await X509CertificateGenerator.createSelfSigned({
    ...validity,
    extensions: [
      new BasicConstraintsExtension(true, 0, true),
      new KeyUsagesExtension(KeyUsageFlags.keyCertSign, true),
      await SubjectKeyIdentifierExtension.create(rootKeys.publicKey),
    ],
    keys: rootKeys,
    name: `CN=Print Studio Local TLS ${randomUUID().slice(0, 8)}`,
  })
  const server = await X509CertificateGenerator.create({
    ...validity,
    extensions: [
      new BasicConstraintsExtension(false, undefined, true),
      new KeyUsagesExtension(
        KeyUsageFlags.digitalSignature | KeyUsageFlags.keyEncipherment,
        true,
      ),
      new ExtendedKeyUsageExtension([ExtendedKeyUsage.serverAuth]),
      new SubjectAlternativeNameExtension([
        { type: 'dns', value: 'localhost' },
        ...[...addresses].map((value) => {
          return { type: 'ip' as const, value }
        }),
      ]),
      await AuthorityKeyIdentifierExtension.create(rootKeys.publicKey),
    ],
    issuer: root.subjectName,
    publicKey: serverKeys.publicKey,
    signingKey: rootKeys.privateKey,
    subject: 'CN=Print Studio',
  })
  const privateKey = KeyObject.from(serverKeys.privateKey)
    .export({ format: 'pem', type: 'pkcs8' })
    .toString()

  return {
    certificate: server.toString('pem'),
    privateKey,
    rootCertificate: new Uint8Array(root.rawData),
  }
}

/** 生成独立的 TLS 文件；只保存服务端私钥和两张公开证书。 */
export async function generateTlsCertificate(
  directory: string,
  host: string,
): Promise<GeneratedTlsFiles> {
  const { certificate, privateKey, rootCertificate } = await issueCertificate(
    certificateAddresses(host),
  )
  await mkdir(directory, { mode: 0o700, recursive: true })
  const root = await storageRoot(directory)
  if (!root) {
    throw new Error('TLS 资料目录不存在')
  }
  const output = await mkdtemp(join(root, 'generated-'))
  const certificatePath = join(output, serverFile)
  const keyPath = join(output, privateKeyFile)
  const rootCertificatePath = join(output, rootFile)
  const discard = () => discardFiles(root, output)

  try {
    await writeFile(certificatePath, certificate, { flag: 'wx' })
    await writeFile(keyPath, privateKey, { flag: 'wx', mode: 0o600 })
    await writeFile(rootCertificatePath, rootCertificate, {
      flag: 'wx',
    })
  } catch (error) {
    try {
      await discard()
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        '生成证书失败且未能清理文件',
        { cause: cleanupError },
      )
    }
    throw error
  }
  return { certificatePath, discard, keyPath, rootCertificatePath }
}

/** 解析用户配置中的路径别名，防止删除仍被连接引用的受管文件。 */
async function configuredPaths(path: string): Promise<string[]> {
  if (!path) {
    return []
  }
  const paths = [resolve(path)]
  try {
    paths.push(await realpath(path))
  } catch (error) {
    if (!hasCode(error, 'ENOENT', 'ENOTDIR')) {
      throw error
    }
  }
  return paths
}

/** 识别当前和旧版本的生成目录，不将自备文件、链接或其他资料作为清理目标。 */
export function createGeneratedTlsStorage(
  directory: string,
): GeneratedTlsStorage {
  return {
    generate: (host) => generateTlsCertificate(directory, host),
    async inspect(config): Promise<GeneratedTlsInventory> {
      const inventory: GeneratedTlsInventory = { discard: [], inUse: false }
      const root = await storageRoot(directory)
      if (!root) {
        return inventory
      }
      let configured: [string[], string[]] | undefined
      for (const entry of await readdir(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !generatedDirectory.test(entry.name)) {
          continue
        }
        const output = join(root, entry.name)
        const outputEntry = await entryAt(output)
        if (!outputEntry?.isDirectory()) {
          continue
        }
        const present = await Promise.all(
          generatedFiles.map(async (file) => {
            const fileEntry = await entryAt(join(output, file))
            return fileEntry?.isFile()
          }),
        )
        const [hasServer, hasKey, hasRoot] = present
        if (!present.some(Boolean)) {
          continue
        }
        inventory.discard.push(() => discardFiles(root, output))
        configured ??= await Promise.all([
          configuredPaths(config.certificatePath),
          configuredPaths(config.keyPath),
        ])
        const [certificates, keys] = configured
        const references = (
          paths: string[],
          file: (typeof generatedFiles)[number],
        ) => paths.some((path) => relative(path, join(output, file)) === '')
        inventory.inUse ||= generatedFiles.some(
          (file) => references(certificates, file) || references(keys, file),
        )
        if (
          hasServer &&
          hasKey &&
          references(certificates, serverFile) &&
          references(keys, privateKeyFile)
        ) {
          inventory.guide = {
            ...(hasRoot ? { certificatePath: join(output, rootFile) } : {}),
            directory: output,
          }
        }
      }
      return inventory
    },
  }
}
