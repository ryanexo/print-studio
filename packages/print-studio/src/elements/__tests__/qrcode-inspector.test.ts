import { describe, expect, it } from 'vitest'

import { registerBuiltinElements } from '..'
import { createElement, deserializeDocument } from '../../core/document-model'
import { getQrCodeFeedback, setQrCodeContent } from '../shared/qrcode-inspector'

registerBuiltinElements()

function feedback(value: string, version = 1, level = 'M') {
  const node = createElement('qrcode')
  node.props = { ...node.props, level, value, version }
  return getQrCodeFeedback(node)
}

describe('QR code inspector capacity validation', () => {
  it('defaults new QR codes to four quiet modules and preserves explicit margins on import', () => {
    expect(createElement('qrcode').props.margin).toBe(4)
    const { document } = deserializeDocument({
      pages: [
        {
          elements: [
            { props: { margin: 0 }, type: 'qrcode' },
            { props: { margin: 1 }, type: 'qrcode' },
          ],
        },
      ],
    })
    expect(document.pages[0].elements.map((node) => node.props.margin)).toEqual(
      [0, 1],
    )
  })

  it('raises a fixed version to the minimum with the content in one patch', () => {
    const node = createElement('qrcode')
    node.props = { ...node.props, value: 'a'.repeat(14), version: 1 }
    const patch = setQrCodeContent(node, 'value', '中'.repeat(5))
    expect(patch.props).toMatchObject({ value: '中'.repeat(5), version: 2 })
    expect(node.props.version).toBe(1)
    expect(getQrCodeFeedback({ ...node, ...patch }, node).info).toContain(
      '最低版本 2',
    )
  })

  it('also raises the version when increasing correction strength', () => {
    const node = createElement('qrcode')
    node.props = { ...node.props, value: 'abcdefgh', version: 1 }
    expect(setQrCodeContent(node, 'level', 'H').props).toMatchObject({
      level: 'H',
      version: 2,
    })
  })

  it('keeps automatic, sufficient, bound and unencodable versions unchanged', () => {
    const node = createElement('qrcode')
    for (const version of [0, 10]) {
      node.props = { ...node.props, version }
      expect(
        setQrCodeContent(node, 'value', 'a'.repeat(15)).props?.version,
      ).toBe(version)
    }
    node.props.version = 1
    for (const value of ['', '{{ order.code }}', 'a'.repeat(5000)]) {
      expect(setQrCodeContent(node, 'value', value).props?.version).toBe(1)
    }
  })

  it('accepts the exact byte capacity and suggests a valid version after overflow', () => {
    expect(feedback('a'.repeat(14)).error).toBeUndefined()
    expect(feedback('a'.repeat(15)).error).toContain('至少 2')
    expect(feedback('a'.repeat(15), 0).error).toBeUndefined()
    expect(feedback('a'.repeat(15), 2).error).toBeUndefined()
  })

  it('uses encoded capacity for Chinese, emoji, numeric and mixed content', () => {
    expect(feedback('中'.repeat(4)).error).toBeUndefined()
    expect(feedback('中'.repeat(5)).error).toContain('至少 2')
    expect(feedback('😀'.repeat(3)).error).toBeUndefined()
    expect(feedback('😀'.repeat(4)).error).toContain('至少 2')
    expect(feedback('1'.repeat(34)).error).toBeUndefined()
    expect(feedback('订单abc123中文😀', 0).error).toBeUndefined()
  })

  it('rechecks capacity when the correction level changes', () => {
    expect(feedback('abcdefgh', 1, 'M').error).toBeUndefined()
    expect(feedback('abcdefgh', 1, 'H').error).toContain('至少 2')
  })

  it('reports content exceeding the largest version even in automatic mode', () => {
    expect(feedback('a'.repeat(5000), 0).error).toContain('版本 40')
  })

  it('explains capacity before input and defers expressions to actual bound data', () => {
    expect(feedback('').help).toContain('中文')
    expect(feedback('').error).toContain('请输入编码内容')
    expect(feedback('{{ order.code }}').error).toBeUndefined()
    expect(feedback('{{ order.code }}').help).toContain('实际数据')
  })

  it.each([-1, 1.5, 41, NaN])('rejects an invalid version %s', (version) => {
    expect(feedback('abc', version).error).toContain('整数版本')
  })
})
