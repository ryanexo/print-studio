const first = {
  shipment: {
    tracking: 'SF102600118',
    service: '次晨达 · 保价 ¥2,000',
    route: 'GBA-SZ → CTU-WL07 → CD-GX3B',
    orderNo: 'SO-81207645',
    parcelCount: 6,
  },
  recipient: {
    name: '林晚晴',
    phone: '138 0214 6690',
    address: '四川省成都市武侯区天府三街 199 号 A 座 12 层 1206 室',
  },
  sender: {
    name: '风行速运华南仓',
    city: '深圳',
  },
  rows: [
    { parcel: '01/06', item: '无线降噪耳机（星空白）', weight: 0.86 },
    { parcel: '02/06', item: '全棉四件套（莫兰迪灰）', weight: 1.94 },
    { parcel: '03/06', item: '机械键盘 87 键', weight: 0.72 },
    { parcel: '04/06', item: '保温杯 500ml', weight: 0.38 },
    { parcel: '05/06', item: '儿童绘本套装（全 8 册）', weight: 1.05 },
    { parcel: '06/06', item: '羽绒服（男款 L）', weight: 0.68 },
  ],
}

const second = {
  ...first,
  shipment: {
    ...first.shipment,
    tracking: 'SF102600119',
    route: 'GBA-SZ → HGH-02 → 西溪园区站',
    orderNo: 'SO-81207651',
    parcelCount: 4,
  },
  recipient: {
    name: '王砚舟',
    phone: '139 6802 4417',
    address: '浙江省杭州市西湖区文一西路 42 号 紫金广场 B 座 8 层',
  },
  rows: [
    { parcel: '01/04', item: '珐琅锅 24cm', weight: 2.35 },
    { parcel: '02/04', item: '咖啡豆 1kg（深烘）', weight: 1.02 },
    { parcel: '03/04', item: '桌面升降支架', weight: 1.48 },
    { parcel: '04/04', item: '羊毛围巾（藏青）', weight: 0.31 },
  ],
}

export const input = first
export const batch = [first, second].map((record) => ({
  input: record,
  name: `label-${record.shipment.tracking}.pdf`,
}))
