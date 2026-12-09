// @vitest-environment jsdom
import { createDesigner, createPrinter } from '@printstack/print-studio'
import { createLoopbackPair, Server } from '@printstack/protocol'
import { expect, expectTypeOf, it, vi } from 'vitest'

import type { PrintJob } from '../src/contracts'

import { createPrintClient, registerPrintClient } from '../src/index'
import { createPrintPlugin, createPrintTarget } from '../src/studio'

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
  const server = new Server({
    async authenticate() {
      return { id: 'principal' }
    },
  })
  registerPrintClient(server, {
    'pairing.pair': () => ({ token: 'test' }),
    'print.jobs.cancel': submit,
    'print.jobs.get': submit,
    'print.jobs.list': () => [],
    'print.jobs.submit': submit,
    'print.printers.list': () => [],
  })
  const pair = createLoopbackPair()
  const client = createPrintClient({
    async open() {
      server.acceptConnection(pair.server)
      return pair.client
    },
    storage: null,
  })
  const fixtureStudio = createDesigner({ storage: false })
  const document = fixtureStudio.document.data
  fixtureStudio.dispose()
  const studio = createDesigner({ initialDocument: document })
  const printer = createPrinter({
    printTargets: [createPrintTarget({ client })],
  })
  try {
    await client.pair()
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
      studio.print({}, { signal: AbortSignal.abort() }),
    ).rejects.toThrow()
    expect(submit).toHaveBeenCalledOnce()
    const desktopJob = printer.print(
      document,
      { value: 2 },
      { copies: 2, target: 'desktop' },
    )
    expectTypeOf(desktopJob).toEqualTypeOf<Promise<PrintJob>>()
    await expect(desktopJob).resolves.toMatchObject({ id: 'desktop-job' })
    const target = createPrintTarget({ client })
    await expect(
      target.print({
        document,
        input: {},
        options: { render: 'browser', target: 'desktop' },
      }),
    ).rejects.toMatchObject({
      code: 'INVALID_PARAMS',
      name: 'PrintClientError',
    })
    expect(submit).toHaveBeenCalledTimes(2)
    await studio.plugins.uninstall('print-client')
    await studio.plugins.use(createPrintPlugin({ client }))
    const browser = studio.print({}, { signal: AbortSignal.abort() })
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
