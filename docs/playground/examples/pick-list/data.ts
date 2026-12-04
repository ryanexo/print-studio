const tasks = [
  { bin: 'A-03', sku: 'S203', name: '标签盒', qty: 4, tote: 'T02' },
  { bin: 'A-01', sku: 'S005', name: '封箱胶带', qty: 8, tote: 'T01' },
  { bin: 'A-01', sku: 'S073', name: '塑封袋', qty: 12, tote: 'T01' },
]
export const input = {
  wave: { id: 'W-042', zone: 'A 区', picker: '周工' },
  rows: tasks.sort((left, right) => left.bin.localeCompare(right.bin)),
}
