export const input = {
  items: Array.from({ length: 16 }, (_, index) => ({
    name: index % 2 ? '办公显示器' : '办公笔记本',
    department: index < 8 ? '采购部' : '运营部',
    serial: `AS-${1200 + index}`,
    assetKey: `ASSET:${1200 + index}`,
  })),
}
