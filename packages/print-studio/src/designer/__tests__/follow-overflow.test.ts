import { describe, expect, it } from 'vitest'

import type { FollowBlock, PageNode } from '../../core/types'

import { createElement, createPage } from '../../core/document-model'
import { createBuiltinElementRegistry } from '../../elements'
import {
  getFollowBlockGeometry,
  getVisibleTargetBounds,
} from '../services/follow-overflow'

const elements = createBuiltinElementRegistry()

function targetAt(x: number, visible = true) {
  return createElement(
    'rect',
    { height: 10, visible, width: 10, x, y: 20 },
    elements,
  )
}

describe('跟随组越界提示', () => {
  it('贴边不算越界，任意边越界都会被识别', () => {
    const node = targetAt(90)
    const page: PageNode = {
      ...createPage(),
      elements: [node],
      height: 100,
      width: 100,
    }
    const block: FollowBlock = {
      elementIds: [node.id],
      gap: 0,
      id: 'block',
      name: '跟随组',
      pageId: page.id,
      target: { id: 'target', kind: 'element' },
    }
    expect(getFollowBlockGeometry(page, block, elements).overflow).toBe(false)
    for (const [x, y] of [
      [90.01, 20],
      [-0.01, 20],
      [20, -0.01],
      [20, 90.01],
    ]) {
      node.x = x
      node.y = y
      expect(getFollowBlockGeometry(page, block, elements).overflow).toBe(true)
    }
  })

  it('只使用与纸张相交的可见成员计算目标锚点', () => {
    const page = { height: 100, width: 100 }
    const nodes = [targetAt(-20), targetAt(120), targetAt(30, false)]
    expect(getVisibleTargetBounds(nodes, page, elements)).toBeNull()
    expect(
      getVisibleTargetBounds([...nodes, targetAt(95)], page, elements),
    ).toEqual({
      height: 10,
      width: 10,
      x: 95,
      y: 20,
    })
  })
})
