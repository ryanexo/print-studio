import { Router } from 'express'

import type { createTemplateService } from './service'

import { parseJsonBody } from '../shared/http'

export function createTemplateController(
  service: ReturnType<typeof createTemplateService>,
) {
  const router = Router()
  router.get('/templates', (_req, res) => res.json(service.list()))
  router.get('/templates/:id', (req, res) =>
    res.json(service.find(req.params.id)),
  )
  router.post('/templates', (req, res) =>
    res.status(201).json(service.create(parseJsonBody(req.body))),
  )
  router.put('/templates/:id', (req, res) =>
    res.json(service.update(req.params.id, parseJsonBody(req.body))),
  )
  router.delete('/templates/:id', (req, res) => {
    service.delete(req.params.id)
    res.status(204).end()
  })
  return router
}
