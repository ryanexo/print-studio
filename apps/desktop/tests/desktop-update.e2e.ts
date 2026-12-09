import type {
  DesktopUpdateOffer,
  DesktopUpdateUploadResult,
  PrintClient,
} from '@printstack/bridge'

import { expect } from '@playwright/test'
import { DESKTOP_UPDATE_PRODUCT, UPDATE_CHUNK_BYTES } from '@printstack/bridge'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { serveBrowserClient } from './browser-client-site'
import { test } from './desktop-fixture'

declare global {
  interface Window {
    updateTestClient: PrintClient
    updateTestConnect: Promise<string>
    updateTestUpload: Promise<DesktopUpdateUploadResult | { code: string }>
  }
}

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const installer = Buffer.alloc(UPDATE_CHUNK_BYTES + 7, 42)
const currentVersion = '4.5.6'
const nextVersion = '4.5.7'

test.use({
  desktopDevelopmentEnv: {
    PRINT_STUDIO_E2E_UPDATE_PUBLIC_KEY: publicKey
      .export({ format: 'der', type: 'spki' })
      .toString('base64'),
    PRINT_STUDIO_E2E_UPDATE_VERSION: currentVersion,
  },
})

/** 签名覆盖原始清单；测试文件不是可执行程序。 */
function signedOffer(version: string, signer = privateKey): DesktopUpdateOffer {
  const manifest = JSON.stringify({
    arch: 'x64',
    platform: 'win32',
    product: DESKTOP_UPDATE_PRODUCT,
    schema: 1,
    sha512: createHash('sha512').update(installer).digest('hex'),
    size: installer.length,
    version,
  })
  return {
    manifest,
    signature: sign(null, Buffer.from(manifest), signer).toString('base64'),
  }
}

test('verifies and stages a signed browser update without allowing installation', async ({
  browser,
  desktop,
}) => {
  const site = await serveBrowserClient()
  try {
    const page = await browser.newPage()
    const workspace = await desktop.app.firstWindow()
    const updateState = () =>
      workspace.evaluate(() => window.desktop.updates.state())
    await expect.poll(updateState).toEqual({ phase: 'idle' })

    await page.goto(site.url)
    await page.addScriptTag({
      content: `import { createPrintClient } from '/bridge.js'; window.updateTestClient = createPrintClient({ account: 'Offline update E2E', url: 'ws://127.0.0.1:${desktop.port}/v1' });`,
      type: 'module',
    })
    await page.waitForFunction(() => Boolean(window.updateTestClient))
    await page.evaluate(() => {
      const client = window.updateTestClient
      window.updateTestConnect = client.connect().then(() => client.state)
    })
    const pairing = workspace.getByRole('dialog', {
      name: '允许此网页平台连接打印客户端？',
    })
    await pairing.getByRole('button', { name: '允许连接' }).click()
    expect(await page.evaluate(() => window.updateTestConnect)).toBe('ready')

    const startUpload = (offer: DesktopUpdateOffer) =>
      page.evaluate(
        ({ data, offer }) => {
          const bytes = Uint8Array.from(atob(data), (byte) =>
            byte.charCodeAt(0),
          )
          window.updateTestUpload = window.updateTestClient.updates
            .upload(offer, new Blob([bytes]))
            .catch((error: { code: string }) => ({ code: error.code }))
        },
        { data: installer.toString('base64'), offer },
      )
    const uploadResult = () => page.evaluate(() => window.updateTestUpload)

    await startUpload(
      signedOffer(nextVersion, generateKeyPairSync('ed25519').privateKey),
    )
    expect(await uploadResult()).toEqual({ code: 'INVALID_PARAMS' })
    for (const version of [currentVersion, '4.5.5']) {
      await startUpload(signedOffer(version))
      expect(await uploadResult()).toEqual({ status: 'current' })
    }
    expect(await updateState()).toEqual({ phase: 'idle' })

    await startUpload(signedOffer(nextVersion))
    await expect.poll(updateState).toMatchObject({
      origin: site.url,
      phase: 'offered',
      version: nextVersion,
    })
    const offer = workspace.getByRole('dialog', { name: '软件升级' })
    await expect(offer).toContainText(nextVersion)
    await offer.getByRole('button', { name: '接收安装包' }).click()
    expect(await uploadResult()).toEqual({ status: 'ready' })
    const ready = await updateState()
    expect(ready).toMatchObject({
      canInstall: false,
      phase: 'ready',
      version: nextVersion,
    })
    if (ready.phase !== 'ready') throw new Error('Missing verified update')

    const userData = await desktop.app.evaluate(({ app }) =>
      app.getPath('userData'),
    )
    const staged = join(userData, 'offline-update', 'PrintStudio-Update.exe')
    expect(await readFile(staged)).toEqual(installer)
    expect(
      await workspace.evaluate(
        (id) => window.desktop.updates.install(id),
        ready.id,
      ),
    ).toBe('unavailable')
    expect(await updateState()).toEqual(ready)
    await workspace.evaluate(
      (id) => window.desktop.updates.dismiss(id),
      ready.id,
    )
    expect(await updateState()).toEqual({ phase: 'idle' })
    await expect(readFile(staged)).rejects.toMatchObject({ code: 'ENOENT' })
  } finally {
    await site.close()
  }
})
