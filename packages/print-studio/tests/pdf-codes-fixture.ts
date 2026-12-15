import type { Printer } from '/@sdk/printer'
import type { ReadableBarcodeFormat } from 'zxing-wasm/reader'

import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import zxingWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

import { createElement, createPage } from '/@sdk/core/document-model'
import { createPrinter } from '/@sdk/printer'

const samples = [
  {
    format: 'Code128',
    height: 14,
    rotation: 0,
    value: 'PS-20261204',
    width: 48,
  },
  { format: 'Code39', height: 14, rotation: 0, value: 'BIN-42', width: 48 },
  {
    format: 'EAN13',
    height: 18,
    rotation: 0,
    value: '5901234123457',
    width: 44,
  },
  { format: 'ITF', height: 12, rotation: 0, value: '1234567890', width: 42 },
  { format: 'QRCode', height: 15, rotation: 0, value: '短码 A-42', width: 15 },
  {
    format: 'QRCode',
    height: 24,
    rotation: 25,
    value: 'https://example.com/labels/PS-20261204',
    width: 24,
  },
] as const satisfies readonly {
  format: ReadableBarcodeFormat
  height: number
  rotation: number
  value: string
  width: number
}[]

const eanLabels = [
  [30, 8],
  [35, 8],
  [40, 8],
  [40, 15],
  [40, 25],
].map(([width, height]) => {
  return {
    format: 'EAN13',
    height,
    rotation: 0,
    value: '5901234123457',
    width,
  } as const
})

const labels = [
  ...eanLabels,
  ...[30, 35, 40].map((width) => {
    return {
      format: 'Code128',
      height: 10,
      rotation: 0,
      value: '1234567890',
      width,
    } as const
  }),
  {
    format: 'Code128',
    height: 10,
    rotation: 0,
    value: 'SKU-12345678',
    width: 30,
  },
  {
    format: 'Code128',
    height: 10,
    rotation: 0,
    value: 'ABC123456789',
    width: 40,
  },
] as const

/** 直接识读浏览器截图而非重新渲染 SVG。 */
export async function scanScreenLabel(png: number[]) {
  prepareZXingModule({ overrides: { locateFile: () => zxingWasmUrl } })
  const bitmap = await createImageBitmap(
    new Blob([new Uint8Array(png)], { type: 'image/png' }),
  )
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('Missing screenshot context')
  }
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  const codes = await readBarcodes(image, { formats: ['EAN13', 'Code128'] })
  const row = context.getImageData(
    0,
    Math.floor(canvas.height / 4),
    canvas.width,
    1,
  ).data
  const intensities = Array.from({ length: canvas.width }, (_, x) => row[x * 4])
  return { pixels: intensities, values: codes.map((code) => code.text) }
}

type CodeFixtureMode = 'elements' | 'labels' | 'table'

/** 交替覆盖常规尺寸和超高媒体列。 */
function tableDisplay(format: string, height: number, index: number) {
  const heightMm = index % 2 === 0 ? height : 160
  return format === 'QRCode'
    ? {
        borderColor: '#64748b',
        borderWidth: 0.1,
        color: '#152339',
        heightMm,
        level: 'H',
        logo: document.createElement('canvas').toDataURL(),
        logoSize: 10,
        margin: 3,
        type: 'qrcode',
        version: 6,
      }
    : {
        background: '#ffffff',
        color: '#152339',
        fontSize: 8,
        format: format.toUpperCase(),
        heightMm,
        margin: format === 'ITF' ? 5 : 2,
        type: 'barcode',
      }
}

/** 浏览器打印与 PDF 导出使用相同的页面、位置和元素参数。 */
function codePages(printer: Printer, mode: CodeFixtureMode) {
  const smallLabels = mode === 'labels'
  const fixtures = smallLabels ? labels : samples
  return fixtures.map((sample, index) => {
    const page = smallLabels ? createPage(50, 30) : createPage(60, 40)
    page.templateId = 'template-none'
    const { format, height, rotation, value, width } = sample
    const isQrCode = format === 'QRCode'
    if (mode === 'table') {
      const display = tableDisplay(format, height, index)
      page.elements.push(
        createElement(
          'table',
          {
            bindings: { rows: `items${index}` },
            height: 32,
            props: {
              columns: [{ bind: 'value', display, title: 'Code', width: 1 }],
              headerVisible: false,
              merges: [{ col: 0, colspan: 1, row: 0, rowspan: 3 }],
              pagination: { fixedRows: true, rowsPerPage: 1 },
            },
            width: 56,
            x: 2,
            y: 2,
          },
          printer.elements,
        ),
      )
      return page
    }
    page.elements.push(
      createElement(
        isQrCode ? 'qrcode' : 'barcode',
        {
          height,
          props: isQrCode ? { value } : { format: format.toUpperCase(), value },
          rotation,
          width,
          x: (page.width - width) / 2,
          y: (page.height - height) / 2,
        },
        printer.elements,
      ),
    )
    return page
  })
}

/** 生成可直接交给浏览器打印的标签页。 */
export async function printLabelHtml() {
  const printer = createPrinter()
  try {
    const pages = codePages(printer, 'labels')
    return await printer.toHTML(
      { name: 'Small labels', pages, version: '1.0' },
      {},
    )
  } finally {
    printer.dispose()
  }
}

/** 从真实导出 PDF 的页面像素读取条形码与二维码，并保留 PDF 供实机打样。 */
export async function scanPdfCodes(mode: CodeFixtureMode = 'elements') {
  const printer = createPrinter()
  let rendered
  try {
    const pages = codePages(printer, mode)
    rendered = await printer.toPDF(
      { name: 'PDF code print samples', pages, version: '1.0' },
      mode === 'table'
        ? Object.fromEntries(
            samples.map((sample, index) => [
              `items${index}`,
              [
                { value: sample.value },
                { value: 'covered-1' },
                { value: 'covered-2' },
              ],
            ]),
          )
        : {},
    )
  } finally {
    printer.dispose()
  }

  const bytes = new Uint8Array(await rendered.blob.arrayBuffer())
  const readings = await scanPrintedPages(bytes, mode)
  return { bytes: Array.from(bytes), readings, warnings: rendered.warnings }
}

/** 同一组小标签经浏览器打印和直接导出后都按实际纸张尺寸解码。 */
export async function scanPrintedPages(
  bytes: Uint8Array,
  mode: CodeFixtureMode = 'labels',
) {
  const fixtures = mode === 'labels' ? labels : samples
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  prepareZXingModule({ overrides: { locateFile: () => zxingWasmUrl } })
  const loading = getDocument({ data: bytes.slice(), useWasm: false })
  const readings = []
  try {
    const pdf = await loading.promise
    const expected = fixtures.flatMap((sample) =>
      Array.from({ length: mode === 'table' ? 3 : 1 }, () => sample),
    )
    if (pdf.numPages !== expected.length) {
      throw new Error(`Unexpected PDF page count: ${pdf.numPages}`)
    }
    for (const [index, sample] of expected.entries()) {
      const page = await pdf.getPage(index + 1)
      if (mode === 'labels') {
        const size = page.getViewport({ scale: 25.4 / 72 })
        if (
          Math.abs(size.width - 50) > 0.2 ||
          Math.abs(size.height - 30) > 0.2
        ) {
          throw new Error(
            `Unexpected label dimensions: ${size.width} × ${size.height}`,
          )
        }
      }
      for (const dpi of [203, 300]) {
        const viewport = page.getViewport({ scale: dpi / 72 })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) {
          throw new Error('Missing PDF rasterization context')
        }
        await page.render({ canvas, viewport }).promise
        const decoded = await readBarcodes(
          context.getImageData(0, 0, canvas.width, canvas.height),
          {
            formats: [sample.format],
            textMode: 'Plain',
          },
        )
        readings.push({
          dpi,
          expected: { format: sample.format, text: sample.value },
          page: index + 1,
          results: decoded.map(({ format, text }) => {
            return { format, text }
          }),
        })
      }
    }
  } finally {
    await loading.destroy()
  }
  return readings
}

/** 在真实 PDF 页面上量取纯红色测试图片的边界，单位 mm，同时验证 cover 裁剪。 */
export async function measureRedImages(blob: Blob) {
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  const loading = getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    useWasm: false,
  })
  try {
    const pdf = await loading.promise
    const boxes = []
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index)
      const viewport = page.getViewport({ scale: (4 * 25.4) / 72 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await page.render({ canvas, viewport }).promise
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        throw new Error('Missing canvas context')
      }
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
      let bottom = -1,
        left = canvas.width,
        right = -1,
        top = canvas.height
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const i = (y * canvas.width + x) * 4
          if (data[i] > 200 && data[i + 1] < 50 && data[i + 2] < 50) {
            left = Math.min(left, x)
            right = Math.max(right, x)
            top = Math.min(top, y)
            bottom = Math.max(bottom, y)
          }
        }
      }
      boxes.push({
        height: (bottom - top + 1) / 4,
        width: (right - left + 1) / 4,
        x: left / 4,
        y: top / 4,
      })
    }
    return boxes
  } finally {
    await loading.destroy()
  }
}
