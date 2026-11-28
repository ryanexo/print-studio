import { describe, expect, it } from 'vitest'

import {
  copiesValid,
  forPrintDevice,
  percentValid,
  printDeviceCapabilities,
  printFormValues,
  rangesValid,
  readPrintForm,
} from '../renderer/components/printing/print-parameters'
import {
  parseQuickPrintInput,
  quickPrintMaxMiB,
  quickPrintRequest,
  readQuickPrintTemplate,
} from '../renderer/services/quick-print'

const document = {
  name: 'Label',
  pages: [
    {
      background: '#fff',
      elements: [],
      guides: [],
      height: 60,
      id: 'label',
      name: 'Label',
      width: 90,
    },
  ],
  version: '1.0',
}

/** 创建可用于文件选择和拖放的 JSON 模板。 */
function templateFile(name = 'Label.JSON', value: unknown = document): File {
  return new File([JSON.stringify(value)], name, { type: 'application/json' })
}

describe('local template draft', () => {
  it('keeps the selected template and pasted data in the queue request', async () => {
    const template = await readQuickPrintTemplate([templateFile()])
    const input = parseQuickPrintInput('{"name":"样品","items":[1,2]}')
    expect(template.name).toBe('Label.JSON')
    expect(
      quickPrintRequest(template.document, input, 'office', 2, 'draft'),
    ).toEqual({
      copies: 2,
      document,
      idempotencyKey: 'draft',
      input: { items: [1, 2], name: '样品' },
      printerName: 'office',
    })
    expect(
      quickPrintRequest(
        template.document,
        parseQuickPrintInput('{}'),
        'office',
        1,
        'draft',
      ).input,
    ).toEqual({})
    expect(() =>
      quickPrintRequest(template.document, input, 'office', 0, 'draft'),
    ).toThrow()
    expect(() =>
      quickPrintRequest(
        template.document,
        { data: '样'.repeat(2 * 1024 ** 2) },
        'office',
        1,
        'draft',
      ),
    ).toThrow('打印请求超过')
  })

  it('rejects unsupported files, malformed templates and oversize files', async () => {
    const file = templateFile()
    await expect(readQuickPrintTemplate([file, file])).rejects.toThrow(
      '每次只能选择一个',
    )
    await expect(
      readQuickPrintTemplate([templateFile('label.pdf')]),
    ).rejects.toThrow('每次只能选择一个')
    await expect(
      readQuickPrintTemplate([templateFile('empty.json', { pages: [] })]),
    ).rejects.toThrow('不是有效的打印模板')
    await expect(
      readQuickPrintTemplate([new File(['{'], 'invalid.json')]),
    ).rejects.toThrow('不是有效的打印模板')
    await expect(
      readQuickPrintTemplate([
        new File(
          [new Uint8Array(quickPrintMaxMiB * 1024 ** 2 + 1)],
          'large.json',
        ),
      ]),
    ).rejects.toThrow('限制')
  })

  it.each(['', '[1,2]', 'null', 'true', '"value"', '{broken'])(
    'rejects input that is not a JSON object: %j',
    (value) => {
      expect(() => parseQuickPrintInput(value)).toThrow('有效的 JSON 对象')
    },
  )
})

describe('quick print parameters', () => {
  it('defaults to preview and all pages', () => {
    const settings = readPrintForm(printFormValues())
    expect(settings).toMatchObject({
      mode: 'preview',
      pageParity: 'all',
      scaling: { mode: 'actual' },
    })
    expect(settings).not.toHaveProperty('pageRanges')
  })

  it('converts a single selected page and serializes all requested parameters', () => {
    const settings = readPrintForm({
      ...printFormValues(),
      color: 'grayscale',
      duplex: 'short-edge',
      mode: 'silent',
      orientation: 'landscape',
      pageNumbers: '3',
      paperName: 'A5',
      parity: 'odd',
      percent: 125,
      rangeMode: 'pages',
      scaling: 'custom',
    })
    expect(
      quickPrintRequest(document, {}, 'office', 2, 'options', settings).options,
    ).toEqual({
      duplex: 'short-edge',
      grayscale: true,
      mode: 'silent',
      orientation: 'landscape',
      pageParity: 'odd',
      pageRanges: [{ from: 3, to: 3 }],
      paperName: 'A5',
      scaling: { mode: 'custom', percent: 125 },
    })
  })

  it('accepts multiple ranges and rejects malformed ranges', () => {
    const draft = { ...printFormValues(), rangeMode: 'ranges' as const }
    expect(readPrintForm({ ...draft, ranges: '3–4, 7，9' }).pageRanges).toEqual(
      [
        { from: 3, to: 4 },
        { from: 7, to: 7 },
        { from: 9, to: 9 },
      ],
    )
    expect(() => readPrintForm({ ...draft, ranges: '3-' })).toThrow()
  })

  it('marks range and percent drafts as invalid before submission', () => {
    expect(rangesValid('1-3, 5')).toBe(true)
    expect(rangesValid('3-1')).toBe(false)
    expect(rangesValid('2-99, x')).toBe(false)
    expect(rangesValid('')).toBe(false)
    expect(percentValid(100)).toBe(true)
    expect(percentValid(10)).toBe(true)
    expect(percentValid(200)).toBe(true)
    expect(percentValid(9)).toBe(false)
    expect(percentValid(201)).toBe(false)
    expect(percentValid(12.5)).toBe(false)
  })

  it('supports disjoint page numbers without accepting intervals in page-number mode', () => {
    const values = {
      ...printFormValues(),
      pageNumbers: '1,3，5',
      rangeMode: 'pages' as const,
    }
    expect(readPrintForm(values).pageRanges).toEqual([
      { from: 1, to: 1 },
      { from: 3, to: 3 },
      { from: 5, to: 5 },
    ])
    expect(rangesValid('1-3', 'pages')).toBe(false)
    expect(rangesValid('0,2', 'pages')).toBe(false)
    expect(copiesValid(1)).toBe(true)
    expect(copiesValid('')).toBe(false)
    expect(copiesValid(1.5)).toBe(false)
  })

  it('limits device parameters only when capabilities are explicitly reported', () => {
    const values = { ...printFormValues(), duplex: 'short-edge' as const }
    const printer = {
      description: '',
      displayName: 'Office',
      isDefault: true,
      name: 'office',
    }
    expect(printDeviceCapabilities(printer)).toEqual({
      color: undefined,
      longEdge: undefined,
      shortEdge: undefined,
    })
    expect(forPrintDevice(values, printer)).toEqual(values)
    expect(
      forPrintDevice(values, {
        ...printer,
        options: {
          'color-supported': 'false',
          'sides-supported': 'one-sided,two-sided-long-edge',
        },
      }),
    ).toMatchObject({ color: 'grayscale', duplex: 'none' })
  })
})
