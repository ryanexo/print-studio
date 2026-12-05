const rows = [
  { name: '燕麦奶咖（大杯）', qty: 2, amount: 46 },
  { name: '全麦三明治', qty: 1, amount: 22 },
  { name: '桂花拿铁', qty: 1, amount: 32 },
  { name: '黄油可颂', qty: 1, amount: 15 },
  { name: '提拉米苏切块', qty: 1, amount: 28 },
  { name: '冷萃瓶装 450ml', qty: 1, amount: 26 },
  { name: '手冲耶加雪菲', qty: 1, amount: 38 },
  { name: '伴手礼曲奇盒', qty: 1, amount: 42 },
]

const subtotal = rows.reduce((total, row) => total + row.amount, 0)
const discount = 25
const paid = subtotal - discount

export const input = {
  rows,
  sale: {
    shop: 'OLLY 烘焙 · 静安嘉里店',
    number: 'R-2026-041',
    cashier: '07',
    time: '14:31',
    member: '黄金会员 G-10824',
    subtotal,
    discount,
    paid,
    points: paid,
    lookup: 'RECEIPT:R-2026-041',
  },
}
