import type { PrintClientHandlers } from '@printstack/bridge'
import type { TransportListener } from '@printstack/protocol'

import { expect, test } from '@playwright/test'
import { registerPrintClient } from '@printstack/bridge'
import { ProtocolError, Server } from '@printstack/protocol'

async function openOrder(
  page: import('@playwright/test').Page,
  route = 'orders',
) {
  await page.goto(`/${route}`)
  await page
    .locator('tbody tr')
    .first()
    .getByRole('button', { exact: true, name: '打印' })
    .click()
  const dialog = page.locator('.t-dialog')
  await expect(dialog.getByText('全部 2 条明细')).toBeVisible()
  return dialog
}

for (const route of ['orders', 'reports']) {
  for (const template of ['工单条码', '入库条码']) {
    test(`${route} previews each order item on its own ${template} label`, async ({
      page,
    }) => {
      const dialog = await openOrder(page, route)
      await dialog.locator('.t-select').first().click()
      await page.getByText(template, { exact: true }).last().click()
      await dialog.getByRole('button', { name: '网页预览' }).click()
      const studio = page.frameLocator('iframe[title="Print Studio"]')
      await expect(studio.locator('html')).toHaveAttribute(
        'theme-mode',
        'light',
      )
      const preview = studio.frameLocator('iframe[data-designer-preview-frame]')
      const pages = preview.locator('[data-print-page]')
      await expect(pages).toHaveCount(2)
      await expect(pages.nth(0).getByText('6900000001001')).toBeAttached()
      await expect(pages.nth(1).getByText('6900000001002')).toBeAttached()
      for (const label of await pages.all()) {
        const logo = label.locator('img').first()
        await expect(logo).toBeAttached()
        await expect
          .poll(() => logo.evaluate((image) => image.naturalWidth))
          .toBeGreaterThan(0)
        await expect(label.getByText('MO202600001')).toBeAttached()
      }
    })
  }
}

test('contract renders every item across pages without losing its terms', async ({
  page,
}) => {
  await page.route('**/api/orders/1', async (route) => {
    const response = await route.fetch()
    const order = await response.json()
    order.details = Array.from({ length: 30 }, (_, index) => {
      return {
        ...order.details[index % order.details.length],
        id: `long-${index}`,
        sku: `LONG-SKU-${String(index + 1).padStart(3, '0')}`,
      }
    })
    await route.fulfill({ json: order, response })
  })
  await page.goto('/orders')
  await page
    .locator('tbody tr')
    .first()
    .getByRole('button', {
      exact: true,
      name: '打印',
    })
    .click()
  const dialog = page.locator('.t-dialog')
  await expect(dialog.getByText('全部 30 条明细')).toBeVisible()
  await dialog.getByRole('button', { name: '网页预览' }).click()
  const preview = page
    .frameLocator('iframe[title="Print Studio"]')
    .frameLocator('iframe[data-designer-preview-frame]')
  const pages = preview.locator('[data-print-page]')
  await expect.poll(() => pages.count()).toBeGreaterThan(2)
  await expect(pages.last().getByText('03   双方确认')).toBeAttached()
  for (let index = 1; index <= 30; index++) {
    await expect(
      preview.getByText(`LONG-SKU-${String(index).padStart(3, '0')}`, {
        exact: true,
      }),
    ).toHaveCount(1)
  }
})

test('browser print receives the complete order and keeps the frame alive', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.print = () => {
      ;(window.top as Window & { printedText?: string }).printedText =
        document.body.innerText
    }
  })
  const dialog = await openOrder(page)
  await dialog.locator('.t-select').first().click()
  await page.getByText('生产合同', { exact: true }).last().click()
  await dialog.getByRole('button', { name: '网页打印' }).click()
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as Window & { printedText?: string }).printedText,
      ),
    )
    .toContain('控制模块')
  await expect(page.locator('iframe[title]')).toHaveCount(1)
})

test('empty template requires design before preview or print', async ({
  page,
}) => {
  const templateName = `空白测试模板-${Date.now()}`
  await page.goto('/templates')
  await page.getByRole('button', { name: '新建模板' }).click()
  await page.locator('.t-dialog input').first().fill(templateName)
  await page.getByRole('button', { name: '确认' }).click()
  await expect(
    page.getByRole('row').filter({ hasText: templateName }),
  ).toBeVisible()
  const dialog = await openOrder(page)
  await dialog.locator('.t-select').first().click()
  await page.getByText(templateName, { exact: true }).last().click()
  await expect(
    dialog.getByText('模板没有可打印内容，请先在模板管理中设计。'),
  ).toBeVisible()
  await expect(dialog.getByRole('button', { name: '网页预览' })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: '网页打印' })).toBeDisabled()
})

test('client actions require availability and authorization and send all details', async ({
  page,
}) => {
  const received: Parameters<PrintClientHandlers['print.jobs.submit']>[0][] = []
  const server = new Server({
    authenticate: async ({ token }) => {
      if (token !== 'test-token') {
        throw new ProtocolError('AUTHENTICATION_FAILED')
      }
      return { id: 'test' }
    },
  })
  const job = {
    createdAt: 1,
    id: 'job',
    printerName: 'test',
    sequence: 1,
    source: 'web',
    status: 'submitted',
    updatedAt: 1,
    warnings: [],
  } as const
  registerPrintClient(server, {
    'pairing.pair': ({ code }) => {
      if (code !== '123456') {
        throw new ProtocolError('PAIRING_CODE_REQUIRED')
      }
      return { token: 'test-token' }
    },
    'print.jobs.cancel': () => {
      return { ...job, warnings: [] }
    },
    'print.jobs.get': () => {
      return { ...job, warnings: [] }
    },
    'print.jobs.list': () => [],
    'print.jobs.submit': (input) => {
      received.push(input)
      return { ...job, warnings: [] }
    },
    'print.printers.list': () => [],
  })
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
      send: (text) => {
        if (closed) {
          throw new Error('closed')
        }
        socket.send(text)
      },
      subscribe: (value) => {
        listener = value
        return () => {
          listener = undefined
        }
      },
    })
  })
  try {
    const dialog = await openOrder(page)
    await dialog.locator('.t-select').first().click()
    await page.getByText('生产合同', { exact: true }).last().click()
    await expect(dialog.getByText('连接状态：等待授权')).toBeVisible()
    await dialog.getByRole('button', { name: '授权客户端' }).click()
    await expect(
      dialog.getByText(
        '请在桌面客户端的“网页配对”中生成六位配对码，输入后再授权。',
      ),
    ).toBeVisible()
    await expect(
      dialog.getByRole('button', { name: '客户端预览打印' }),
    ).toBeDisabled()
    await expect(
      dialog.getByRole('button', { name: '获取打印机' }),
    ).toBeDisabled()
    await expect(
      dialog.getByRole('button', { name: '客户端静默打印' }),
    ).toBeDisabled()
    await expect(
      dialog.getByRole('button', { exact: true, name: '授权客户端' }),
    ).toBeDisabled()
    await dialog.getByPlaceholder('六位配对码').fill('123456')
    await dialog
      .getByRole('button', { exact: true, name: '授权客户端' })
      .click()
    await expect(dialog.getByText('连接状态：已连接并授权')).toBeVisible()
    await dialog.getByRole('button', { name: '客户端预览打印' }).click()
    await expect(dialog.getByText('任务 1：submitted')).toBeVisible()
    expect(received[0].input?.items).toHaveLength(2)
    expect(received[0].options?.mode).toBe('preview')
    await dialog.getByRole('button', { name: '获取打印机' }).click()
    await expect(page.getByText('获取到 0 台打印机')).toBeVisible()
    await dialog.getByRole('button', { name: '客户端静默打印' }).click()
    await expect.poll(() => received.length).toBe(2)
    expect(received[1].input?.items).toHaveLength(2)
    expect(received[1].options?.mode).toBe('silent')
    server.close()
    await expect(
      dialog.getByRole('button', { name: '客户端预览打印' }),
    ).toBeDisabled()
  } finally {
    server.close()
  }
})

test('reopens during pending approval and restores authorization after reconnect or reload', async ({
  page,
}) => {
  let available = false
  let approvals = 0
  let attempts = 0
  const firstApproval = Promise.withResolvers<void>()
  let dropConnection: (() => void) | undefined
  const server = new Server({
    authenticate: async () => {
      return { id: 'test' }
    },
  })
  const job = {
    createdAt: 1,
    id: 'job',
    printerName: 'test',
    sequence: 1,
    source: 'web',
    status: 'submitted',
    updatedAt: 1,
    warnings: [],
  } as const
  registerPrintClient(server, {
    'pairing.pair': async () => {
      approvals++
      if (approvals === 1) await firstApproval.promise
      return { token: 'test-token' }
    },
    'print.jobs.cancel': () => {
      return { ...job, warnings: [] }
    },
    'print.jobs.get': () => {
      return { ...job, warnings: [] }
    },
    'print.jobs.list': () => [],
    'print.jobs.submit': () => {
      return { ...job, warnings: [] }
    },
    'print.printers.list': () => [],
  })
  await page.routeWebSocket('ws://127.0.0.1:17890/v1', (socket) => {
    attempts++
    if (!available) {
      void socket.close()
      return
    }
    dropConnection = () => void socket.close()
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
      send: (text) => {
        if (closed) {
          throw new Error('closed')
        }
        socket.send(text)
      },
      subscribe: (value) => {
        listener = value
        return () => {
          listener = undefined
        }
      },
    })
  })
  try {
    const dialog = await openOrder(page)
    const connect = dialog.getByRole('button', { name: '连接客户端' })
    await expect.poll(() => attempts).toBe(1)
    await expect(dialog.getByText('连接状态：未连接')).toBeVisible()
    await expect(connect).toBeEnabled()

    available = true
    await connect.click()
    await expect(dialog.getByText('连接状态：等待授权')).toBeVisible()
    expect(approvals).toBe(0)
    await dialog.getByRole('button', { name: '授权客户端' }).click()
    await expect.poll(() => approvals).toBe(1)
    await dialog.locator('.t-dialog__close').click()
    await expect(dialog).toBeHidden()
    await page
      .locator('tbody tr')
      .first()
      .getByRole('button', { exact: true, name: '打印' })
      .click()
    await expect(dialog.getByText('连接状态：等待授权')).toBeVisible()
    firstApproval.resolve()
    await dialog.getByRole('button', { name: '授权客户端' }).click()
    await expect(dialog.getByText('连接状态：已连接并授权')).toBeVisible()
    expect(approvals).toBe(2)
    await expect(
      dialog.getByRole('button', { name: '获取打印机' }),
    ).toBeEnabled()

    available = false
    dropConnection?.()
    await expect(dialog.getByText('连接状态：重新连接中')).toBeVisible()
    available = true
    await expect(dialog.getByText('连接状态：已连接并授权')).toBeVisible()
    expect(approvals).toBe(2)

    await page.reload()
    const reopened = await openOrder(page)
    await expect(reopened.getByText('连接状态：已连接并授权')).toBeVisible()
    expect(approvals).toBe(2)
  } finally {
    firstApproval.resolve()
    server.close()
  }
})

test('unavailable client cannot connect or print', async ({ page }) => {
  await page.routeWebSocket('ws://127.0.0.1:17890/v1', (socket) => {
    void socket.close()
  })
  const dialog = await openOrder(page)
  await expect(dialog.getByText('连接状态：未连接')).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: '客户端静默打印' }),
  ).toBeDisabled()
})

test('an open WebSocket without the print protocol cannot enable printing', async ({
  page,
}) => {
  await page.routeWebSocket('ws://127.0.0.1:17890/v1', (socket) => {
    socket.onMessage(() => socket.send('{}'))
  })
  const dialog = await openOrder(page)
  await expect(dialog.getByText('连接状态：未连接')).toBeVisible({
    timeout: 15000,
  })
  await expect(
    dialog.getByRole('button', { name: '客户端静默打印' }),
  ).toBeDisabled()
})
