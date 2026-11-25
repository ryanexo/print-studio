import type { TemplateRecord } from '@printstack/example-contracts'

import { expect, test } from '@playwright/test'

test('validates writes and resolves remote template library documents', async ({
  request,
}) => {
  const defaultResponse = await request.get('/api/template-default')
  await expect(defaultResponse).toBeOK()
  const { document }: TemplateRecord = await defaultResponse.json()

  const invalid = await request.post('/api/templates', {
    data: { document: { ...document, pages: [] }, name: '无效模板' },
  })
  expect(invalid.status()).toBe(400)
  const malformed = await request.post('/api/templates', {
    data: '{',
    headers: { 'Content-Type': 'application/json' },
  })
  expect(malformed.status()).toBe(400)

  const created = await request.post('/api/templates', {
    data: { document, name: ' 接口测试模板 ' },
  })
  expect(created.status()).toBe(201)
  const template: TemplateRecord = await created.json()
  expect(template.id).toMatch(
    /^template-[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  )
  expect(template.name).toBe('接口测试模板')
  const path = `/api/templates/${template.id}`

  try {
    const updated = await request.put(path, { data: { name: '已更新模板' } })
    await expect(updated).toBeOK()
    const updatedTemplate: TemplateRecord = await updated.json()
    expect(updatedTemplate).toMatchObject({ document, name: '已更新模板' })

    const manifest = await request.get('/api/templates/manifest')
    await expect(manifest).toBeOK()
    const { templates } = await manifest.json()
    expect(templates).toContainEqual(
      expect.objectContaining({
        id: template.id,
        url: `${path}/document`,
      }),
    )
    const remote = await request.get(`${path}/document`)
    await expect(remote).toBeOK()
    expect(await remote.json()).toEqual(document)
  } finally {
    const removed = await request.delete(path)
    expect(removed.status()).toBe(204)
  }
  const missing = await request.get(path)
  expect(missing.status()).toBe(404)
})

test('filters orders and previews selected or all records', async ({
  page,
}) => {
  await page.goto('/example/')
  await page.getByRole('button', { name: '生产订单管理' }).click()
  await page
    .getByPlaceholder('搜索生产单号、产品、车间、产线或操作员')
    .fill('mo-20261120-001')
  await page.getByRole('button', { name: '查询' }).click()
  const selected = page.getByRole('checkbox', {
    name: '选择订单 MO-20261120-001',
  })
  await expect(page.getByRole('row')).toHaveCount(2)
  await selected.check()
  await page.getByRole('button', { name: '打印选中（1）' }).click()

  const dialog = page.getByRole('dialog', { name: '打印报工记录' })
  const frame = dialog.frameLocator('iframe')
  await dialog.getByRole('button', { name: '生成打印预览' }).click()
  await expect(frame.locator('[data-print-page]')).toHaveCount(1)
  await expect(frame.locator('[data-print-page]')).toContainText(
    'MO-20261120-001',
  )
  await dialog.getByRole('button', { name: '关闭' }).click()

  await page.getByRole('button', { name: '打印全部' }).click()
  await dialog.getByRole('button', { name: '生成打印预览' }).click()
  await expect(frame.locator('[data-print-page]')).toHaveCount(6)
})

test('keeps a closed preview closed when its template request returns', async ({
  page,
}) => {
  let releaseRequest: () => void = () => {}
  const pending = new Promise<void>((resolve) => {
    releaseRequest = resolve
  })
  await page.route(
    '**/api/templates/template-production-report',
    async (route) => {
      const response = await route.fetch()
      await pending
      await route.fulfill({ response })
    },
  )
  await page.goto('/example/')
  await page.getByRole('button', { name: '生产订单管理' }).click()
  await page.getByRole('button', { name: '打印全部' }).click()
  const dialog = page.getByRole('dialog', { name: '打印报工记录' })
  const request = page.waitForRequest(
    '**/api/templates/template-production-report',
  )
  await dialog.getByRole('button', { name: '生成打印预览' }).click()
  await request
  await dialog.getByRole('button', { name: '关闭' }).click()
  releaseRequest()
  await page.getByRole('button', { name: '打印全部' }).click()
  await expect(dialog.getByText('选择模板后生成预览')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(dialog.locator('iframe')).toHaveCount(0)
})

test('opens the designer and saves a new template to the API', async ({
  page,
}) => {
  await page.goto('/example/')
  await page.getByRole('button', { name: '新增模板' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('模板名称').fill('端到端打印模板')
  const designer = dialog.frameLocator('iframe')
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/templates') &&
      response.request().method() === 'POST',
  )
  await designer.getByRole('button', { name: '文件' }).click()
  await designer.locator('[data-command="file.save"]').click()
  const response = await saved
  expect(response.ok()).toBeTruthy()
  await expect(
    page.getByRole('status').filter({ hasText: '模板已保存到后端 API' }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: '关闭' }).click()
  await expect(
    page.getByRole('heading', { name: '端到端打印模板' }),
  ).toBeVisible()
})

test('shows the designer startup page after the template finishes loading', async ({
  page,
}) => {
  let releaseRequest: () => void = () => {}
  const pending = new Promise<void>((resolve) => {
    releaseRequest = resolve
  })
  await page.route('**/api/template-default', async (route) => {
    const response = await route.fetch()
    await pending
    await route.fulfill({ response })
  })

  await page.goto('/example/')
  await page.getByRole('button', { name: '新增模板' }).click()
  const dialog = page.getByRole('dialog')
  await expect(
    dialog.locator('[data-test-part="example-dialog__loading"]'),
  ).toBeVisible()
  releaseRequest()

  const loading = dialog.locator(
    '[data-test-part="example-editor__host"] > [data-startup-loading]',
  )
  await expect(loading.getByRole('progressbar')).toBeVisible()
  await expect(
    dialog.locator('[data-test-part="example-dialog__loading"]'),
  ).toHaveCount(0)
  const frame = dialog.frameLocator('iframe')
  await expect(frame.getByRole('button', { name: '钢笔（P）' })).toBeVisible()
  await expect(loading).toHaveCount(0)
})

test('connects and pairs with the desktop client before submitting order data', async ({
  page,
}) => {
  let serviceAvailable = false
  const submissions: unknown[] = []
  await page.routeWebSocket('ws://127.0.0.1:17890/v1', (socket) => {
    if (!serviceAvailable) {
      void socket.close()
      return
    }

    socket.onMessage((message) => {
      const { id, method, params } = JSON.parse(String(message))
      const reply = (result: unknown) =>
        socket.send(JSON.stringify({ id, ok: true, result }))
      switch (method) {
        case 'authenticate':
          expect(params.token).toBe('saved-credential')
          reply({ trustId: 'example-trust' })
          break
        case 'hello':
          expect(params.protocol).toBe(4)
          reply({
            limits: {
              maxConnections: 100,
              maxInFlightRequests: 32,
              maxMessageBytes: 5 * 1024 * 1024,
              maxPairingAttempts: 5,
            },
            name: 'Print Studio',
            protocol: 4,
            version: '0.2.0',
          })
          break
        case 'jobs.reserve':
          reply({ token: 'submission-token' })
          break
        case 'jobs.submit':
          submissions.push(params)
          reply({
            createdAt: 1,
            id: 'example-job',
            printerName: 'example-printer',
            sequence: 1,
            source: 'web',
            status: 'queued',
            updatedAt: 1,
            warnings: [],
          })
          break
        case 'pair':
          expect(params).toEqual({ account: '生产报工演示', code: '012345' })
          reply({ token: 'saved-credential', trustId: 'example-trust' })
          break
        case 'ping':
          reply({ time: Date.now() })
          break
        case 'printers.list':
          reply([
            {
              description: '',
              displayName: '示例打印机',
              isDefault: true,
              name: 'example-printer',
            },
          ])
          break
        default:
          throw new Error('Unexpected desktop request: ' + method)
      }
    })
  })

  await page.goto('/example/')
  const sidebarStatus = page.getByRole('complementary').getByRole('status')
  await expect(sidebarStatus).toHaveText('打印客户端未连接')
  await page.getByRole('button', { name: '生产订单管理' }).click()
  await page.getByRole('checkbox', { name: '选择订单 MO-20261120-001' }).check()
  await page.getByRole('button', { name: '打印选中（1）' }).click()

  const dialog = page.getByRole('dialog', { name: '打印报工记录' })
  const print = dialog.getByRole('button', { name: '使用客户端打印' })
  await expect(print).toBeDisabled()
  await expect(
    dialog.getByRole('button', { name: '调起浏览器打印' }),
  ).toBeEnabled()

  serviceAvailable = true
  await expect(sidebarStatus).toHaveText('打印客户端待配对')
  await expect(print).toBeDisabled()
  await dialog.getByLabel('六位配对码').fill('012345')
  await dialog.getByRole('button', { name: '配对客户端' }).click()
  await expect(sidebarStatus).toHaveText('打印客户端已连接')
  await print.click()
  await expect(
    page.getByText('客户端已接收打印任务（example-job）'),
  ).toBeVisible()

  expect(submissions).toEqual([
    {
      request: {
        copies: 1,
        document: expect.objectContaining({ pages: expect.any(Array) }),
        input: {
          records: [expect.objectContaining({ orderNo: 'MO-20261120-001' })],
        },
        printerName: 'example-printer',
      },
      token: 'submission-token',
    },
  ])

  await page.reload()
  await expect(sidebarStatus).toHaveText('打印客户端已连接')
})
