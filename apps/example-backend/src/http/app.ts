import type { ErrorRequestHandler } from 'express'

import express from 'express'

import type { Application } from '../application/services'

import { ApplicationError } from '../application/services'

export function createHttpApp(
  application: Application,
  staticDirectory: string,
) {
  const app = express()
  app.disable('x-powered-by')
  app.use('/api', express.json({ limit: '3mb' }))
  app.get('/api/health', (_request, response) => {
    response.json({ ok: true, service: 'ryan-printer-example-api' })
  })
  app.get('/api/orders', (request, response) => {
    const items = application.listOrders(
      String(request.query.keyword ?? ''),
      String(request.query.status ?? ''),
    )
    response.json({ items, total: items.length })
  })
  app.get('/api/template-components', (_request, response) => {
    response.json({ items: application.listComponents() })
  })
  app.get('/api/designer-config', (_request, response) => {
    response.json({
      settings: { previewWithData: true },
      templateManifestUrl: '/api/templates/manifest',
    })
  })
  app.get('/api/template-default', (_request, response) => {
    response.json(application.defaultTemplate())
  })
  app.get('/api/templates/manifest', (_request, response) => {
    const templates = application.listTemplates().map((template) => {
      return {
        category: '生产报工',
        description: template.description,
        id: template.id,
        name: template.name,
        url: `/api/templates/${encodeURIComponent(template.id)}/document`,
      }
    })
    response.json({ templates })
  })
  app.get('/api/templates', (_request, response) => {
    response.json({
      items: application
        .listTemplates()
        .map(({ document: _document, ...summary }) => summary),
    })
  })
  app.get('/api/templates/:id/document', (request, response) => {
    response.json(application.getTemplate(request.params.id).document)
  })
  app.get('/api/templates/:id', (request, response) => {
    response.json(application.getTemplate(request.params.id))
  })
  app.post('/api/templates', (request, response) => {
    response.status(201).json(application.createTemplate(request.body))
  })
  app.put('/api/templates/:id', (request, response) => {
    response.json(application.updateTemplate(request.params.id, request.body))
  })
  app.delete('/api/templates/:id', (request, response) => {
    application.deleteTemplate(request.params.id)
    response.status(204).end()
  })
  app.use('/api', (_request, response) => {
    response.status(404).json({ message: 'API 不存在' })
  })
  app.use('/example', express.static(staticDirectory))
  const handleError: ErrorRequestHandler = (
    error: unknown,
    _request,
    response,
    _next,
  ) => {
    if (error instanceof ApplicationError) {
      response.status(error.status).json({ message: error.message })
      return
    }
    if (
      error instanceof SyntaxError &&
      'status' in error &&
      error.status === 400
    ) {
      response.status(400).json({ message: '请求 JSON 无效' })
      return
    }
    if (error instanceof Error && 'status' in error && error.status === 413) {
      response.status(413).json({ message: '请求内容超过大小限制' })
      return
    }

    console.error(error)
    response.status(500).json({ message: '服务内部错误' })
  }
  app.use(handleError)
  return app
}
