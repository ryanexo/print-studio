import { describe, expect, it } from 'vitest'

import type { ElementNode } from '@/core/types'
import type { PluginCanvas } from '@/designer/plugins/plugin-canvas'

import { createElement, createSeedDocument } from '@/core/document-model'
import { createEditorRuntime } from '@/designer/context/editor-runtime'
import { preparePluginRegistries } from '@/designer/plugins/plugin-bootstrap'
// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'
import { createRegistries } from '@/runtime/registries'

import {
  createPenEditPatch,
  movePenControl,
  penPointFromPage,
  penPointToPage,
} from '../editing-geometry'
import { createPenElement } from '../element'
import { createAnchor, createPenPatch, readPenPath } from '../geometry'

registerBuiltinElements()

function pathNode(): ElementNode {
  const registries = createRegistries(preparePluginRegistries({}))
  return createElement(
    'pen-path',
    createPenPatch(
      [
        createAnchor({ x: 20, y: 30 }),
        createAnchor({ x: 50, y: 60 }),
        createAnchor({ x: 70, y: 20 }),
      ],
      true,
    ),
    registries.elements,
  )
}

function installCanvas(
  context: ReturnType<typeof createEditorRuntime>,
): PluginCanvas {
  let canvas: PluginCanvas | undefined
  context.use({
    manifest: {
      apiVersion: '1.0',
      id: 'test:pen-edit',
      permissions: ['canvas', 'document:write'],
      version: '1.0.0',
    },
    setup(api) {
      canvas = api.canvas
    },
  })
  if (!canvas) {
    throw new Error('Canvas was not installed')
  }
  return canvas
}

describe('pen editing and startup resources', () => {
  it.each([false, true])(
    'selects a created path and respects continuous placement: %s',
    (continuous) => {
      const context = createEditorRuntime()
      try {
        const canvas = installCanvas(context)
        const store = context.store()
        const node = pathNode()
        store.view.setTool(`element:${node.type}`)
        store.view.updateSettings({ clickToCreate: continuous })
        canvas.add(node.type, node, store.scope.active.id)

        const created = store.scope.active.elements.at(-1)
        expect(store.selection.ids).toEqual([created?.id])
        expect(store.view.activeTool).toBe(
          continuous ? `element:${node.type}` : 'select',
        )
      } finally {
        context.dispose?.()
      }
    },
  )

  it('preserves paths restored from storage before the UI plugin is installed', () => {
    const document = createSeedDocument()
    const node = pathNode()
    document.pages[0].elements = [node]
    const context = createEditorRuntime({
      storage: { get: () => JSON.stringify(document), set() {} },
    })
    try {
      expect(context.store().document.data.pages[0].elements).toEqual([node])
      expect(context.elements.get('pen-path')?.toPdf).toBeTypeOf('function')
    } finally {
      context.dispose?.()
    }
  })

  it('keeps explicit host definitions authoritative over default startup resources', () => {
    const definition = { ...createPenElement(), label: 'Host path' }
    const context = createEditorRuntime({ elements: [definition] })
    try {
      expect(context.elements.get('pen-path')?.label).toBe('Host path')
    } finally {
      context.dispose?.()
    }
  })

  it('rebases edited bounds after nonuniform scaling and rotation without shifting other points', () => {
    const node = pathNode()
    node.width *= 2.3
    node.height *= 0.7
    node.rotation = 37
    node.props.fill = '#ff5500'
    const path = readPenPath(node.props)
    const originalPoint = penPointToPage(node, path.anchors[2].point)
    const moved = movePenControl(
      path.anchors[0],
      'point',
      { x: -15, y: -8 },
      false,
    )
    const expectedPoint = penPointToPage(node, moved.point)
    const patch = createPenEditPatch(node, [moved, ...path.anchors.slice(1)])
    const updated = { ...node, ...patch }
    const anchors = readPenPath(updated.props).anchors
    const actual = penPointToPage(updated, anchors[0].point)
    expect(actual.x).toBeCloseTo(expectedPoint.x, 8)
    expect(actual.y).toBeCloseTo(expectedPoint.y, 8)
    expect(penPointToPage(updated, anchors[2].point).x).toBeCloseTo(
      originalPoint.x,
      8,
    )
    expect(penPointToPage(updated, anchors[2].point).y).toBeCloseTo(
      originalPoint.y,
      8,
    )
    const roundTrip = penPointFromPage(updated, actual)
    expect(roundTrip.x).toBeCloseTo(anchors[0].point.x, 8)
    expect(roundTrip.y).toBeCloseTo(anchors[0].point.y, 8)
    expect(updated.props.fill).toBe('#ff5500')
    expect(updated.rotation).toBe(37)
  })

  it('moves anchor handles together and allows independent handle adjustment', () => {
    const anchor = {
      incoming: { x: 2, y: 4 },
      outgoing: { x: 8, y: 6 },
      point: { x: 5, y: 5 },
    }
    expect(movePenControl(anchor, 'point', { x: 10, y: 15 }, false)).toEqual({
      incoming: { x: 7, y: 14 },
      outgoing: { x: 13, y: 16 },
      point: { x: 10, y: 15 },
    })
    expect(
      movePenControl(anchor, 'outgoing', { x: 10, y: 0 }, false).incoming,
    ).toEqual({ x: 0, y: 10 })
    expect(
      movePenControl(anchor, 'outgoing', { x: 10, y: 0 }, true).incoming,
    ).toEqual(anchor.incoming)
  })

  it('commits a multi-step drag once and cancels edits on plugin unload', () => {
    const context = createEditorRuntime()
    try {
      const canvas = installCanvas(context)
      const store = context.store()
      const node = pathNode()
      const added = store.element.add(node.type, node)
      if (!added) {
        throw new Error('Missing path')
      }
      const original = store.document.getDocument().pages
      const edit = canvas.beginEdit(added.id)
      edit?.update({ x: 40 })
      edit?.update({ x: 55 })
      edit?.finish()
      store.history.undo()
      expect(store.document.getDocument().pages).toEqual(original)
      store.history.redo()
      expect(store.element.get(added.id)?.x).toBe(55)
      const pending = canvas.beginEdit(added.id)
      pending?.update({ x: 99 })
      context.plugins.dispose('test:pen-edit')
      expect(store.element.get(added.id)?.x).toBe(55)
      expect(() => pending?.update({ x: 100 })).toThrow()
    } finally {
      context.dispose?.()
    }
  })

  it('does not restore an obsolete drag snapshot after document replacement', () => {
    const context = createEditorRuntime()
    try {
      const canvas = installCanvas(context)
      const store = context.store()
      const node = pathNode()
      const added = store.element.add(node.type, node)
      if (!added) {
        throw new Error('Missing path')
      }
      const edit = canvas.beginEdit(added.id)
      edit?.update({ x: 999 })
      store.document.create()
      edit?.cancel()
      expect(store.scope.active?.elements).toHaveLength(0)
    } finally {
      context.dispose?.()
    }
  })
})
