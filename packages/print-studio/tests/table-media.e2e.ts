import { expect, test } from '@playwright/test'
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib'

test('paginates without loading images and embeds the merged anchor on the continuation page', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  let requests = 0
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 12
    canvas.height = 6
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Missing canvas context')
    }
    ctx.fillRect(0, 0, 12, 6)
    return canvas.toDataURL().split(',')[1]
  })
  await page.route('**/test-product.png', async (route) => {
    requests++
    await route.fulfill({
      body: Buffer.from(png, 'base64'),
      contentType: 'image/png',
    })
  })
  const result = await page.evaluate(async () => {
    const { createPrinter } = await import('/@sdk/printer.ts')
    const { createElement, createPage } =
      await import('/@sdk/core/document-model.ts')
    const printer = createPrinter()
    try {
      const sheet = createPage(120, 120)
      sheet.elements.push(
        createElement(
          'table',
          {
            bindings: { rows: 'items' },
            height: 65,
            props: {
              columns: [
                {
                  bind: 'photo',
                  display: {
                    fit: 'contain',
                    heightMm: 500,
                    type: 'image',
                    widthMm: 100,
                  },
                  title: 'Product',
                  width: 1,
                },
                { bind: 'sku', title: 'SKU', width: 1 },
              ],
              merges: [{ col: 0, colspan: 1, row: 0, rowspan: 2 }],
              pagination: { fixedRows: true, rowsPerPage: 1 },
            },
            width: 100,
            x: 5,
            y: 5,
          },
          printer.elements,
        ),
      )
      const doc = { name: 'Products', pages: [sheet], version: '1' }
      const image = new URL('/test-product.png', location.href).href
      const input = {
        items: [
          { photo: image, sku: '001' },
          { photo: '', sku: '002' },
          { photo: 'data:image/png;base64,bm90YW5pbWFnZQ==', sku: '003' },
        ],
      }
      const { html, warnings } = await printer.toHTML(doc, input)
      const measuredRequests = performance.getEntriesByName(image).length
      const output = await printer.toPDF(doc, input)
      return {
        bytes: Array.from(new Uint8Array(await output.blob.arrayBuffer())),
        html,
        measuredRequests,
        pdfWarnings: output.warnings,
        warnings,
      }
    } finally {
      printer.dispose()
    }
  })
  expect(result.measuredRequests).toBe(0)
  expect(result.warnings).toEqual([])
  expect(result.html.match(/test-product\.png/g)).toHaveLength(2)
  expect(result.pdfWarnings).toHaveLength(1)
  expect(result.pdfWarnings[0]).toContain('body:2:0')
  expect(requests).toBeGreaterThan(0)
  const pdf = await PDFDocument.load(Uint8Array.from(result.bytes))
  expect(pdf.getPageCount()).toBe(3)
  const images = pdf.getPages().map((sheet) => {
    const objects = sheet.node
      .Resources()
      ?.lookup(PDFName.of('XObject'), PDFDict)
    return objects?.keys().length ?? 0
  })
  expect(images.slice(0, 2).every((count) => count > 0)).toBe(true)
})

test('edits decimal media dimensions in the narrow column inspector and preserves them on reopen', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await page.evaluate(() => {
    const store = window.__designer.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.element.updateProps(node.id, {
      columns: [
        { display: { type: 'image' }, title: 'Photo', width: 1 },
        { display: { type: 'qrcode' }, title: 'QR', width: 1 },
        { display: { type: 'barcode' }, title: 'SKU', width: 1 },
      ],
    })
    store.selection.set([node.id])
    store.ui.openDialog('element')
  })
  const workspace = page.locator('[data-component="settings-workspace"]')
  await workspace
    .getByRole('button', { exact: true, name: '结构与尺寸' })
    .click()
  const cols = workspace.locator(
    '[data-component="table-structure__column-button"]',
  )
  await cols.nth(0).click()
  await workspace.locator('[data-part="open-media"]:visible').click()
  const input = workspace.getByLabel('图片宽度', { exact: true })
  await input.scrollIntoViewIfNeeded()
  const config = workspace.locator(
    '[data-component="settings-subpage"]:visible',
  )
  await config.evaluate((el) => {
    ;(el as HTMLElement).style.width = '200px'
  })
  expect(
    await input.evaluate((el) => el.getBoundingClientRect().width),
  ).toBeGreaterThan(55)
  await input.fill('100.25')
  await input.press('Tab')
  const height = workspace.getByLabel('图片高度', { exact: true })
  await height.fill('12.5')
  await height.press('Tab')
  await expect(workspace.getByText('填充方式', { exact: true })).toBeVisible()
  await workspace.locator('[data-part="subpage-back"]').click()
  await cols.nth(1).click()
  await workspace.locator('[data-part="open-media"]:visible').click()
  await expect(
    workspace.getByLabel('二维码边长', { exact: true }),
  ).toBeVisible()
  const module = workspace.getByLabel('最小码元宽度', { exact: true })
  await module.fill('0.15')
  await module.press('Tab')
  await expect(workspace.getByText('码版本', { exact: true })).toBeVisible()
  await workspace.locator('[data-part="subpage-back"]').click()
  await cols.nth(2).click()
  await workspace.locator('[data-part="open-media"]:visible').click()
  await expect(
    workspace.getByLabel('条形码高度', { exact: true }),
  ).toBeVisible()
  await expect(workspace.getByLabel('数值字号', { exact: true })).toBeVisible()
  await expect(workspace.getByLabel('二维码边长', { exact: true })).toHaveCount(
    0,
  )
  await workspace.locator('[data-part="subpage-back"]').click()
  await cols.nth(0).click()
  await workspace.locator('[data-part="open-media"]:visible').click()
  await expect(input).toHaveValue('100.25')
  await expect(height).toHaveValue('12.5')
})

test('fits extreme images in fixed, unpaginated and paginated tables identically in HTML and PDF', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const result = await page.evaluate(async () => {
    const { createPrinter } = await import('/@sdk/printer.ts')
    const { createElement, createPage } =
      await import('/@sdk/core/document-model.ts')
    const { measureRedImages } = await import('/tests/pdf-codes-fixture.ts')
    const printer = createPrinter()
    const frame = document.createElement('iframe')
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 20
      canvas.height = 10
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        throw new Error('Missing canvas context')
      }
      ctx.fillStyle = '#ff0000'
      ctx.fillRect(0, 0, 20, 10)
      const input = { items: [{ src: canvas.toDataURL() }] }
      const pages = ['fixed', 'noBreak', 'auto'].map((mode, index) => {
        const sheet = createPage(90, 90)
        const node = createElement(
          'table',
          {
            bindings: { rows: 'items' },
            height: 40,
            props: {
              columns: [
                {
                  bind: 'src',
                  display: {
                    fit: index === 0 ? 'cover' : 'fill',
                    heightMm: 500,
                    type: 'image',
                    widthMm: 100,
                  },
                  title: 'Photo',
                  width: 1,
                },
              ],
              headerVisible: false,
              heightMode: mode === 'fixed' ? 'fixed' : 'auto',
              pagination: { crossPage: mode !== 'noBreak' },
            },
            width: 60,
            x: 5,
            y: 5,
          },
          printer.elements,
        )
        node.height = 40
        sheet.elements.push(node)
        return sheet
      })
      const doc = { name: 'Extreme photos', pages, version: '1' }
      const { html, warnings } = await printer.toHTML(doc, input)
      const output = await printer.toPDF(doc, input)
      document.body.appendChild(frame)
      await new Promise<void>((resolve) => {
        frame.onload = () => resolve()
        frame.srcdoc = html
      })
      const boxes = Array.from(
        frame.contentDocument?.querySelectorAll<HTMLElement>(
          '[data-print-page]',
        ) ?? [],
      ).map((sheet) => {
        const origin = sheet.getBoundingClientRect()
        const el = sheet.querySelector('[data-print-resource-context] img')
        if (!el) {
          throw new Error('Missing image')
        }
        const r = el.getBoundingClientRect()
        const k = 25.4 / 96
        return {
          height: r.height * k,
          width: r.width * k,
          x: (r.x - origin.x) * k,
          y: (r.y - origin.y) * k,
        }
      })
      return {
        boxes,
        pdf: await measureRedImages(output.blob),
        warnings: [...warnings, ...output.warnings],
      }
    } finally {
      frame.remove()
      printer.dispose()
    }
  })
  expect(result.warnings).toEqual([])
  expect(result.boxes).toHaveLength(3)
  expect(result.pdf).toHaveLength(3)
  for (const [i, html] of result.boxes.entries()) {
    expect(html.height).toBeGreaterThan(30)
    expect(html.height).toBeLessThan(40)
    expect(html.width / html.height).toBeCloseTo(0.2, 2)
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(
        Math.abs(html[key] - result.pdf[i][key]),
        `${i} ${key}`,
      ).toBeLessThan(0.7)
    }
  }
})
