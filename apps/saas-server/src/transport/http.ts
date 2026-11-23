import type { IncomingMessage, ServerResponse } from 'node:http'

import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'

import type {
  JobProcessor,
  Owner,
  SaasStore,
  ServerConfig,
} from '../domain/types.ts'

import { createExportsHandler } from './routes/exports.ts'
import { createPreferencesHandler } from './routes/preferences.ts'
import { createTemplatesHandler } from './routes/templates.ts'
import { createWorkspaceHandler } from './routes/workspace.ts'
import {
  cookieValue,
  ensureSameOrigin,
  HttpError,
  readJson,
  sendJson,
} from './shared.ts'

const MIME_TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

/** 处理已认证的 API 请求；返回 false 时继续匹配后续处理器。 */
export type ApiHandler = (
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  method: string,
  owner: Owner,
) => Promise<boolean>

export function createHttpServer({
  config,
  database,
  handlers = [],
  jobs,
  webRoot,
}: {
  config: ServerConfig
  database: SaasStore
  handlers?: ApiHandler[]
  jobs: JobProcessor
  webRoot: string
}) {
  const loginFailures = new Map<string, { count: number; until: number }>()
  const root = resolve(webRoot)
  const apiHandlers: ApiHandler[] = [
    ...handlers,
    createWorkspaceHandler({ config, database }),
    createPreferencesHandler({ config, database }),
    createTemplatesHandler({ config, database }),
    createExportsHandler({ config, database, jobs }),
  ]

  async function handleApi(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
  ) {
    const method = request.method ?? 'GET'
    const path = url.pathname
    if (method !== 'GET' && method !== 'HEAD') {
      ensureSameOrigin(request, config.origin)
    }
    if (path === '/api/config' && method === 'GET') {
      sendJson(response, 200, { features: config.features, mode: 'saas' })
      return
    }
    if (path === '/api/session' && method === 'POST') {
      const address = request.socket.remoteAddress ?? ''
      const failure = loginFailures.get(address)
      if (failure && failure.count >= 10 && failure.until > Date.now()) {
        throw new HttpError(429, 'Too many login attempts')
      }
      const body = await readJson(request)
      if (
        typeof body?.tenant !== 'string' ||
        typeof body?.login !== 'string' ||
        typeof body?.password !== 'string' ||
        body.password.length > 1024
      ) {
        throw new HttpError(400, 'Invalid credentials')
      }
      const token = database.authenticate(
        body.tenant.trim(),
        body.login.trim(),
        body.password,
      )
      if (!token) {
        const count =
          failure && failure.until > Date.now() ? failure.count + 1 : 1
        loginFailures.set(address, { count, until: Date.now() + 60000 })
        throw new HttpError(401, 'Invalid credentials')
      }
      loginFailures.delete(address)
      const secure = config.secureCookies ? '; Secure' : ''
      response.setHeader(
        'Set-Cookie',
        `printer_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800${secure}`,
      )
      sendJson(response, 200, { user: database.session(token) })
      return
    }
    const token = cookieValue(request, 'printer_session')
    const owner = database.session(token)
    if (!owner) {
      throw new HttpError(401, 'Authentication required')
    }
    if (path === '/api/session' && method === 'GET') {
      sendJson(response, 200, { user: owner })
      return
    }
    if (path === '/api/session' && method === 'DELETE') {
      database.logout(token)
      response.setHeader(
        'Set-Cookie',
        'printer_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0',
      )
      sendJson(response, 200, { ok: true })
      return
    }
    for (const handler of apiHandlers) {
      const handled = await handler(request, response, path, method, owner)
      if (handled) {
        return
      }
    }
    throw new HttpError(404, 'Not found')
  }

  async function handleStatic(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
  ) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      throw new HttpError(405, 'Method not allowed')
    }
    const pathname =
      url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)
    const path = resolve(root, `.${pathname}`)
    if (!path.startsWith(root + sep)) {
      throw new HttpError(404, 'Not found')
    }
    try {
      const content = await readFile(path)
      response.writeHead(200, {
        'Content-Type': MIME_TYPES[extname(path)] ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      })
      response.end(request.method === 'HEAD' ? undefined : content)
    } catch {
      throw new HttpError(404, 'Not found')
    }
  }

  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost')
      if (url.pathname.startsWith('/api/')) {
        await handleApi(request, response, url)
      } else {
        await handleStatic(request, response, url)
      }
    } catch (error) {
      if (!(error instanceof HttpError)) {
        console.error(error)
      }
      sendJson(response, error instanceof HttpError ? error.status : 500, {
        error:
          error instanceof HttpError ? error.message : 'Internal server error',
      })
    }
  })
}
