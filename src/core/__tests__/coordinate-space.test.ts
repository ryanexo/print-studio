import { describe, expect, it } from 'vitest'

import {
  clientToGlobal,
  clientToLocal,
  globalToLocal,
  localToClient,
  localToGlobal,
} from '../coordinate-space'

describe('coordinate space', () => {
  const origin = { x: 510, y: 1020 }

  it('converts between global and page-local coordinates', () => {
    expect(globalToLocal(origin, { x: 515, y: 1030 })).toEqual({ x: 5, y: 10 })
    expect(localToGlobal(origin, { x: 5, y: 10 })).toEqual({ x: 515, y: 1030 })
  })

  it('round-trips client and local coordinates', () => {
    const rect = { left: 40, top: 60 }
    const local = clientToLocal(rect, origin, { x: 140, y: 260 }, 2)
    expect(clientToGlobal(rect, { x: 140, y: 260 }, 2)).toEqual({
      x: 50,
      y: 100,
    })
    expect(localToClient(rect, origin, local, 2)).toEqual({ x: 140, y: 260 })
  })
})
