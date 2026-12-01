import type { OrderStatus, ProductionOrder } from './types'

const customers = [
  '华东精密制造',
  '远航装备',
  '星辰电子',
  '宏达工业',
  '中科智造',
  '启明科技',
]
const products = [
  ['P-1001', '精密连接器', 'M12 · 4 芯'],
  ['P-1002', '控制模块', '24V · 标准型'],
  ['P-1003', '传感器组件', 'PNP · 常开'],
  ['P-1004', '工业线束', '2m · 屏蔽'],
  ['P-1005', '安装支架', '不锈钢 · L 型'],
]
const statuses: OrderStatus[] = ['待排产', '生产中', '已完成', '已暂停']

function date(offset: number): string {
  const value = new Date(Date.UTC(2026, 0, 1 + offset))
  return value.toISOString().slice(0, 10)
}

/** Deterministic sample records keep the example usable without an external database. */
export function createOrders(): ProductionOrder[] {
  return Array.from({ length: 150 }, (_, index) => {
    const number = index + 1
    const status = statuses[index % statuses.length]
    const start = (index * 2) % 330
    const details = Array.from({ length: 2 + (index % 3) }, (_, line) => {
      const [sku, productName, specification] =
        products[(index + line) % products.length]
      const plannedQuantity = 100 + ((index * 37 + line * 83) % 900)
      const completedQuantity =
        status === '已完成'
          ? plannedQuantity
          : status === '生产中'
            ? Math.floor(plannedQuantity * 0.65)
            : 0
      return {
        barcode: `690${String(number).padStart(7, '0')}${String(line + 1).padStart(3, '0')}`,
        batchNo: `B${String(number).padStart(6, '0')}-${line + 1}`,
        completedQuantity,
        dueDate: date(start + 10 + line),
        id: `${number}-${line + 1}`,
        plannedQuantity,
        productionLine: `${((index + line) % 4) + 1} 号线`,
        productName,
        qualifiedQuantity: completedQuantity
          ? Math.max(0, completedQuantity - (index % 4))
          : 0,
        remark: line === 0 && index % 4 === 0 ? '出货前全检' : '',
        sku,
        specification,
        unit: '件',
        unitPrice: 28 + ((index + line) % 20) * 6,
      }
    })
    return {
      createdAt: date(Math.max(0, start - 5)),
      customer: customers[index % customers.length],
      details,
      id: String(number),
      orderNo: `MO2026${String(number).padStart(5, '0')}`,
      plannedEndDate: date(start + 12),
      plannedStartDate: date(start),
      priority: index % 7 === 0 ? '紧急' : '普通',
      status,
      workshop: `${(index % 3) + 1} 号车间`,
    }
  })
}
