// @vitest-environment jsdom
import { createDesigner } from '@printstack/print-studio'
import { createPage } from '@printstack/print-studio/core'
import { createPrinter } from '@printstack/print-studio/printer'
import { createLoopbackPair, ProtocolServer } from '@printstack/protocol'
import { expect, expectTypeOf, it, vi } from 'vitest'

import type { PrintJob } from '../src/contracts.js'

import { createPrintClient, registerPrintClient } from '../src/index.js'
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
    'client.cancel': submit,
    'client.get': submit,
    'client.list': () => [],
    'client.pair': () => ({ token: 'test' }),
    'client.printers': () => [],
    'client.submit': submit,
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
    const desktopJob = printer.print(
      document,
      { value: 2 },
      { copies: 2, target: 'desktop' },
    )
    expectTypeOf(desktopJob).toEqualTypeOf<Promise<PrintJob>>()
    await expect(desktopJob).resolves.toMatchObject({ id: 'desktop-job' })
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
