import type { TableProps } from '@printstack/print-studio'

import { expect, test } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'

test('preserves a static table snapped to the bottom margin until the final row wraps', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const longText = 'Last row with content that wraps. '.repeat(2).trim()
  const result = await page.evaluate(async (longText) => {
    const { registerBuiltinElements } = await import('/@sdk/elements/index.ts')
    const { createElement, createPage } =
      await import('/@sdk/core/document-model.ts')
    const { expandDocument } = await import('/@sdk/core/document-expand.ts')
    const { translateNodePatch } = await import('/@sdk/core/geometry.ts')
    const { getElementLayoutBounds } =
      await import('/@sdk/core/layout-bounds.ts')
    const { computeSnap } = await import('/@sdk/designer/interactions/snap.ts')
    registerBuiltinElements()
    const table = createElement('table', {
      height: 1,
      props: {
        headerVisible: false,
        minRowHeightMm: 8.124,
        pagination: { positionMode: 'flow' },
        rows: [['First'], ['Last']],
      },
      width: 120,
      x: 20,
      y: 270,
    })
    const sheet = createPage(210, 297, 'A4', {
      margins: { bottom: 10, left: 10, right: 10, top: 10 },
    })
    const snap = computeSnap(getElementLayoutBounds(table), sheet, new Set(), {
      gridSize: 1,
      snapElements: false,
      snapGrid: false,
      snapGuides: false,
      snapMargins: true,
      threshold: 1,
    })
    Object.assign(table, translateNodePatch(table, snap.dx, snap.dy))
    sheet.elements = [table]
    const source = { name: 'Snapped table', pages: [sheet], version: '1' }
    const snapped = expandDocument(source, {})
    table.props.rows = [['First'], [longText]]
    const wrapped = expandDocument(source, {})

    return {
      snapLines: snap.hLines,
      snappedRows: snapped.document.pages.map((entry) => {
        return entry.elements[0]?.props.rows
      }),
      warnings: [...snapped.warnings, ...wrapped.warnings],
      wrappedRows: wrapped.document.pages.map((entry) => {
        return entry.elements[0]?.props.rows
      }),
    }
  }, longText)

  expect(result.snapLines).toEqual([287])
  expect(result.warnings).toEqual([])
  expect(result.snappedRows).toEqual([[['First'], ['Last']]])
  expect(result.wrappedRows).toEqual([[['First']], [[longText]]])
})

test('leaves an oversized cell blank while preserving adjacent values and source data', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/@sdk/elements/index.ts')
    const { createElement, createPage } =
      await import('/@sdk/core/document-model.ts')
    const { expandDocument } = await import('/@sdk/core/document-expand.ts')
    const { HtmlParser } = await import('/@sdk/parser/v1.0.0/html-parser.ts')
    const { buildTableLayout } =
      await import('/@sdk/elements/table/table-layout.ts')
    registerBuiltinElements()
    const sheet = createPage(100, 70)
    const table = createElement('table', {
      height: 55,
      props: {
        columns: [
          { title: 'Name', width: 1 },
          { title: 'Amount', width: 1 },
        ],
        rows: [
          ['oversized '.repeat(2000), '123'],
          ['healthy', '456'],
        ],
        summary: { columns: { 1: { type: 'sum' } }, enabled: true },
      },
      width: 80,
      y: 5,
    })
    sheet.elements.push(
      table,
      createElement('text', { props: { text: 'other-element' } }),
    )
    const source = { name: 'Recovery', pages: [sheet], version: '1' }
    const original = JSON.stringify(source)
    const expanded = expandDocument(source, {})
    const html = await new HtmlParser().parse(expanded.document)
    return {
      fits: expanded.document.pages.every((entry) =>
        entry.elements
          .filter((node) => node.type === 'table')
          .every((node) => {
            const layout = buildTableLayout(
              node.props as unknown as TableProps,
              {
                elementHeightMm: node.height,
                elementWidthMm: node.width,
              },
            )
            return node.y + layout.heightMm <= entry.height + 0.001
          }),
      ),
      html,
      pages: expanded.document.pages.length,
      unchanged: JSON.stringify(source) === original,
      warnings: expanded.warnings,
    }
  })
  expect(result.unchanged).toBe(true)
  expect(result.warnings.join()).toContain('body:0:0')
  expect(result.html).not.toContain('oversized')
  expect(result.html).toContain('123')
  expect(result.html).toContain('456')
  expect(result.html).toContain('579')
  expect(result.html).toContain('healthy')
  expect(result.html).toContain('other-element')
  expect(result.fits).toBe(true)
  expect(result.pages).toBeLessThanOrEqual(3)
})

for (const scope of ['all', 'remaining'] as const) {
  test(`preserves overflow home height and real row geometry for ${scope}`, async ({
    page,
  }) => {
    await page.goto('/tests/standalone.html')
    const result = await page.evaluate(async (scope) => {
      const { registerBuiltinElements } =
        await import('/@sdk/elements/index.ts')
      const { createElement, createPage, createTemplate } =
        await import('/@sdk/core/document-model.ts')
      const { expandDocument } = await import('/@sdk/core/document-expand.ts')
      const { buildTableLayout } =
        await import('/@sdk/elements/table/table-layout.ts')
      const { normalizeTableProps } =
        await import('/@sdk/elements/table/table-style.ts')
      const { HtmlParser } = await import('/@sdk/parser/v1.0.0/html-parser.ts')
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
      const props = normalizeTableProps(home.props) as unknown as TableProps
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
  await page.goto('/tests/standalone.html')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/@sdk/elements/index.ts')
    const { loadBuiltinDocument } =
      await import('/@sdk/designer/template-library/builtin-templates.ts')
    const { buildSampleInput } = await import('/@sdk/core/data-source.ts')
    const { expandDocument } = await import('/@sdk/core/document-expand.ts')
    registerBuiltinElements()
    const template = await loadBuiltinDocument('invoice')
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

test('exports invoice continuation tables at full width across multiple pages', async ({
  page,
}, testInfo) => {
  await page.goto('/tests/standalone.html')
  const result = await page.evaluate(async () => {
    const { loadBuiltinDocument } =
      await import('/@sdk/designer/template-library/builtin-templates.ts')
    const { buildSampleInput } = await import('/@sdk/core/data-source.ts')
    const { createRenderRuntime } =
      await import('/@sdk/parser/render-runtime.ts')
    const template = await loadBuiltinDocument('invoice')
    const input = structuredClone(buildSampleInput(template))
    const invoice = input.invoice as { items: unknown[] }
    invoice.items = Array.from({ length: 3 }, () => invoice.items).flat()
    const original = JSON.stringify(template)
    const runtime = createRenderRuntime()
    try {
      const html = await runtime.html(template, input)
      const pdf = await runtime.pdf(template, input)
      const bytes = await pdf.blob.arrayBuffer()
      return {
        html: html.html,
        pdf: Array.from(new Uint8Array(bytes)),
        rowCount: invoice.items.length,
        unchanged: JSON.stringify(template) === original,
        warnings: [...html.warnings, ...pdf.warnings],
      }
    } finally {
      runtime.dispose()
    }
  })
  expect(result.unchanged).toBe(true)
  expect(result.warnings).toEqual([])
  await page.setContent(result.html)
  const tables = page.locator('[data-print-page] table')
  const rendered = await tables.all()
  expect(rendered.length).toBeGreaterThan(2)
  for (const table of rendered.slice(1)) {
    const geometry = await table.evaluate((element) => {
      return {
        columns: element.querySelectorAll('col').length,
        widthMm: (element.getBoundingClientRect().width * 25.4) / 96,
      }
    })
    expect(geometry.columns).toBe(8)
    expect(geometry.widthMm).toBeCloseTo(190, 1)
  }
  const printedRows = await tables.locator('tbody tr').evaluateAll((rows) => {
    return rows.slice(1).filter((row) => row.textContent?.trim()).length
  })
  expect(printedRows).toBe(result.rowCount)
  const pdf = Buffer.from(result.pdf)
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
  const document = await PDFDocument.load(pdf)
  expect(document.getPageCount()).toBe(rendered.length)
  await testInfo.attach('invoice.pdf', {
    body: pdf,
    contentType: 'application/pdf',
  })
})

test('measures wrapped rows before pagination and preserves every printed row', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const result = await page.evaluate(async () => {
    const { registerBuiltinElements } = await import('/@sdk/elements/index.ts')
    const { createElement, createPage } =
      await import('/@sdk/core/document-model.ts')
    const { expandDocument } = await import('/@sdk/core/document-expand.ts')
    const { createRenderRuntime } =
      await import('/@sdk/parser/render-runtime.ts')
    registerBuiltinElements()
    const sheet = createPage(100, 100)
    const table = createElement('table', {
      bindings: { rows: 'items' },
      height: 20,
      props: {
        boxHeightMm: 90,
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
    const runtime = createRenderRuntime()
    try {
      const output = await runtime.html(template, input)
      return {
        bounds: expanded.pages.map((sheet) =>
          sheet.elements.every(
            (node) => node.y + node.height <= sheet.height + 0.001,
          ),
        ),
        height: table.height,
        html: output.html,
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
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await expect(page.locator('[data-page-surface]').first()).toBeAttached()
  const result = await page.evaluate(async () => {
    const ctx = window.__designer
    const stopLogging = ctx.events.on('*', console.log)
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
      type: 'array',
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
    stopLogging()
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

test('shows only whole capacity rows inside the dynamic table box and page margins', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await expect(page.locator('[data-page-surface]').first()).toBeAttached()
  const ids = await page.evaluate(async () => {
    const { NO_TEMPLATE_ID } = await import('/@sdk/core/document-model.ts')
    const store = window.__designer.store()
    store.document.create()
    store.view.setZoom(1)
    const sheet = store.page.active
    store.page.update(sheet.id, {
      height: 140,
      margins: { bottom: 30, left: 0, right: 0, top: 0 },
      templateId: NO_TEMPLATE_ID,
      width: 200,
    })
    const props = {
      columns: [{ title: '品名', width: 1 }],
      headerHeightMm: 8,
      headerHeightMode: 'fixed',
      minRowHeightMm: 10,
      padding: 1,
      pagination: {
        crossPage: true,
        fillEmptyRows: true,
        fixedRows: true,
        rowsPerPage: 10,
      },
      summary: { enabled: true },
    }
    const automatic = store.element.add('table', {
      bindings: { rows: 'items' },
      height: 80,
      props,
      width: 60,
      x: 5,
      y: 60,
    })
    const fixed = store.element.add('table', {
      bindings: { rows: 'items' },
      height: 80,
      props: { ...props, heightMode: 'fixed' },
      width: 60,
      x: 90,
      y: 60,
    })
    if (!automatic || !fixed) {
      throw new Error('Missing canvas tables')
    }
    return { automatic: automatic.id, fixed: fixed.id }
  })
  const automatic = page.locator(`[data-element-id="${ids.automatic}"]`)
  const rows = automatic.locator('table > tbody > tr')
  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toHaveCSS('opacity', '1')
  await expect(rows.nth(1)).toHaveCSS('opacity', '0.35')
  await expect(automatic.locator('tfoot tr')).toHaveCSS('opacity', '1')
  const fixed = page.locator(
    `[data-element-id="${ids.fixed}"] table > tbody > tr`,
  )
  await expect(fixed).toHaveCount(1)
})

test('fits all static canvas cells and summary at the minimum height', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  const id = await page.evaluate(() => {
    const store = window.__designer.store()
    store.document.create()
    store.view.setZoom(1)
    const node = store.element.add('table', {
      height: 20,
      props: {
        columns: [{ title: '品名', width: 1 }],
        heightMode: 'fixed',
        minRowHeightMm: 9,
        rows: [['第一行']],
      },
      width: 80,
    })
    if (!node) {
      throw new Error('Missing table')
    }
    return node.id
  })
  const element = page.locator(`[data-element-id="${id}"]`)
  const table = element.locator('table')
  const preview = element.locator('.absolute.inset-0.overflow-hidden')
  await expect(table.locator('tbody td')).toHaveText('第一行')
  const before = await preview.boundingBox()
  if (!before) {
    throw new Error('Missing table preview bounds')
  }

  await page.evaluate((id) => {
    window.__designer.store().element.updateProps(id, {
      cellOverrides: { '1:0': { color: '#123456', fontSize: 24 } },
      merges: [{ col: 0, colspan: 1, row: 1, rowspan: 2 }],
      rows: [['已编辑'], ['合并单元格'], [''], ['最后一行']],
      summary: { enabled: true },
    })
  }, id)
  await expect(table.locator('tbody tr')).toHaveCount(4)
  await expect(table.locator('tbody td')).toHaveText([
    '已编辑',
    '合并单元格',
    '最后一行',
  ])
  const merged = table.getByText('合并单元格')
  await expect(merged).toHaveAttribute('rowspan', '2')
  await expect(merged).toHaveCSS('color', 'rgb(18, 52, 86)')
  await expect(preview).toHaveCSS('overflow', 'hidden')
  const expanded = await preview.boundingBox()
  expect(expanded?.height).toBeGreaterThan(before.height)

  const minimum = await page.evaluate(async (id) => {
    const { createResizeStrategy } =
      await import('/@sdk/designer/interactions/resize-strategies.ts')
    const ctx = window.__designer
    const store = ctx.store()
    const node = store.element.get(id)
    if (!node) {
      throw new Error('Missing table')
    }
    const definition = ctx.elements.get(node.type)
    const sizing = definition?.getMinSize?.({ node, props: node.props })
    const resize = createResizeStrategy(
      [{ ...node, height: node.height + 10 }],
      {
        elements: ctx.elements,
        excludeIds: new Set([id]),
        handle: 's',
        keepRatio: false,
        page: store.page.active,
        snap: {
          gridSize: 1,
          snapElements: false,
          snapGrid: false,
          snapGuides: false,
          threshold: 0,
        },
      },
    )
    const start = { x: node.x + node.width / 2, y: node.y + node.height + 10 }
    const resized = resize?.({ ...start, y: node.y }, start).patches[0]?.patch
    store.element.update(id, { height: node.height + 10 })
    store.element.update(id, { height: 1 })
    const displayed = store.canvas
      .getPage(store.page.activeId)
      ?.elements.find((item) => item.id === id)
    return {
      displayed: displayed?.height,
      height: node.height,
      minimum: sizing?.height,
      resized: resized?.height,
    }
  }, id)
  expect(minimum.height).toBe(minimum.minimum)
  expect(minimum.displayed).toBe(minimum.height)
  expect(Math.abs((minimum.resized ?? 0) - minimum.height)).toBeLessThan(0.01)
  for (const zoom of [1, 0.5, 1.5]) {
    await page.evaluate(
      (zoom) => window.__designer.store().view.setZoom(zoom),
      zoom,
    )
    const reduced = await preview.boundingBox()
    const fullTable = await table.boundingBox()
    if (!fullTable || !reduced) {
      throw new Error('Missing table or preview bounds')
    }
    expect(Math.abs(reduced.height - fullTable.height)).toBeLessThan(0.1)
  }
})

test('shows static canvas text without resolving expressions while printing actual values', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await expect(page.locator('[data-page-surface]').first()).toBeAttached()
  const result = await page.evaluate(async () => {
    const ctx = window.__designer
    const stopLogging = ctx.events.on('*', console.log)
    const store = ctx.store()
    store.document.create()
    store.view.updateSettings({ previewWithData: false })
    store.dataSource.upsert({
      key: 'data',
      label: 'Data',
      sampleData: { name: 'Long '.repeat(80) },
      schema: [],
      type: 'object',
    })
    const node = store.element.add('table', {
      height: 1,
      props: {
        columns: [
          { title: '表头静态内容'.repeat(6) + '{{ data.name }}', width: 1 },
        ],
        heightMode: 'auto',
        nullText: 'placeholder',
        pagination: { crossPage: false },
        rows: [['DEFAULT DATA {{ data.name }}']],
        summary: {
          columns: {
            '0': {
              text: '表尾汇总内容'.repeat(6) + '{{ data.name }}',
              type: 'text',
            },
          },
          enabled: true,
        },
      },
      width: 120,
    })
    if (!node) {
      throw new Error('Missing table')
    }
    const definition = ctx.elements.get(node.type)
    const before = node.height
    store.element.update(node.id, { width: 20 })
    const narrow = node.height
    const minimum = definition?.getMinSize?.({ node, props: node.props }).height
    store.element.update(node.id, { width: 120 })
    const wide = node.height
    store.element.updateMany([{ id: node.id, patch: { height: 1, width: 20 } }])
    const batch = node.height
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    const selector = `[data-element-id="${node.id}"]`
    const initial = document.querySelector(selector)?.textContent
    store.view.updateSettings({ previewWithData: true })
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    const element = document.querySelector(selector)
    const displayed = store.canvas
      .getPage(store.page.activeId)
      ?.elements.find((item) => item.id === node.id)
    const { renderPrintTemplate } = await import('/@sdk/parser/index.ts')
    const output = await renderPrintTemplate(store.document.data, {
      data: { name: 'ACTUAL VALUE' },
    })
    stopLogging()
    return {
      batch,
      before,
      body: element?.querySelector('tbody')?.textContent,
      displayed: displayed?.height,
      initial,
      minimum,
      narrow,
      output: output.html,
      source: node.height,
      summary: element?.querySelector('tfoot')?.textContent,
      text: element?.textContent,
      wide,
    }
  })
  expect(result.narrow).toBeGreaterThan(result.before)
  expect(result.narrow).toBeCloseTo(result.minimum ?? 0, 2)
  expect(result.wide).toBe(result.narrow)
  expect(result.batch).toBeCloseTo(result.minimum ?? 0, 2)
  expect(result.text).toBe(result.initial)
  expect(result.text).not.toContain('{{')
  expect(result.body).toContain('DEFAULT DATA')
  expect(result.summary).toContain('表尾汇总内容')
  expect(result.displayed).toBe(result.source)
  expect(result.output).toContain('ACTUAL VALUE')
  expect(result.output).toContain('DEFAULT DATA')
})

for (const heightMode of ['auto', 'fixed'] as const) {
  test(`recalculates wrapped header and summary minimum during ${heightMode} resizing`, async ({
    page,
  }) => {
    await page.goto('/tests/standalone.html')
    await page.waitForFunction(() => Boolean(window.__designer))
    await expect(page.locator('[data-page-surface]').first()).toBeAttached()
    const result = await page.evaluate(async (heightMode) => {
      const { createResizeStrategy } =
        await import('/@sdk/designer/interactions/resize-strategies.ts')
      const ctx = window.__designer
      const stopLogging = ctx.events.on('*', console.log)
      const store = ctx.store()
      store.document.create()
      const node = store.element.add('table', {
        height: 1,
        props: {
          columns: [
            { title: '表头需要换行的完整静态标题'.repeat(4), width: 1 },
          ],
          heightMode,
          rows: [['Ignored data']],
          summary: {
            columns: {
              0: { text: '表尾需要换行的完整汇总说明'.repeat(4), type: 'text' },
            },
            enabled: true,
          },
        },
        width: 120,
      })
      if (!node) {
        throw new Error('Missing table')
      }
      const initial = node.height
      const resize = createResizeStrategy([node], {
        elements: ctx.elements,
        excludeIds: new Set([node.id]),
        handle: 'e',
        keepRatio: false,
        page: store.page.active,
        snap: {
          gridSize: 1,
          snapElements: false,
          snapGrid: false,
          snapGuides: false,
          threshold: 0.01,
        },
      })
      if (!resize) {
        throw new Error('Missing resize strategy')
      }
      const patches = resize(
        { x: 20, y: initial / 2 },
        { x: 120, y: initial / 2 },
      ).patches
      store.element.updateMany(patches)
      const narrow = node.height
      const minimum = ctx.elements
        .get(node.type)
        ?.getMinSize?.({ node, props: node.props }).height
      store.element.update(node.id, { width: 120 })
      const wide = node.height
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      )
      const element = document.querySelector(`[data-element-id="${node.id}"]`)
      const fits =
        (element?.querySelector('table')?.getBoundingClientRect().height ??
          0) <=
        (element?.getBoundingClientRect().height ?? 0) + 1
      stopLogging()
      return { fits, initial, minimum, narrow, wide }
    }, heightMode)
    expect(result.narrow).toBeGreaterThan(result.initial)
    expect(result.narrow).toBeCloseTo(result.minimum ?? 0, 2)
    expect(result.wide).toBe(result.narrow)
    expect(result.fits).toBe(true)
  })
}

test('resets inflated automatic table heights with one undo and preserves fixed heights', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  await page.waitForFunction(() => Boolean(window.__designer))
  await expect(page.locator('[data-page-surface]').first()).toBeAttached()
  const result = await page.evaluate(async () => {
    const ctx = window.__designer
    const store = ctx.store()
    const events: string[] = []
    const stop = ctx.events.on('*', (name) => events.push(name))
    const stopLogging = ctx.events.on('*', console.log)
    store.document.create()
    store.dataSource.upsert({
      key: 'data',
      label: 'Data',
      sampleData: { name: '123' },
      schema: [],
      type: 'object',
    })
    const props = {
      columns: [{ title: '{{ data.name }}', width: 1 }],
      heightMode: 'auto',
      rows: [['{{ data.name }}']],
    }
    const automatic = store.element.add('table', {
      height: 60,
      props,
      width: 15,
    })
    const fixed = store.element.add('table', {
      height: 60,
      props: { ...props, heightMode: 'fixed' },
      width: 15,
    })
    if (!automatic || !fixed) {
      throw new Error('Missing tables')
    }
    store.selection.set([automatic.id, fixed.id])
    store.history.reset()
    const snapshot = JSON.stringify(store.document.data)
    store.view.updateSettings({ previewWithData: true })
    const previewHeight = store.canvas
      .getPage(store.page.activeId)
      ?.elements.find((node) => node.id === automatic.id)?.height
    const untouched = snapshot === JSON.stringify(store.document.data)
    await ctx.commands.execute('element.resetPreviewSize')
    const resetHeight = automatic.height
    const fixedHeight = fixed.height
    store.history.undo()
    const restored = store.element.get(automatic.id)?.height
    stop()
    stopLogging()
    return {
      events,
      fixedHeight,
      previewHeight,
      resetHeight,
      restored,
      untouched,
    }
  })
  expect(result.untouched).toBe(true)
  expect(result.previewHeight).toBe(60)
  expect(result.resetHeight).toBeLessThan(20)
  expect(result.fixedHeight).toBe(60)
  expect(result.restored).toBe(60)
  expect(result.events).toContain('command:after')
  expect(result.events).toContain('element:updated')
  expect(result.events).toContain('history:pushed')
})

test('keeps automatic text height stable across measurement scales', async ({
  page,
}) => {
  await page.goto('/tests/standalone.html')
  const heights = await page.evaluate(async () => {
    const { textElement } =
      await import('/@sdk/elements/definitions/text-element.ts')
    const { measureTextHeightMm } =
      await import('/@sdk/elements/shared/text-style.ts')
    const props = {
      ...textElement.createProps(),
      padding: 2,
    } as unknown as Parameters<typeof measureTextHeightMm>[1]
    const text = '需要保持相同行数的文本内容 '.repeat(8)
    return [1, 2, 4].map((scale) => {
      return measureTextHeightMm(text, props, 35, (96 / 25.4) * scale)
    })
  })

  expect(heights[0]).toBeGreaterThan(10)
  for (const height of heights) {
    expect(Math.abs(height - heights[0])).toBeLessThan(0.4)
  }
})

test('fits built-in text in design and sample-data views', async ({ page }) => {
  await page.goto('/tests/standalone.html')
  const issues = await page.evaluate(async () => {
    const { createBuiltinTemplateProvider } =
      await import('/@sdk/designer/template-library/builtin-templates.ts')
    const { registerBuiltinElements } = await import('/@sdk/elements/index.ts')
    const { buildSampleInput } = await import('/@sdk/core/data-source.ts')
    const { expandDocument } = await import('/@sdk/core/document-expand.ts')
    const { stripTemplateExpressions } =
      await import('/@sdk/core/data-context.ts')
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
          if (!expanded.document.pages.includes(container)) {
            element.textContent = stripTemplateExpressions(element.textContent)
          }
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
