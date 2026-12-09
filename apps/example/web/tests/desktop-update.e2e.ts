import type { Page } from '@playwright/test'
import type { DesktopUpdateHandlers } from '@printstack/bridge'
import type { TransportListener } from '@printstack/protocol'

import { expect, test } from '@playwright/test'
import {
  DESKTOP_UPDATE_PRODUCT,
  pairingContract,
  printClientContract,
  registerDesktopUpdate,
} from '@printstack/bridge'
import { ProtocolError, Server } from '@printstack/protocol'

const transferId = 'a'.repeat(32)
const installer = Buffer.from('example installer')
const offer = {
  manifest: JSON.stringify(
    {
      arch: 'x64',
      platform: 'win32',
      product: DESKTOP_UPDATE_PRODUCT,
      schema: 1,
      sha512: 'a'.repeat(128),
      size: installer.length,
      version: '2.0.0',
    },
    null,
    2,
  ),
  signature: Buffer.alloc(64).toString('base64'),
}

async function mockDesktop(page: Page, handlers?: DesktopUpdateHandlers) {
  const server = new Server({
    authenticate: ({ token }) => {
      expect(token).toBe('test-token')
      return { id: 'tester' }
    },
  })
  const unused = () => {
    throw new Error('Unexpected print method')
  }
  server.registerExtension(printClientContract, {
    'print.jobs.cancel': unused,
    'print.jobs.get': unused,
    'print.jobs.list': unused,
    'print.jobs.submit': unused,
    'print.printers.list': unused,
  })
  server.registerExtension(pairingContract, {
    'pairing.pair': ({ code }) => {
      if (code !== '123456') {
        throw new ProtocolError('PAIRING_CODE_REQUIRED')
      }
      return { token: 'test-token' }
    },
  })
  if (handlers) {
    registerDesktopUpdate(server, handlers)
  }
  await page.routeWebSocket('ws://127.0.0.1:17890/v1', (socket) => {
    let listener: TransportListener | undefined
    let closed = false
    socket.onMessage((message) => {
      if (typeof message === 'string') {
        listener?.message(message)
      }
    })
    socket.onClose(() => {
      closed = true
      listener?.close()
    })
    server.acceptConnection({
      bufferedBytes: () => 0,
      close: () => {
        if (!closed) {
          closed = true
          void socket.close()
        }
      },
      send: (text) => socket.send(text),
      subscribe: (value) => {
        listener = value
        return () => {
          listener = undefined
        }
      },
    })
  })
}

async function selectPackage(page: Page, manifest = JSON.stringify(offer)) {
  await page.getByLabel('签名清单（.exe.update.json）').setInputFiles({
    buffer: Buffer.from(manifest),
    mimeType: 'application/json',
    name: 'setup.exe.update.json',
  })
  await page.getByLabel('完整安装包（.exe）').setInputFiles({
    buffer: installer,
    mimeType: 'application/octet-stream',
    name: 'setup.exe',
  })
}

async function pairDesktop(page: Page) {
  await page.getByPlaceholder('六位配对码').fill('123456')
  await page.getByRole('button', { exact: true, name: '授权客户端' }).click()
  await expect(page.getByText('连接状态：已连接并授权')).toBeVisible()
}

test('site delivers signed files after pairing and leaves installation to Desktop', async ({
  page,
}) => {
  let received: Buffer | undefined
  let finished = false
  await mockDesktop(page, {
    'update.append': ({ bytes, offset }) => {
      received = Buffer.from(bytes, 'base64')
      return { offset: offset + received.length }
    },
    'update.cancel': () => ({}),
    'update.check': () => ({ available: true, version: '1.0.0' }),
    'update.finish': () => {
      finished = true
      return {}
    },
    'update.offer': (payload) => {
      expect(payload).toEqual(offer)
      return { status: 'accepted', transferId }
    },
  })
  await page.goto('/')
  await page.getByText('客户端离线升级', { exact: true }).click()
  await expect(page).toHaveURL(/\/desktop-update$/)
  await selectPackage(page)
  const send = page.getByRole('button', { name: '发送升级包' })
  await expect(send).toBeDisabled()
  await pairDesktop(page)
  await send.click()
  const ready = page
    .getByRole('status')
    .filter({ hasText: '客户端已校验升级包' })
  await expect(ready).toContainText('退出并安装')
  await expect(ready).toContainText('更新待安装')
  expect(received).toEqual(installer)
  expect(finished).toBe(true)
})

test('rejects malformed manifests and explains unsupported clients', async ({
  page,
}) => {
  await mockDesktop(page)
  await page.goto('/desktop-update')
  await pairDesktop(page)
  const send = page.getByRole('button', { name: '发送升级包' })
  await selectPackage(page, '{}')
  await send.click()
  await expect(page.getByText(/签名清单格式无效/)).toBeVisible()
  await selectPackage(page, ' '.repeat(17 * 1024))
  await send.click()
  await expect(page.getByText(/签名清单超过大小限制/)).toBeVisible()
  await selectPackage(page)
  await send.click()
  await expect(page.getByText(/此客户端未启用离线升级/)).toBeVisible()
})

test('cancels waiting for desktop approval', async ({ page }) => {
  let offered = false
  await mockDesktop(page, {
    'update.append': () => {
      throw new Error('Upload must wait for approval')
    },
    'update.cancel': () => ({}),
    'update.check': () => ({ available: true, version: '1.0.0' }),
    'update.finish': () => {
      throw new Error('Upload must wait for approval')
    },
    'update.offer': async (_, { signal }) => {
      offered = true
      await new Promise<void>((resolve) =>
        signal.addEventListener('abort', () => resolve(), { once: true }),
      )
      return { status: 'declined' }
    },
  })
  await page.goto('/desktop-update')
  await pairDesktop(page)
  await selectPackage(page)
  const send = page.getByRole('button', { name: '发送升级包' })
  await send.click()
  await expect.poll(() => offered).toBe(true)
  await expect(page.getByText('请在桌面客户端确认接收升级包。')).toBeVisible()
  await page.getByRole('button', { name: '取消发送' }).click()
  await expect(page.getByText('已取消等待或上传。')).toBeVisible()
  await expect(send).toBeEnabled()
})
