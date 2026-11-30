// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { nextTick } from 'vue'

import { penElement } from '../../elements/definitions/pen-element'
import { createAnchor } from '../../elements/pen/geometry'
import RepeatOverlay from '../components/stage/repeat-overlay.vue'
import {
  createEditorRuntime,
  EditorContextKey,
} from '../context/editor-runtime'

it('positions the repeat border and badge from the painted path bounds', async () => {
  const ctx = createEditorRuntime()
  const store = ctx.store()
  store.document.create()

  const node = store.element.add('pen-path', {
    height: 20,
    props: {
      anchors: [createAnchor({ x: 0, y: 5 }), createAnchor({ x: 20, y: 5 })],
      strokeWidth: 4,
      viewHeight: 10,
      viewWidth: 20,
    },
    rotation: 90,
    width: 20,
    x: 15,
    y: 20,
  })
  if (!node) {
    throw new Error('Missing pen fixture')
  }
  const page = store.page.active
  store.repeatGroup.create(page.id, [node.id])
  const wrapper = mount(RepeatOverlay, {
    global: { provide: { [EditorContextKey]: ctx } },
    props: { page, pxPerMm: 2 },
  })

  try {
    const border = wrapper.get<HTMLDivElement>('.border-dashed').element.style
    const badge = wrapper.get<HTMLButtonElement>('button').element.style
    expect([border.left, border.top, border.width, border.height]).toEqual([
      '42px',
      '36px',
      '16px',
      '48px',
    ])
    expect([badge.left, badge.top]).toEqual(['42px', '36px'])

    store.element.update(node.id, { rotation: 0 })
    await nextTick()
    expect([border.left, border.top, border.width, border.height]).toEqual([
      '26px',
      '52px',
      '48px',
      '16px',
    ])

    const release = ctx.elements.registerScoped(
      { ...penElement, getLayoutBounds: undefined },
      true,
    )
    await nextTick()
    expect([border.left, border.top, border.width, border.height]).toEqual([
      '30px',
      '40px',
      '40px',
      '40px',
    ])
    expect([badge.left, badge.top]).toEqual(['30px', '40px'])
    release()
  } finally {
    wrapper.unmount()
    ctx.dispose?.()
  }
})
