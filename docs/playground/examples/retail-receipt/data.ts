const rows = [
  { name: '燕麦奶咖', qty: 2, amount: 46 },
  { name: '全麦三明治', qty: 1, amount: 22 },
]
const subtotal = rows.reduce((total, row) => total + row.amount, 0)
const discount = 8
export const input = {
  rows,
  sale: {
    shop: '街角咖啡',
    number: 'R-2041',
    cashier: '07',
    time: '14:31',
    subtotal,
    discount,
    paid: subtotal - discount,
    lookup: 'RECEIPT:R-2041',
  },
}
