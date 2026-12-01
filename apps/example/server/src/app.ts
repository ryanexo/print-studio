import type { ErrorRequestHandler } from 'express'

import express from 'express'

import { createOrderController } from './orders/controller'
import { createOrders } from './orders/seed'
import { createOrderRepository, createOrderService } from './orders/service'
import { HttpError } from './shared/http'
import builtinTemplates from './templates/builtin.json'
import { createTemplateController } from './templates/controller'
import {
  createTemplateRepository,
  createTemplateService,
} from './templates/service'

/** Composition root: replace repositories here to connect a real persistence layer. */
export function createApp() {
  const app = express()
  const orderService = createOrderService(createOrderRepository(createOrders()))
  const templateService = createTemplateService(
    createTemplateRepository(builtinTemplates),
  )

  app.use(express.json({ limit: '5mb' }))
  app.use('/api', createOrderController(orderService))
  app.use('/api', createTemplateController(templateService))
  app.use('/api', (_req, _res, next) => next(new HttpError(404, '接口不存在')))
  const handleError: ErrorRequestHandler = (
    error: unknown,
    _req,
    res,
    _next,
  ) => {
    if (error instanceof HttpError) {
      res.status(error.status).json({ message: error.message })
      return
    }
    if (error instanceof SyntaxError && 'body' in error) {
      res.status(400).json({ message: '请求体不是有效的 JSON' })
      return
    }
    if (
      error instanceof Error &&
      'type' in error &&
      error.type === 'entity.too.large'
    ) {
      res.status(413).json({ message: '请求体超过大小限制' })
      return
    }
    console.error(error)
    res.status(500).json({ message: '服务器内部错误' })
  }
  app.use(handleError)
  return app
}
