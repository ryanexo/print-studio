import { describe, expect, it } from 'vitest'

import {
  createLoopbackPair,
  createWebSocketOpen,
  printSubmitContract,
  ProtocolClient,
  ProtocolServer,
} from '../src/index.ts'
import { createConnectionServer } from '../src/node.ts'

describe('public entries', () => {
  it('exposes the protocol and browser APIs at the root and the Node adapter separately', () => {
    expect(createLoopbackPair).toBeTypeOf('function')
    expect(createWebSocketOpen).toBeTypeOf('function')
    expect(printSubmitContract.id).toBe('print')
    expect(ProtocolClient).toBeTypeOf('function')
    expect(ProtocolServer).toBeTypeOf('function')
    expect(createConnectionServer).toBeTypeOf('function')
  })
})
