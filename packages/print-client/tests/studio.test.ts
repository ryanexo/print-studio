// @vitest-environment jsdom
import { createDesigner } from '@printstack/print-studio'
import { createPage } from '@printstack/print-studio/core'
import { createPrinter } from '@printstack/print-studio/printer'
import { createLoopbackPair } from '@printstack/protocol'
import { ProtocolServer } from '@printstack/protocol/server'
import { expect, it, vi } from 'vitest'

import { createPrintClient } from '../src/index.js'
import { registerPrintClient } from '../src/server.js'
import { createPrintPlugin, createPrintTarget } from '../src/studio.js'

it('routes the Studio command and headless printer without rendering a desktop template in the browser', async () => {
  const submitted = {
    createdAt: 1,
    id: 'desktop-job',
    printerName: 'printer',
    sequence: 1,
    source: 'web',
    status: 'queued',
    updatedAt: 1,
    warnings: [],
  } as const
  const submit = vi.fn(() => ({ ...submitted, warnings: [] }))
  const server = new ProtocolServer({
    async authenticate() {
      return { id: 'principal' }
    },
  })
  registerPrintClient(server, {
    'print-client.cancel': submit,
    'print-client.get': submit,
    'print-client.list': () => [],
    'print-client.pair': () => ({ token: 'test' }),
    'print-client.printers': () => [],
    'print-client.submit': submit,
  })
  const pair = createLoopbackPair()
  const client = createPrintClient({
    async open() {
      server.handleConnection(pair.server)
      return pair.client
    },
    storage: null,
  })
  const document = { name: 'Template', pages: [createPage()], version: '1.0' }
  const studio = createDesigner({ initialDocument: document })
  const printer = createPrinter({
    printTargets: [createPrintTarget({ client })],
  })
  try {
    await expect(studio.print({}, { target: 'desktop' })).rejects.toThrow(
      'not registered',
    )
    await studio.plugins.use(
      createPrintPlugin({ client, defaultTarget: 'desktop' }),
    )
    await expect(studio.print({ value: 1 })).resolves.toMatchObject({
      id: 'desktop-job',
    })
    await expect(
      printer.print(document, { value: 2 }, { copies: 2, target: 'desktop' }),
    ).resolves.toMatchObject({ id: 'desktop-job' })
    expect(submit).toHaveBeenCalledTimes(2)
    const browser = studio.print(
      {},
      { signal: AbortSignal.abort(), target: 'browser' },
    )
    await expect(browser).rejects.toThrow()
    expect(submit).toHaveBeenCalledTimes(2)
    client.dispose()
    await expect(studio.print({}, { target: 'desktop' })).rejects.toMatchObject(
      { code: 'CLOSED' },
    )
    await studio.plugins.uninstall('print-client')
    await expect(studio.print({}, { target: 'desktop' })).rejects.toThrow(
      'not registered',
    )
  } finally {
    printer.dispose()
    studio.dispose()
    client.dispose()
    server.close()
  }
})
