const first = {
  shipment: {
    tracking: 'SF102600118',
    service: '次日达',
    route: 'SHA-07',
  },
  recipient: {
    name: '张女士',
    phone: '13800000000',
    address: '上海市浦东新区世纪大道 100 号',
  },
  sender: {
    name: '华东发货仓',
    city: '苏州',
  },
  rows: [
    {
      parcel: '01/02',
      item: '热敏纸',
      weight: 1.2,
    },
    {
      parcel: '02/02',
      item: '标签耗材',
      weight: 0.6,
    },
  ],
}
const second = {
  ...first,
  shipment: { ...first.shipment, tracking: 'SF102600119', route: 'HGH-02' },
  recipient: {
    name: '王先生',
    phone: '13900000000',
    address: '杭州市西湖区文一路 42 号',
  },
}
export const input = first
export const batch = [first, second].map((record) => ({
  input: record,
  name: `label-${record.shipment.tracking}.pdf`,
}))
