import type { OrderPriority, OrderStatus } from '@/api'

export const orderStatusOptions = [
  { label: '待排产', value: '待排产' },
  { label: '生产中', value: '生产中' },
  { label: '已完成', value: '已完成' },
  { label: '已暂停', value: '已暂停' },
] satisfies Array<{ label: string; value: OrderStatus }>

/** 订单状态对应的状态标签主题色 */
export function orderStatusTheme(
  status: OrderStatus,
): 'default' | 'primary' | 'success' | 'warning' {
  if (status === '已完成') {
    return 'success'
  }
  if (status === '生产中') {
    return 'primary'
  }
  if (status === '待排产') {
    return 'warning'
  }
  return 'default'
}

/** 优先级对应的状态标签主题色 */
export function orderPriorityTheme(
  priority: OrderPriority,
): 'danger' | 'default' {
  return priority === '紧急' ? 'danger' : 'default'
}

export function formatNumber(value: number): string {
  return value.toLocaleString('zh-CN')
}

export function formatPercent(part: number, total: number): number {
  if (!total) {
    return 0
  }
  return Math.round((part / total) * 100)
}
