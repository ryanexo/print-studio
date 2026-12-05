const tasks = [
  { bin: 'A-03', sku: 'S203', name: '标签盒', qty: 4, tote: 'T02' },
  { bin: 'A-01', sku: 'S005', name: '封箱胶带', qty: 8, tote: 'T01' },
  { bin: 'A-01', sku: 'S073', name: '塑封袋', qty: 12, tote: 'T01' },
  { bin: 'A-02', sku: 'S114', name: '气泡膜 50m', qty: 6, tote: 'T01' },
  { bin: 'A-03', sku: 'S256', name: '缠绕膜', qty: 9, tote: 'T02' },
  { bin: 'A-04', sku: 'S301', name: '托盘标签纸', qty: 15, tote: 'T03' },
  { bin: 'A-04', sku: 'S178', name: '警示胶带', qty: 7, tote: 'T03' },
  { bin: 'B-01', sku: 'B442', name: '钢制周转箱', qty: 3, tote: 'T04' },
  { bin: 'B-02', sku: 'B415', name: '树脂托盘', qty: 2, tote: 'T04' },
  { bin: 'B-03', sku: 'B508', name: '防静电周转筐', qty: 11, tote: 'T05' },
  { bin: 'B-04', sku: 'B233', name: '库房理货车', qty: 1, tote: 'T05' },
  { bin: 'C-01', sku: 'C062', name: '电动堆高车充电器', qty: 4, tote: 'T05' },
  { bin: 'C-02', sku: 'C118', name: '安全防护手套', qty: 24, tote: 'T05' },
  { bin: 'C-03', sku: 'C190', name: '库房巡检记录本', qty: 10, tote: 'T05' },
]

const totalQty = tasks.reduce((total, task) => total + task.qty, 0)
const routes = new Set(tasks.map((task) => task.bin.slice(0, 1))).size

export const input = {
  wave: {
    id: 'W-2026-042',
    zone: 'A/B/C 区',
    picker: '周工',
    routes,
    taskCount: tasks.length,
    totalQty,
  },
  rows: tasks.sort((left, right) => left.bin.localeCompare(right.bin)),
}
