import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('转换器校验输入，并可导入 hiprint JSON 和下载转换结果', async ({
  page,
}) => {
  await page.goto('/integration/hiprint-migration')
  await page.getByRole('link', { name: /hiprint.*打开转换器/ }).click()
  await expect(page).toHaveURL(/\/integration\/hiprint-converter/)
  const input = page.getByRole('textbox', { name: '源模板 JSON' })
  const convert = page.getByRole('button', { name: '开始转换' })
  const save = page.getByRole('button', { name: '保存文件' })

  await input.fill('{')
  await convert.click()
  await expect(page.getByRole('alert')).toContainText('JSON 格式无效')
  await expect(save).toBeDisabled()

  const source = {
    panels: [
      {
        height: 100,
        paperNumberDisabled: true,
        printElements: [
          { options: { field: 'customer' }, tid: 'defaultModule.text' },
        ],
        width: 120,
      },
    ],
  }
  await page.locator('input[type=file]').setInputFiles({
    buffer: Buffer.from(JSON.stringify(source)),
    mimeType: 'application/json',
    name: 'hiprint.json',
  })
  await expect(input).toHaveValue(JSON.stringify(source))
  await expect(page.getByRole('alert')).toHaveCount(0)
  await convert.click()
  await expect(save).toBeEnabled()
  await expect(page.getByText('转换提示', { exact: true })).toBeVisible()

  const downloadPromise = page.waitForEvent('download')
  await save.click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('print-studio-template.json')
  const downloadedPath = await download.path()
  const content = await readFile(downloadedPath, 'utf8')
  expect(JSON.parse(content)).toMatchObject({
    dataSources: [{ key: 'customer', label: 'customer', type: 'string' }],
    pages: [
      {
        elements: [{ props: { text: '{{ customer }}' }, type: 'text' }],
        height: 100,
        width: 120,
      },
    ],
  })

  await input.fill('{}')
  await expect(save).toBeDisabled()
  await expect(page.getByText('转换提示', { exact: true })).toHaveCount(0)
})
