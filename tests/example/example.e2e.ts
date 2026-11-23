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
