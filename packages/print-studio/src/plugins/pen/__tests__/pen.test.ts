import { GState, jsPDF } from 'jspdf'
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { createElement, createSeedDocument } from '@/core/document-model'
import { ElementRegistry } from '@/core/element-registry'
import { PdfDraw } from '@/core/render/pdf-draw'
import { installBuiltinCommands } from '@/designer/commands/builtins'
import { createEditorRuntime } from '@/designer/context/editor-runtime'
import { elementPreviewsPlugin } from '@/designer/plugins/element-previews'
import { registerBuiltinElements } from '@/elements'

import { createPenElement } from '../element'
import {
  createAnchor,
  createPenPatch,
  penPathData,
  readPenPath,
} from '../geometry'
import { penToolPlugin } from '../pen-plugin'

registerBuiltinElements()

describe('pen plugin', () => {
  it('uses tool appearance while preserving the drawn geometry', () => {
    const patch = createPenPatch(
      [createAnchor({ x: 10, y: 10 }), createAnchor({ x: 30, y: 30 })],
      true,
      { anchors: [], closed: false, stroke: '#ff0000', strokeWidth: 2 },
    )
    expect(patch.props).toMatchObject({
      closed: true,
      stroke: '#ff0000',
      strokeWidth: 2,
    })
    expect(readPenPath(patch.props).anchors).toHaveLength(2)
  })
  it('restores initial paths and preserves their preview across tool activation', () => {
    const definition = createPenElement()
    const initialDocument = createSeedDocument()
    const registry = new ElementRegistry()
    registry.register(definition)
    const path = createElement(
      definition.type,
      createPenPatch(
        [createAnchor({ x: 10, y: 10 }), createAnchor({ x: 30, y: 30 })],
        false,
      ),
      registry,
    )
    initialDocument.pages[0].elements = [path]
    const context = createEditorRuntime({
      initialDocument,
      strictInitialDocument: true,
    })
    context.plugins.trustHostPlugin(elementPreviewsPlugin)
    context.use(elementPreviewsPlugin)
    try {
      expect(context.store().document.data.pages[0].elements[0]?.id).toBe(
        path.id,
      )
      const previous = context.elements.get(definition.type)
      const preview = previous?.previewComponent
      expect(preview).toBeDefined()
      context.use(penToolPlugin)
      context.plugins.dispose(penToolPlugin.manifest.id)
      expect(context.elements.get(definition.type)).toBe(previous)
      expect(context.elements.get(definition.type)?.previewComponent).toBe(
        preview,
      )
    } finally {
      context.dispose?.()
    }
  })
  it('bounds the curve instead of its handles and emits cubic paths', () => {
    const first = createAnchor({ x: 10, y: 20 })
    first.incoming = { x: -1000, y: -1000 }
    first.outgoing = { x: 10, y: 120 }
    const second = createAnchor({ x: 50, y: 20 })
    second.incoming = { x: 50, y: 120 }
    second.outgoing = { x: 1000, y: 1000 }
    const patch = createPenPatch([first, second], false)
    const path = readPenPath(patch.props ?? {})
    expect(patch.x).toBe(9.5)
    expect(patch.y).toBe(19.5)
    expect(patch.width).toBe(41)
    expect(patch.height).toBe(76)
    expect(path.anchors[0].outgoing).toEqual({ x: 0.5, y: 100.5 })
    expect(penPathData(path.anchors)).toContain(
      'C 0.5 100.5 40.5 100.5 40.5 0.5',
    )
    expect(penPathData(path.anchors, true)).toMatch(/Z$/)
  })

  it('includes both internal extrema on both axes', () => {
    const first = createAnchor({ x: 0, y: 0 })
    first.outgoing = { x: 100, y: -100 }
    const second = createAnchor({ x: 0, y: 0 })
    second.incoming = { x: -100, y: 100 }
    const patch = createPenPatch([first, second], false)
    const extent = (100 * Math.sqrt(3)) / 6
    expect(patch.x).toBeCloseTo(-extent - 0.5, 8)
    expect(patch.y).toBeCloseTo(-extent - 0.5, 8)
    expect(patch.width).toBeCloseTo(2 * extent + 1, 8)
    expect(patch.height).toBeCloseTo(2 * extent + 1, 8)
  })

  it('includes the closing curve only for closed paths', () => {
    const first = createAnchor({ x: 0, y: 0 })
    first.incoming = { x: 0, y: -100 }
    const second = createAnchor({ x: 40, y: 0 })
    second.outgoing = { x: 40, y: -100 }
    expect(createPenPatch([first, second], false).height).toBe(1)
    const closed = createPenPatch([first, second], true)
    expect(closed.y).toBe(-75.5)
    expect(closed.height).toBe(76)
  })

  it('exports escaped SVG and vector PDF with fill and stroke', () => {
    const definition = createPenElement()
    const registry = new ElementRegistry()
    registry.register(definition)
    const patch = createPenPatch(
      [
        createAnchor({ x: 5, y: 5 }),
        createAnchor({ x: 30, y: 20 }),
        createAnchor({ x: 5, y: 40 }),
      ],
      true,
    )
    const node = createElement(definition.type, patch, registry)
    node.props.fill = '#ff0000'
    const pdf = new jsPDF()
    const draw = new PdfDraw(pdf, GState)
    const document = {
      pages: [],
    } as unknown as import('@/core/types').PrintDocument
    const page = {} as import('@/core/types').PageNode
    definition.toPdf({ document, draw, node, page, pdf, props: node.props })
    expect(pdf.output()).toContain(' c\n')
    expect(pdf.output()).toContain('\nB\n')
    const html = definition.toHtml({
      document,
      node,
      page,
      props: { ...node.props, stroke: '" onload="alert(1)' },
    })
    expect(html).toContain('&quot; onload=&quot;')
    expect(html).toContain('preserveAspectRatio="none"')
  })

  it('revokes canvas access and removes registrations on unload', () => {
    const context = createEditorRuntime()
    const disposeCommands = installBuiltinCommands(context)
    try {
      context.use(penToolPlugin)
      expect(context.commands.get('tool.use.element:pen-path')?.shortcut).toBe(
        'p',
      )
      expect(context.elements.get('pen-path')).toBeDefined()
      expect(context.extensions.list('designer.shell.after')).toHaveLength(1)
      context.store().view.setTool('element:pen-path')
      context.plugins.dispose(penToolPlugin.manifest.id)
      expect(context.store().view.activeTool).toBe('select')
      expect(context.commands.has('tool.use.element:pen-path')).toBe(false)
      expect(context.elements.get('pen-path')?.toHtml).toBeTypeOf('function')
      expect(context.extensions.list('designer.shell.after')).toHaveLength(0)
    } finally {
      disposeCommands()
      context.dispose?.()
    }
  })

  it('leaves an overridden command installed but deselects an unavailable tool', () => {
    const context = createEditorRuntime()
    const disposeCommands = installBuiltinCommands(context)
    const id = 'tool.use.element:pen-path'
    try {
      context.use(penToolPlugin)
      context.use({
        manifest: {
          apiVersion: '1.0',
          id: 'test:tool-command-override',
          permissions: ['canvas', 'commands'],
          version: '1.0.0',
        },
        setup(api) {
          api.commands.register({
            id,
            run(context) {
              context.canvas.setTool('element:pen-path')
            },
            title: 'Override',
          })
        },
      })
      context.store().view.setTool('element:pen-path')
      context.plugins.dispose(penToolPlugin.manifest.id)

      expect(context.store().view.activeTool).toBe('select')
      expect(context.commands.get(id)?.title).toBe('Override')
      expect(
        context.elements
          .listCreatable()
          .some((item) => item.type === 'pen-path'),
      ).toBe(false)
    } finally {
      disposeCommands()
      context.dispose?.()
    }
  })
})
