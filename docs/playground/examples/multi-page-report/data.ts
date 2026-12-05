const kinds = [
  '销售回款',
  '采购付款',
  '运费结算',
  '仓储服务费',
  '佣金结算',
  '售后退款',
  '暂扣押金',
] as const

const rows = Array.from({ length: 96 }, (_, index) => {
  const kind = kinds[index % kinds.length]
  const number = `TX-${4200 + index}`
  if (kind === '售后退款') {
    return {
      number,
      kind,
      amount: -Number((38.5 + (index % 5) * 6.2).toFixed(2)),
    }
  }
  if (kind === '暂扣押金') {
    return { number, kind, amount: 200 + (index % 3) * 50 }
  }
  const amount = Number(
    (120 + ((index * 37) % 560) + (index % 9) * 1.7).toFixed(2),
  )
  return { number, kind, amount }
})

export const input = {
  rows,
  statement: {
    period: '2026-11',
    partner: '区域经销商结算中心',
    total: rows.reduce((total, row) => total + row.amount, 0),
  },
}
