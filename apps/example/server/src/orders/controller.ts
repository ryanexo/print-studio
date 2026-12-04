import { Router } from 'express'

import type { createOrderService } from './service'
import type { OrderQuery } from './types'

import { HttpError, parsePage, stringQuery } from '../shared/http'
import { orderStatuses } from './types'

function queryFrom(input: Record<string, unknown>): OrderQuery {
  const status = stringQuery(input.status)
  const validatedStatus = orderStatuses.find(
    (candidate) => candidate === status,
  )
  if (status !== undefined && validatedStatus === undefined) {
    throw new HttpError(400, '订单状态无效')
  }
  const query = {
    ...parsePage(input),
    customer: stringQuery(input.customer),
    endDate: stringQuery(input.endDate),
    keyword: stringQuery(input.keyword),
    startDate: stringQuery(input.startDate),
    status: validatedStatus,
  }
  for (const date of [query.startDate, query.endDate]) {
    if (
      date &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        Number.isNaN(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date)
    ) {
      throw new HttpError(400, '日期格式应为 YYYY-MM-DD')
    }
  }
  if (query.startDate && query.endDate && query.startDate > query.endDate)
    throw new HttpError(400, '开始日期不能晚于结束日期')
  return query
}

export function createOrderController(
  service: ReturnType<typeof createOrderService>,
) {
  const router = Router()
  router.get('/orders', (req, res) =>
    res.json(service.list(queryFrom(req.query))),
  )
  router.get('/orders/:id', (req, res) => {
    const order = service.find(req.params.id)
    if (!order) throw new HttpError(404, '生产订单不存在')
    res.json(order)
  })
  router.get('/reports/orders', (req, res) =>
    res.json(service.report(queryFrom(req.query))),
  )
  return router
}
