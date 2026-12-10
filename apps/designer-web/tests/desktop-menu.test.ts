// @vitest-environment jsdom
import type { PrintClient } from '@printstack/bridge'

import { PrintClientError } from '@printstack/bridge'
import { createPrintPlugin } from '@printstack/bridge/studio'
import { createDesigner } from '@printstack/print-studio'
import { expect, it, vi } from 'vitest'

import { createDesktopMenu } from '../src/desktop-menu'

async function commandClient(studio: ReturnType<typeof createDesigner>) {
  let commands:
    import('@printstack/print-studio').PluginContext['commands'] | undefined
  await studio.use({
    manifest: {
      apiVersion: '1.0',
      commands: [
        'designer-web.desktop.authorize',
        'designer-web.desktop.print',
      ],
      id: 'test:desktop-command-client',
      permissions: ['commands'],
      version: '1.0.0',
    },
    setup(ctx) {
      commands = ctx.commands
    },
  })
  if (!commands) {
    throw new Error('Missing test command client')
  }
  return commands
}

it('keeps printing and authorization separate and supports the code flow', async () => {
  const studio = createDesigner({ storage: false })
  const print = vi.fn<PrintClient['print']>().mockResolvedValue({
    createdAt: 1,
    id: 'job-1',
    printerName: 'printer',
    sequence: 1,
    source: 'web',
    status: 'queued',
    updatedAt: 1,
    warnings: [],
  })
  let authorized = false
  const pair = vi
    .fn()
    .mockRejectedValueOnce(
      new PrintClientError('PAIRING_CODE_REQUIRED', 'code required'),
    )
    .mockImplementation(async () => {
      authorized = true
    })
  const prompt = vi.spyOn(window, 'prompt').mockReturnValue('135790')
  try {
    await studio.use(createPrintPlugin({ client: { print } }))
    await studio.use(
      createDesktopMenu({
        capabilities: {
          print: true,
          updateCheck: false,
          updateUpload: false,
        },
        connect: async () => (authorized ? 'ready' : 'authorization-required'),
        pair,
      }),
    )
    const commands = await commandClient(studio)
    await commands.execute('designer-web.desktop.print')
    expect(pair).not.toHaveBeenCalled()
    expect(print).not.toHaveBeenCalled()
    await commands.execute('designer-web.desktop.authorize')
    expect(pair.mock.calls).toEqual([[], ['135790']])
    await commands.execute('designer-web.desktop.print')
    expect(print).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    const signal = print.mock.calls[0][0].signal
    expect(signal?.aborted).toBe(false)
    await studio.plugins.uninstall('designer-web:desktop')
    expect(signal?.aborted).toBe(true)
  } finally {
    prompt.mockRestore()
    studio.dispose()
  }
})

it('does not authorize or submit to an update-only host', async () => {
  const studio = createDesigner({ storage: false })
  const pair = vi.fn()
  const print = vi.fn()
  try {
    await studio.use(createPrintPlugin({ client: { print } }))
    await studio.use(
      createDesktopMenu({
        capabilities: { print: false, updateCheck: true, updateUpload: true },
        connect: async () => 'ready',
        pair,
      }),
    )
    const commands = await commandClient(studio)
    await commands.execute('designer-web.desktop.authorize')
    await commands.execute('designer-web.desktop.print')
    expect(pair).not.toHaveBeenCalled()
    expect(print).not.toHaveBeenCalled()
  } finally {
    studio.dispose()
  }
})
