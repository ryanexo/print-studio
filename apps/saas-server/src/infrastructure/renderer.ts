import type { PrintDocument } from '@printstack/print-studio/printer'
import type { Browser } from 'playwright'

import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { chromium } from 'playwright'

import type {
  ExportFormat,
  ExportPayload,
  ExportRenderer,
} from '../domain/types.ts'

const MIME_TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

export async function createRenderer(
  root: string,
  options: {
    allowedOrigins?: string[]
    executablePath?: string
    timeoutMs?: number
  } = {},
): Promise<ExportRenderer> {
  const directory = resolve(root)
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(
        new URL(request.url ?? '/', 'http://localhost').pathname,
      )
      const path = resolve(directory, `.${pathname}`)
      if (!path.startsWith(directory + sep)) {
        response.writeHead(404).end()
        return
      }
      const content = await readFile(path)
      response.writeHead(200, {
        'Content-Type': MIME_TYPES[extname(path)] ?? 'application/octet-stream',
      })
      response.end(content)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise<void>((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Renderer server did not bind to a TCP port')
  }
  const origin = `http://127.0.0.1:${address.port}`
  const allowedOrigins = new Set(options.allowedOrigins ?? [])
  let browser: Browser | undefined

  async function render(
    format: ExportFormat,
    payload: ExportPayload,
    signal?: AbortSignal,
  ) {
    signal?.throwIfAborted()
    browser ??= await chromium.launch({
      executablePath: options.executablePath,
    })
    const context = await browser.newContext({ serviceWorkers: 'block' })
    const timeout = setTimeout(
      () => void context.close(),
      options.timeoutMs ?? 120000,
    )
    const abort = () => void context.close()
    signal?.addEventListener('abort', abort, { once: true })
    try {
      signal?.throwIfAborted()
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url())
        if (
          url.origin === origin ||
          allowedOrigins.has(url.origin) ||
          url.protocol === 'data:' ||
          url.protocol === 'blob:'
        ) {
          await route.continue()
        } else {
          await route.abort('blockedbyclient')
        }
      })
      const page = await context.newPage()
      page.setDefaultTimeout(options.timeoutMs ?? 120000)
      await page.goto(`${origin}/render.html`, { waitUntil: 'load' })
      await page.waitForFunction(
        () => typeof window.renderServerDocument === 'function',
      )
      const result = await page.evaluate(
        ({ document, format: outputFormat, input }) =>
          window.renderServerDocument(outputFormat, document, input),
        {
          document: payload.document as unknown as PrintDocument,
          format,
          input: payload.input,
        },
      )
      return {
        bytes: Buffer.from(
          result.content,
          format === 'pdf' ? 'base64' : 'utf8',
        ),
        warnings: result.warnings,
      }
    } finally {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
      await context.close()
    }
  }

  async function close() {
    await browser?.close()
    await new Promise<void>((resolveClose, reject) => {
      server.close((error) => {
        if (error) {
          reject(error)
        } else {
          resolveClose()
        }
      })
    })
  }

  return { close, render }
}
