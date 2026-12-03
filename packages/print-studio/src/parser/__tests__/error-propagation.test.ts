// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createElement, createPage } from '../../core/document-model'
import { ElementRegistry } from '../../core/element-registry'
import { registerBuiltinElements } from '../../elements'
import { rectElement } from '../../elements/definitions/rect-element'
import { createAnchor } from '../../elements/pen/geometry'
import { HtmlParser } from '../v1.0.0/html-parser'
import { PdfParser } from '../v1.0.0/pdf-parser'

registerBuiltinElements()

afterEach(() => {
  vi.restoreAllMocks()
})

describe('parser error propagation', () => {
  it('isolates rotated output when a canvas context is unavailable', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const drawElement = vi.fn()
    const elements = new ElementRegistry()
    elements.register({ ...rectElement, toPdf: drawElement })
    const page = createPage()
    const node = createElement('rect', {}, elements)
    node.rotation = 45
    page.elements.push(node)

    const warnings: string[] = []
    await expect(
      new PdfParser(elements).parse(
        { name: 'Failure', pages: [page], version: '1.0' },
        { onWarning: (message) => warnings.push(message) },
      ),
    ).resolves.toBeInstanceOf(Blob)
    expect(warnings).toHaveLength(1)
    expect(drawElement).not.toHaveBeenCalled()
  })

  it('allocates raster space for a rotated pen stroke outside the node box', async () => {
    const sizes: number[][] = []
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      function (this: HTMLCanvasElement) {
        sizes.push([this.width, this.height])
        return null
      },
    )
    const page = createPage()
    page.elements.push(
      createElement('pen-path', {
        height: 20,
        props: {
          anchors: [
            createAnchor({ x: 0, y: 5 }),
            createAnchor({ x: 20, y: 5 }),
          ],
          strokeWidth: 4,
          viewHeight: 10,
          viewWidth: 20,
        },
        rotation: 90,
        width: 20,
        x: 15,
        y: 20,
      }),
    )

    await new PdfParser().parse(
      { name: 'Pen', pages: [page], version: '1.0' },
      { rasterPxPerMm: 10 },
    )
    expect(sizes).toContainEqual([200, 240])
  })

  it.each(['html', 'pdf', 'rotatedPdf'] as const)(
    'isolates %s output when an element renderer fails',
    async (format) => {
      const failure = new Error('Renderer failed')
      const elements = new ElementRegistry()
      elements.register({
        ...rectElement,
        toHtml({ node }) {
          if (node.name === 'healthy') {
            return 'healthy output'
          }
          throw failure
        },
        toPdf({ node }) {
          if (node.name === 'healthy') {
            return
          }
          throw failure
        },
      })
      const page = createPage()
      const node = createElement('rect', {}, elements)
      node.rotation = format === 'rotatedPdf' ? 45 : 0
      page.elements.push(node)
      const parser =
        format === 'html' ? new HtmlParser(elements) : new PdfParser(elements)
      page.elements.push(createElement('rect', { name: 'healthy' }, elements))
      const warnings: string[] = []
      const output = await parser.parse(
        { name: 'Failure', pages: [page], version: '1.0' },
        { onWarning: (message) => warnings.push(message) },
      )
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toContain(node.name)
      if (format === 'html') {
        expect(output).toContain('healthy output')
      } else {
        expect(output).toBeInstanceOf(Blob)
      }
    },
  )
})
