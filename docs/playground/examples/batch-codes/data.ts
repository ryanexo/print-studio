const departments = ['采购部', '运营部', '财务部', '研发中心'] as const

const devices = [
  '办公笔记本',
  '办公显示器',
  '会议平板',
  '网络机柜',
  '激光打印机',
  '门禁一体机',
] as const

export const input = {
  items: Array.from({ length: 36 }, (_, index) => ({
    name: devices[index % devices.length],
    department: departments[index % departments.length],
    serial: `AS-${1180 + index}`,
    assetKey: `ASSET:${1180 + index}`,
  })),
}
