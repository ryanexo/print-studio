import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'

import { INITIAL_PARSER_VERSION } from './parser-versions.mjs'

const BODY_LIMIT = 10 * 1024 * 1024
const MIME_TYPES = {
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

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(JSON.stringify(value))
}

async function readJson(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > BODY_LIMIT) {
      throw new HttpError(413, 'Request is too large')
    }
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'Invalid JSON')
  }
}

function documentValue(value) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    typeof value.name !== 'string' ||
    !Array.isArray(value.pages) ||
    value.pages.length === 0
  ) {
    throw new HttpError(400, 'Invalid document')
  }
  const version = value.parserVersion ?? INITIAL_PARSER_VERSION
  if (version !== INITIAL_PARSER_VERSION) {
    throw new HttpError(400, `Unsupported parser version: ${version}`)
  }
  return { ...value, parserVersion: version }
}

function revisionValue(value, allowZero = false) {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) {
    throw new HttpError(400, 'A valid revision is required')
  }
  return value
}

function cookieValue(request, name) {
  const part = (request.headers.cookie ?? '')
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`))
  return part ? part.slice(name.length + 1) : ''
}

function ensureSameOrigin(request, allowedOrigin) {
  const origin = request.headers.origin
  if (request.headers['sec-fetch-site'] === 'cross-site') {
    throw new HttpError(403, 'Cross-site requests are not allowed')
  }
  if (origin) {
    const expected = allowedOrigin ?? `http://${request.headers.host}`
    if (origin !== expected) {
      throw new HttpError(403, 'Invalid request origin')
    }
  }
}

export function createHttpServer({ config, database, jobs, webRoot }) {
  const loginFailures = new Map()
  const root = resolve(webRoot)

  async function handleApi(request, response, url) {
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
    for (const handler of [
      handleWorkspace,
      handlePreferences,
      handleTemplates,
      handleExports,
    ]) {
      const handled = await handler(request, response, path, method, owner)
      if (handled) {
        return
      }
    }
    throw new HttpError(404, 'Not found')
  }

  async function handleWorkspace(request, response, path, method, owner) {
    if (path === '/api/workspace' && config.features.workspace) {
      if (method === 'GET') {
        sendJson(response, 200, { workspace: database.getWorkspace(owner) })
        return true
      }
      if (method === 'PUT') {
        const body = await readJson(request)
        const saved = database.saveWorkspace(
          owner,
          revisionValue(body?.revision, true),
          documentValue(body?.document),
        )
        if (!saved) {
          throw new HttpError(409, 'Workspace was changed by another session')
        }
        sendJson(response, 200, saved)
        return true
      }
    }
    return false
  }

  async function handlePreferences(request, response, path, method, owner) {
    if (
      path === '/api/preferences' &&
      method === 'GET' &&
      config.features.workspace
    ) {
      sendJson(response, 200, { preferences: database.getPreferences(owner) })
      return true
    }
    const preferenceMatch = /^\/api\/preferences\/([a-zA-Z0-9._:-]+)$/.exec(
      path,
    )
    if (preferenceMatch && method === 'PUT' && config.features.workspace) {
      const body = await readJson(request)
      if (typeof body?.value !== 'string' || body.value.length > 100000) {
        throw new HttpError(400, 'Invalid preference')
      }
      database.setPreference(owner, preferenceMatch[1], body.value)
      sendJson(response, 200, { ok: true })
      return true
    }
    return false
  }

  async function handleTemplates(request, response, path, method, owner) {
    if (path === '/api/templates' && config.features.templates) {
      if (method === 'GET') {
        sendJson(response, 200, { templates: database.listTemplates(owner) })
        return true
      }
      if (method === 'POST') {
        const body = await readJson(request)
        sendJson(response, 201, {
          template: database.createTemplate(
            owner,
            documentValue(body?.document ?? body),
          ),
        })
        return true
      }
    }
    const templateMatch = /^\/api\/templates\/([0-9a-f-]+)$/.exec(path)
    if (templateMatch && config.features.templates) {
      const id = templateMatch[1]
      const existing = database.getTemplate(owner, id)
      if (!existing) {
        throw new HttpError(404, 'Template not found')
      }
      if (method === 'GET') {
        sendJson(response, 200, { template: existing })
        return true
      }
      if (method === 'PUT' || method === 'DELETE') {
        const body = await readJson(request)
        const revision = revisionValue(body?.revision)
        const updated =
          method === 'PUT'
            ? database.updateTemplate(
                owner,
                id,
                revision,
                documentValue(body?.document),
              )
            : database.deleteTemplate(owner, id, revision)
        if (!updated) {
          throw new HttpError(409, 'Template was changed by another session')
        }
        sendJson(response, 200, { template: updated })
        return true
      }
    }
    return false
  }

  async function handleExports(request, response, path, method, owner) {
    if (
      path === '/api/exports' &&
      method === 'POST' &&
      config.features.exports
    ) {
      const body = await readJson(request)
      if (body?.format !== 'html' && body?.format !== 'pdf') {
        throw new HttpError(400, 'Unsupported export format')
      }
      if (
        body.input !== undefined &&
        (!body.input ||
          typeof body.input !== 'object' ||
          Array.isArray(body.input))
      ) {
        throw new HttpError(400, 'Invalid print input')
      }
      const job = database.createJob(
        owner,
        body.format,
        { document: documentValue(body.document), input: body.input },
        config.jobLifetimeMs,
      )
      void jobs.wake()
      sendJson(response, 202, { job })
      return true
    }
    const jobMatch = /^\/api\/exports\/([0-9a-f-]+)(\/file)?$/.exec(path)
    if (jobMatch && config.features.exports) {
      const id = jobMatch[1]
      const job = database.getJob(owner, id)
      if (!job) {
        throw new HttpError(404, 'Export not found')
      }
      if (method === 'GET' && jobMatch[2]) {
        const result = database.getJobResult(owner, id)
        if (!result) {
          throw new HttpError(409, 'Export is not ready')
        }
        response.writeHead(200, {
          'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; filename="export.${result.format}"`,
          'Content-Type':
            result.format === 'pdf'
              ? 'application/pdf'
              : 'text/html; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
        })
        response.end(Buffer.from(result.result))
        return true
      }
      if (method === 'GET') {
        sendJson(response, 200, { job })
        return true
      }
      if (method === 'DELETE' && !jobMatch[2]) {
        jobs.cancel(owner, id)
        sendJson(response, 200, { job: database.getJob(owner, id) })
        return true
      }
    }
    return false
  }

  async function handleStatic(request, response, url) {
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
      let content = await readFile(path)
      if (pathname === '/index.html') {
        const settings = JSON.stringify({
          enabled: true,
          plugin: config.features,
        }).replaceAll('<', '\\u003c')
        const html = content.toString('utf8')
        content = Buffer.from(
          html.replace(
            '</head>',
            `<script>window.__PRINT_STUDIO_SAAS__=${settings}</script></head>`,
          ),
        )
      }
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
      const url = new URL(request.url, 'http://localhost')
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
