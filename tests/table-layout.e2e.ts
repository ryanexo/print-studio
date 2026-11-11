import { expect, test } from '@playwright/test'

for (const scope of ['all', 'remaining'] as const) {
  test(`preserves overflow home height and real row geometry for ${scope}`, async ({
    page,
  }) => {
    await page.goto('/')
    const result = await page.evaluate(async (scope) => {
      const { registerBuiltinElements } = await import('/src/elements/index.ts')
      const { createElement, createPage, createTemplate } =
        await import('/src/core/document-model.ts')
      const { expandDocument } = await import('/src/core/document-expand.ts')
      const { buildTableLayout } =
        await import('/src/elements/table/table-layout.ts')
      const { normalizeTableProps } =
        await import('/src/elements/table/table-style.ts')
      const { HtmlParser } = await import('/src/parser/html/html-parser.ts')
      registerBuiltinElements()
      const sheet = createPage(160, 240)
      const detail = createTemplate('Details')
      const target = createElement('table', {
        bindings: { rows: 'items' },
        height: 180,
        width: 120,
        x: 10,
        y: 10,
      })
      detail.page.elements.push(target)
      const table = createElement('table', {
        bindings: { rows: 'items' },
        height: 150,
        props: {
          borders: {
            inner: { color: '#000', style: 'solid', width: 0.2 },
            mode: 'all',
            outer: { color: '#000', style: 'solid', width: 0.5 },
          },
          columns: [
            { bind: 'name', title: 'Name', width: 1 },
            { bind: 'amount', title: 'Amount', width: 1 },
          ],
          headerMerges: [{ col: 0, colspan: 2, row: 0, rowspan: 1 }],
          headerRows: [
            ['Group', ''],
            ['Name', 'Amount'],
          ],
          overflow: {
            elementId: target.id,
            enabled: true,
            message: '详见销货清单，完整明细和金额请参阅附页。'.repeat(4),
            messageAlign: scope === 'all' ? 'right' : 'center',
            messageVAlign: scope === 'all' ? 'top' : 'bottom',
            scope,
            templateId: detail.id,
            threshold: 8,
          },
          summary: {
            columns: { 1: { type: 'sum' } },
            enabled: true,
            position: scope === 'all' ? 'bottom' : 'top',
          },
        },
        width: 100,
        x: 10,
        y: 10,
      })
      sheet.elements.push(table)
      const template = {
        name: 'Overflow',
        pages: [sheet],
        templates: [detail],
        version: '1',
      }
      const original = JSON.stringify(template)
      const input = {
        items: Array.from({ length: 30 }, (_, index) => {
          return {
            amount: index + 1,
            name: `商品${index}需要换行的详细名称与说明`,
          }
        }),
      }
      const expanded = expandDocument(template, input)
      const home = expanded.document.pages[0].elements[0]
      const props = normalizeTableProps(home.props)
      const options = {
        elementHeightMm: home.height,
        elementWidthMm: home.width,
      }
      const layout = buildTableLayout(props, options)
      const natural = buildTableLayout(
        { ...props, heightFill: undefined },
        options,
      )
      const body = layout.rows.filter((row) => row.kind === 'body')
      const naturalBody = natural.rows.filter((row) => row.kind === 'body')
      return {
        bodyHeights: body.map((row) => row.heightMm),
        detailCount: expanded.document.pages
          .slice(1)
          .flatMap((page) =>
            page.elements.flatMap((node) => node.props.rows ?? []),
          ).length,
        height: home.height,
        html: await new HtmlParser().parse(expanded.document),
        layoutHeight: layout.heightMm,
        naturalBodyHeights: naturalBody.map((row) => row.heightMm),
        unchanged: JSON.stringify(template) === original,
        warnings: expanded.warnings,
      }
    }, scope)
    expect(result.height).toBeCloseTo(150, 1)
    expect(result.layoutHeight).toBeCloseTo(result.height, 1)
    expect(result.bodyHeights).toHaveLength(scope === 'all' ? 1 : 9)
    expect(result.bodyHeights.slice(0, -1)).toEqual(
      result.naturalBodyHeights.slice(0, -1),
    )
    expect(result.bodyHeights.at(-1)).toBeGreaterThan(
      result.naturalBodyHeights.at(-1) ?? 0,
    )
    expect(result.detailCount).toBe(scope === 'all' ? 30 : 22)
    expect(result.unchanged).toBe(true)
    expect(result.warnings).toEqual([])
    await page.setContent(result.html)
    for (const media of ['screen', 'print'] as const) {
      await page.emulateMedia({ media })
      const message = page
        .locator('table')
        .first()
        .locator('td')
        .filter({ hasText: '详见销货清单' })
      await expect(message).toHaveCSS(
        'text-align',
        scope === 'all' ? 'right' : 'center',
      )
      await expect(message).toHaveCSS(
        'vertical-align',
        scope === 'all' ? 'top' : 'bottom',
      )
      const geometry = await page
        .locator('table')
        .first()
        .evaluate((table) => {
          const container = table.parentElement
          if (!container) {
            throw new Error('Missing table container')
          }
          const parent = container.getBoundingClientRect()
          const rect = table.getBoundingClientRect()
          return {
            bottomGap: parent.bottom - rect.bottom,
            containerHeight: parent.height,
            height: rect.height,
          }
        })
      expect(Math.abs(geometry.height - geometry.containerHeight)).toBeLessThan(
        0.5,
      )
      expect(Math.abs(geometry.bottomGap)).toBeLessThan(0.5)
      await expect(
        page.locator('table').first().locator('tbody tr'),
      ).toHaveCount(scope === 'all' ? 1 : 10)
    }
  })
}

test('keeps the built-in invoice and its following bands on the ticket after overflow', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/src/elements/index.ts')
    const { default: template } =
      await import('/src/designer/template-library/builtin/invoice.json')
    const { buildSampleInput } = await import('/src/core/data-source.ts')
    const { expandDocument } = await import('/src/core/document-expand.ts')
    registerBuiltinElements()
    const expanded = expandDocument(template, buildSampleInput(template))
    return {
      bottoms: expanded.document.pages[0].elements.map(
        (node) => node.y + node.height,
      ),
      heights: expanded.document.pages.map((page) => page.height),
      names: expanded.document.pages[0].elements.map((node) => node.name),
      warnings: expanded.warnings,
    }
  })
  expect(result.heights[0]).toBe(140)
  expect(
    result.heights.slice(1).every((height) => height === 297),
    JSON.stringify(result),
  ).toBe(true)
  expect(Math.max(...result.bottoms)).toBeLessThanOrEqual(136)
  expect(result.names).toEqual(
    expect.arrayContaining(['收款人行', '复核人行', '开票人行', '销售方章行']),
  )
  expect(result.warnings).toEqual([])
})

test('measures wrapped rows before pagination and preserves every printed row', async ({
  page,
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/src/elements/index.ts')
    const { createElement, createPage } =
      await import('/src/core/document-model.ts')
    const { expandDocument } = await import('/src/core/document-expand.ts')
    const { HtmlParser } = await import('/src/parser/html/html-parser.ts')
    const { createRenderRuntime } =
      await import('/src/parser/render-runtime.ts')
    const { createRuntimeConfig } = await import('/src/core/runtime-config.ts')
    registerBuiltinElements()
    const sheet = createPage(100, 100)
    const table = createElement('table', {
      bindings: { rows: 'items' },
      height: 20,
      props: {
        columns: [
          { bind: 'name', title: '需要换行的表头标题', width: 1 },
          { bind: 'amount', title: '金额', width: 1 },
        ],
        fontSize: 12,
        heightMode: 'auto',
        padding: 1,
        pagination: {
          crossPage: true,
          positionMode: 'flow',
          repeatHeader: true,
        },
        summary: {
          columns: { 0: { text: '合计', type: 'text' }, 1: { type: 'sum' } },
          enabled: true,
          scope: 'lastPage',
        },
      },
      width: 80,
      x: 10,
      y: 10,
    })
    sheet.elements = [table]
    const template = { name: 'Rows', pages: [sheet], version: '1.0' }
    const input = {
      items: Array.from({ length: 35 }, (_, index) => {
        return {
          amount: index + 1,
          name: `第${index}条需要多行显示的商品名称与详细说明`,
        }
      }),
    }
    const expanded = expandDocument(template, input).document
    const runtime = createRenderRuntime({
      config: () =>
        createRuntimeConfig({ rendering: { worker: true } }).rendering,
    })
    try {
      const output = await runtime.html(template, input)
      return {
        backend: output.execution.backend,
        bounds: expanded.pages.map((sheet) =>
          sheet.elements.every(
            (node) => node.y + node.height <= sheet.height + 0.001,
          ),
        ),
        height: table.height,
        html: await new HtmlParser().parse(expanded),
        rows: expanded.pages.flatMap((sheet) =>
          sheet.elements.flatMap((node) => node.props.rows),
        ),
      }
    } finally {
      runtime.dispose()
    }
  })
  expect(result.rows).toHaveLength(35)
  expect(result.bounds.every(Boolean)).toBe(true)
  expect(result.backend).toBe('main')
  expect(result.height).toBeLessThan(40)
  await page.setContent(result.html)
  for (const media of ['screen', 'print'] as const) {
    await page.emulateMedia({ media })
    const clipped = await page.locator('table').evaluateAll(
      (tables) =>
        tables.filter((table) => {
          return (
            table.getBoundingClientRect().height >
            (table.parentElement?.getBoundingClientRect().height ?? 0) + 0.5
          )
        }).length,
    )
    expect(clipped).toBe(0)
  }
  await expect(page.locator('tfoot')).toHaveCount(1)
  await expect(page.locator('tfoot')).toContainText('630')
})

test('keeps canvas height and row count stable when data preview is enabled', async ({
  page,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => Boolean(window.__designer))
  const result = await page.evaluate(async () => {
    const ctx = window.__designer
    ctx.events.on('*', console.log)
    const store = ctx.store()
    store.document.create()
    const table = store.element.add('table', {
      bindings: { rows: 'items' },
      height: 20,
      props: {
        columns: [{ bind: 'name', title: '名称', width: 1 }],
        heightMode: 'auto',
        rows: Array.from({ length: 50 }, () => ['商品']),
        summary: { enabled: true },
      },
      width: 120,
    })
    if (!table) {
      throw new Error('Missing table')
    }
    store.dataSource.upsert({
      key: 'items',
      label: 'Items',
      sampleData: Array.from({ length: 100 }, () => {
        return { name: '商品' }
      }),
      schema: [],
    })
    const minimum = ctx.elements
      .get('table')
      ?.getMinSize?.({ node: table, props: table.props })
    if (!minimum) {
      throw new Error('Missing table minimum')
    }
    store.element.update(table.id, { height: minimum.height })
    const height = table.height
    async function nextTick() {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      )
    }
    await nextTick()
    const selector = `[data-element-id="${table.id}"]`
    const beforeElement = document.querySelector(selector)
    if (!beforeElement) {
      throw new Error('Missing canvas table')
    }
    const before =
      beforeElement.getBoundingClientRect().height / store.view.zoom
    store.view.updateSettings({ previewWithData: true })
    await nextTick()
    const element = document.querySelector(selector)
    if (!element) {
      throw new Error('Missing canvas table')
    }
    return {
      after: element.getBoundingClientRect().height / store.view.zoom,
      before,
      height,
      rows: element.querySelectorAll('tbody tr').length,
      storedHeight: table.height,
    }
  })
  expect(result.height).toBeLessThan(30)
  expect(result.storedHeight).toBe(result.height)
  expect(result.after).toBeCloseTo(result.before, 1)
  expect(result.rows).toBe(1)
})

test('fits built-in text in design and sample-data views', async ({ page }) => {
  await page.goto('/')
  const issues = await page.evaluate(async () => {
    const { createBuiltinTemplateProvider } =
      await import('/src/designer/template-library/builtin-templates.ts')
    const { registerBuiltinElements } = await import('/src/elements/index.ts')
    const { buildSampleInput } = await import('/src/core/data-source.ts')
    const { expandDocument } = await import('/src/core/document-expand.ts')
    registerBuiltinElements()
    const entries = await createBuiltinTemplateProvider().list()
    const failures: string[] = []
    for (const entry of entries) {
      const document = await entry.load()
      const expanded = expandDocument(document, buildSampleInput(document))
      const containers = [
        ...document.pages,
        ...(document.templates ?? []).map((template) => template.page),
        ...expanded.document.pages,
      ]
      for (const container of containers) {
        for (const node of container.elements) {
          if (node.type !== 'text') {
            continue
          }
          const props = node.props
          const element = window.document.createElement('div')
          Object.assign(element.style, {
            boxSizing: 'border-box',
            fontFamily: `"${props.fontFamily}", sans-serif`,
            fontSize: `${props.fontSize}pt`,
            fontWeight: String(props.fontWeight),
            letterSpacing: `${props.letterSpacing}pt`,
            lineHeight: String(props.lineHeight),
            padding: `${props.padding}mm`,
            position: 'absolute',
            visibility: 'hidden',
            whiteSpace: 'pre-wrap',
            width: `${node.width}mm`,
            wordBreak: 'break-word',
          })
          element.textContent = String(props.text ?? '')
          window.document.body.append(element)
          const heightMm = (element.getBoundingClientRect().height * 25.4) / 96
          element.remove()
          if (heightMm > node.height + 0.15) {
            failures.push(`${entry.id}: ${container.name} / ${node.name}`)
          }
        }
      }
    }
    return failures
  })
  expect(issues).toEqual([])
})
