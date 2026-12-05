export const input = {
  movement: {
    no: 'WH-2026-0328',
    type: '采购入库',
    date: '2026-11-26',
    site: '东区一号仓 · 收货月台 3',
    operator: '李工',
    supplier: {
      name: '苏州启程工业材料有限公司',
      contact: '徐海峰',
      phone: '0512 6652 3380',
      address: '苏州市相城区黄埭镇潘阳工业园兴业路 22 号',
    },
    buyer: {
      name: '磐石供应链东区一号仓',
      contact: '李工',
      phone: '0512 8866 7021',
      address: '苏州市吴中区东创路 88 号 3 号月台',
    },
  },
  rows: [
    { sku: 'M-104', name: '纸箱 40×30×25', qty: 80, status: '合格' },
    { sku: 'M-109', name: '封箱胶带', qty: 12, status: '复检' },
    { sku: 'M-112', name: '缓冲气泡膜 50m', qty: 60, status: '合格' },
    { sku: 'M-118', name: '缠绕膜 50cm', qty: 45, status: '合格' },
    { sku: 'M-121', name: '托盘标签纸 100×150', qty: 200, status: '合格' },
    { sku: 'M-126', name: '钢制周转箱 600×400', qty: 18, status: '待检' },
    { sku: 'M-133', name: '树脂托盘 1200×1000', qty: 30, status: '合格' },
    { sku: 'M-140', name: '防静电周转筐', qty: 56, status: '合格' },
    { sku: 'M-147', name: '库房警示胶带', qty: 90, status: '合格' },
  ],
}
