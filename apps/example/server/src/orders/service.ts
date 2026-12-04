import type { OrderQuery, OrderSummary, ProductionOrder } from './types'

import { paginate } from '../shared/http'

export interface OrderRepository {
  find(id: string): ProductionOrder | undefined
  list(): ProductionOrder[]
}

export function createOrderRepository(
  initial: ProductionOrder[],
): OrderRepository {
  const orders = structuredClone(initial)
  return {
    find: (id) => {
      const order = orders.find((item) => item.id === id)
      return order && structuredClone(order)
    },
    list: () => structuredClone(orders),
  }
}

function summarize(order: ProductionOrder): OrderSummary {
  const { details, ...header } = order
  return {
    ...header,
    completedQuantity: details.reduce(
      (sum, item) => sum + item.completedQuantity,
      0,
    ),
    itemCount: details.length,
    plannedQuantity: details.reduce(
      (sum, item) => sum + item.plannedQuantity,
      0,
    ),
    qualifiedQuantity: details.reduce(
      (sum, item) => sum + item.qualifiedQuantity,
      0,
    ),
  }
}

export function createOrderService(repository: OrderRepository) {
  function search(query: OrderQuery): ProductionOrder[] {
    const keyword = query.keyword?.toLowerCase()
    return repository.list().filter((order) => {
      const text = [
        order.orderNo,
        order.customer,
        ...order.details.flatMap((item) => [
          item.sku,
          item.productName,
          item.barcode,
        ]),
      ]
        .join(' ')
        .toLowerCase()
      return (
        (!keyword || text.includes(keyword)) &&
        (!query.status || order.status === query.status) &&
        (!query.customer || order.customer.includes(query.customer)) &&
        (!query.startDate || order.plannedStartDate >= query.startDate) &&
        (!query.endDate || order.plannedStartDate <= query.endDate)
      )
    })
  }

  function summarizeAll(query: OrderQuery): OrderSummary[] {
    return search(query).map(summarize)
  }

  return {
    find: (id: string) => repository.find(id),
    list(query: OrderQuery) {
      return paginate(summarizeAll(query), query)
    },
    report(query: OrderQuery) {
      const rows = summarizeAll(query)
      return {
        ...paginate(rows, query),
        totals: {
          completedQuantity: rows.reduce(
            (sum, row) => sum + row.completedQuantity,
            0,
          ),
          orders: rows.length,
          plannedQuantity: rows.reduce(
            (sum, row) => sum + row.plannedQuantity,
            0,
          ),
          qualifiedQuantity: rows.reduce(
            (sum, row) => sum + row.qualifiedQuantity,
            0,
          ),
        },
      }
    },
  }
}
