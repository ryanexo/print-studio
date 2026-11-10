import { expect, test } from '@playwright/test'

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
      sampleData: Array.from({ length: 100 }, () => ({ name: '商品' })),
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
