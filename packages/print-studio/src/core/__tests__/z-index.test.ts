import { describe, expect, it } from 'vitest'

import { createZIndexState, ZIndexManager } from '../z-index'

describe('ZIndexManager', () => {
  it('allocates globally across popup types and promotes individual instances', () => {
    const manager = new ZIndexManager(createZIndexState())
    const dialog = manager.open()
    const menu = manager.open()
    const child = manager.open()
    expect(manager.get(dialog)?.zIndex).toBe(2001)
    expect(manager.get(menu)?.zIndex).toBe(2002)
    expect(manager.isTop(child)).toBe(true)
    expect(manager.isTop(dialog)).toBe(false)

    expect(manager.bringToFront(dialog)).toBe(2004)
    expect(manager.get(child)?.zIndex).toBe(2003)
    expect(manager.isTop(dialog)).toBe(true)
    manager.close(menu)
    manager.close(dialog)
    manager.close(dialog)
    expect(manager.isTop(child)).toBe(true)
    expect(manager.bringToFront(dialog)).toBeUndefined()
    expect(manager.nextZIndex()).toBe(2005)
  })

  it('reserves explicit values and keeps noninteractive notifications out of keyboard ordering', () => {
    const manager = new ZIndexManager(createZIndexState())
    const dialog = manager.open({ zIndex: 8000 })
    const toast = manager.open({ interactive: false })
    expect(manager.get(toast)?.zIndex).toBe(8001)
    expect(manager.isTop(dialog)).toBe(true)
    expect(manager.isTop(toast)).toBe(false)
    const lower = manager.open({ zIndex: 100 })
    expect(manager.isTop(lower)).toBe(false)
    expect(manager.isTop(dialog)).toBe(true)
    expect(manager.nextZIndex()).toBe(8002)
  })

  it('configures the base without lowering the allocation cursor or changing active instances', () => {
    const manager = new ZIndexManager(createZIndexState(3000))
    const parent = manager.open()
    manager.configure(6000)
    expect(manager.initialZIndex).toBe(6000)
    expect(manager.nextZIndex()).toBe(6001)
    expect(manager.get(parent)?.zIndex).toBe(3001)
    manager.configure(1000)
    expect(manager.nextZIndex()).toBe(6002)
  })

  it('uses a deterministic top instance for equal explicit values', () => {
    const manager = new ZIndexManager(createZIndexState())
    const parent = manager.open({ zIndex: 3000 })
    const child = manager.open({ zIndex: 3000 })
    expect(manager.isTop(child)).toBe(true)
    expect(manager.isTop(parent)).toBe(false)
    manager.close(child)
    expect(manager.isTop(parent)).toBe(true)
  })

  it('rejects invalid values and allocation overflow without corrupting state', () => {
    const state = createZIndexState()
    const manager = new ZIndexManager(state)
    for (const value of [NaN, Infinity, -1, 1.5, 2147483648]) {
      expect(() => manager.configure(value)).toThrow()
      expect(() => manager.open({ zIndex: value })).toThrow()
    }
    expect(state.entries).toEqual([])
    expect(manager.currentZIndex).toBe(2000)
    manager.configure(2147483647)
    expect(() => manager.open()).toThrow()
    expect(state.entries).toEqual([])
  })
})
