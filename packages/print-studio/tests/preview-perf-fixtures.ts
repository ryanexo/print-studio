import type { PrintDocument } from '/@sdk-release/core.js'

import {
  createBuiltinElementRegistry,
  createElement,
  createPage,
} from '/@sdk-release/core.js'

export const scenarios = [
  'table',
  'codes',
  'images-shared',
  'images-unique',
  'images-large',
  'light',
] as const
export type Scenario = (typeof scenarios)[number]

const registry = createBuiltinElementRegistry()
const logo = new URL('../src/assets/logo.png', import.meta.url).href
const largeImage = new URL(
  '../../../docs/public/images/designer-guide/follow-block-preview.png',
  import.meta.url,
).href

function element(...[type, props]: Parameters<typeof createElement>) {
  return createElement(type, props, registry)
}

/** 用单个绑定表格跨页渲染 30 条 × 12 列，不预生成每页的小表格。 */
function table(pages: number) {
  const page = createPage()
  const columns = Array.from({ length: 12 }, (_, i) => {
    return { bind: `col${i}`, title: `C${i + 1}`, width: 1 }
  })
  page.elements.push(
    element('table', {
      bindings: { rows: 'items' },
      height: 270,
      props: {
        boxHeightMm: 270,
        columns,
        fontSize: 8,
        headerFontSize: 8,
        headerPaddingMm: 0.6,
        padding: 0.6,
        pagination: { crossPage: true, fixedRows: true, rowsPerPage: 30 },
      },
      width: 190,
      x: 10,
      y: 10,
    }),
  )
  const items = Array.from({ length: 30 * pages }, (_, row) =>
    Object.fromEntries(
      columns.map(({ bind }, col) => [
        bind,
        (row * columns.length + col).toString(36),
      ]),
    ),
  )
  return { input: { items }, pages: [page] }
}

/** 实际展开 4 列 × 3 行的标签区块；每项含两种一维码、二维码、底框与文字。 */
function codes(pages: number) {
  const page = createPage(200, 140)
  page.templateId = 'template-none'
  page.elements.push(
    element('rect', { height: 35, width: 43, x: 8, y: 8 }),
    element('barcode', {
      bindings: { value: 'code128' },
      height: 9,
      props: { format: 'CODE128' },
      width: 40,
      x: 9,
      y: 9,
    }),
    element('barcode', {
      bindings: { value: 'code39' },
      height: 9,
      props: { displayValue: false, format: 'CODE39' },
      width: 40,
      x: 9,
      y: 18,
    }),
    element('qrcode', {
      bindings: { value: 'qr' },
      height: 13,
      props: { level: 'Q' },
      width: 13,
      x: 9,
      y: 28,
    }),
    element('text', {
      height: 9,
      props: { text: '{{ code39 }}' },
      width: 25,
      x: 23,
      y: 29,
    }),
  )
  const items = Array.from({ length: 12 * pages }, (_, index) => {
    return {
      code39: `BIN-${String(index + 1).padStart(7, '0')}`,
      code128: `ORDER-${String(index + 1).padStart(8, '0')}-W12`,
      qr: `https://print.test/orders/${index + 1}?warehouse=12&destination=RET`,
    }
  })
  const repeatGroups: PrintDocument['repeatGroups'] = [
    {
      collection: 'items',
      columns: 4,
      direction: 'grid',
      elementIds: page.elements.map(({ id }) => id),
      gapX: 4,
      gapY: 5,
      id: 'barcode-label-grid',
      name: 'Barcode label grid',
      pageId: page.id,
    },
  ]
  return { input: { items }, pages: [page], repeatGroups }
}

/** 每页两张非内联 PNG。独立 URL 复用同一个文件，隔离缓存键的影响。 */
function explicitPages(scenario: Scenario, pages: number) {
  return {
    input: {},
    pages: Array.from({ length: pages }, (_, index) => {
      const page = createPage()
      page.elements.push(
        element('text', {
          height: 10,
          props: { text: `Page ${index + 1}` },
          width: 120,
          x: 10,
          y: 10,
        }),
      )
      if (scenario !== 'light') {
        for (let slot = 0; slot < 2; slot++) {
          const src =
            scenario === 'images-unique'
              ? `${logo}?preview-image=${index * 2 + slot}`
              : scenario === 'images-large'
                ? largeImage
                : logo
          page.elements.push(
            element('image', {
              height: 100,
              props: { src },
              width: 175,
              x: 15,
              y: 30 + slot * 105,
            }),
          )
        }
      }
      return page
    }),
  }
}

export function buildWorkload(scenario: Scenario, pages: number) {
  const { input, ...content } =
    scenario === 'table'
      ? table(pages)
      : scenario === 'codes'
        ? codes(pages)
        : explicitPages(scenario, pages)
  const template: PrintDocument = {
    name: `Preview stress: ${scenario}`,
    version: '1.0',
    ...content,
  }
  return { input, template }
}
