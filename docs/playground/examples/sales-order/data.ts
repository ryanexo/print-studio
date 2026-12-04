export const input = {
  order: {
    no: 'SO-0261',
    date: '2026-11-25',
    customer: '华东设备服务中心',
    delivery: '仓库自提',
  },
  rows: Array.from({ length: 29 }, (_, index) => ({
    name: `工业耗材 ${index + 1}`,
    qty: (index % 5) + 1,
    amount: ((index % 5) + 1) * 12.5,
  })),
}
