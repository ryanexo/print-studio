const rows = Array.from({ length: 47 }, (_, index) => ({
  number: `TX-${4200 + index}`,
  kind: index % 7 ? '销售' : '退款',
  amount: index % 7 ? 125 + index * 3.5 : -29.5,
}))
export const input = {
  rows,
  statement: {
    period: '2026-11',
    partner: '区域经销商',
    total: rows.reduce((total, row) => total + row.amount, 0),
  },
}
