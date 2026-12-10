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
import { mkdir, mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'

import type { GeneratedTlsFiles } from '../../core/config'

import { DAY_MS } from '../../../shared/preferences'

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
  const output = await mkdtemp(join(directory, 'generated-'))
  const certificatePath = join(output, 'server.pem')
  const keyPath = join(output, 'server-key.pem')
  const rootCertificatePath = join(output, 'print-studio-root.crt')

  /** 清理由本次生成创建的文件，不触碰其他证书。 */
  async function discard(): Promise<void> {
    for (const path of [certificatePath, keyPath, rootCertificatePath]) {
      await rm(path, { force: true })
    }
    await rmdir(output)
  }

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
