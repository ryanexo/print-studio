import { describe, expect, it } from 'vitest'

import {
  Client,
  createLoopbackPair,
  createWebSocketOpener,
  printSubmitContract,
  Server,
} from '../src/index'
import { createWebSocketServer } from '../src/node'

describe('public entries', () => {
  it('exposes the protocol and browser APIs at the root and the Node adapter separately', () => {
    expect(createLoopbackPair).toBeTypeOf('function')
    expect(createWebSocketOpener).toBeTypeOf('function')
    expect(printSubmitContract.id).toBe('print')
    expect(Client).toBeTypeOf('function')
    expect(Server).toBeTypeOf('function')
    expect(createWebSocketServer).toBeTypeOf('function')
  })
})
