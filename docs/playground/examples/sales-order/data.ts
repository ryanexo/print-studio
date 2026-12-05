const catalog: [name: string, unit: number][] = [
  ['重型纸箱 40×30×25', 3.8],
  ['缓冲气柱卷 50m', 12.5],
  ['封箱胶带 48mm×150m', 4.2],
  ['缠绕膜 50cm 500g', 6.8],
  ['托盘标签纸 100×150', 9.6],
  ['钢制周转箱 600×400×280', 145.0],
  ['防静电周转筐 400×300', 22.4],
  ['电动堆高车充电器', 386.0],
  ['树脂托盘 1200×1000', 96.5],
  ['库房安全警示带 200m', 15.2],
]

const RMB_DIGITS = '零壹贰叁肆伍陆柒捌玖'

function upperFour(section: string): string {
  const units = ['', '拾', '佰', '仟']
  let text = ''
  let pendingZero = false
  for (let i = 0; i < section.length; i += 1) {
    const digit = Number(section[i])
    if (digit === 0) {
      pendingZero = text.length > 0
    } else {
      if (pendingZero) text += '零'
      text += RMB_DIGITS[digit] + units[section.length - 1 - i]
      pendingZero = false
    }
  }
  return text
}

function toRMBUpper(amount: number): string {
  const bigUnits = ['', '万', '亿']
  const [yuan, fen = '00'] = amount.toFixed(2).split('.')
  const groups: string[] = []
  for (let end = yuan.length; end > 0; end -= 4) {
    groups.unshift(yuan.slice(Math.max(0, end - 4), end))
  }
  let intText = ''
  groups.forEach((group, index) => {
    const text = upperFour(group)
    if (!text) return
    if (intText && group[0] === '0') intText += '零'
    intText += text + bigUnits[groups.length - 1 - index]
  })
  let decText = ''
  const jiao = Number(fen[0])
  const cent = Number(fen[1])
  if (jiao > 0) decText += RMB_DIGITS[jiao] + '角'
  else if (cent > 0) decText += '零'
  if (cent > 0) decText += RMB_DIGITS[cent] + '分'
  return (intText || '零') + '元' + (decText || '整')
}

const rows = Array.from({ length: 60 }, (_, index) => {
  const [name, unit] = catalog[index % catalog.length]
  const qty = (index % 4) + 2
  return {
    name,
    qty,
    amount: Number((qty * unit).toFixed(2)),
  }
})

const total = Number(rows.reduce((sum, row) => sum + row.amount, 0).toFixed(2))

export const input = {
  order: {
    no: 'SO-2026-0261',
    date: '2026-11-25',
    customer: '华东设备服务中心',
    delivery: '仓库自提 · 苏南干线',
    contact: '赵砚青 137 5566 8890',
    total,
    totalUpper: toRMBUpper(total),
    supplier: {
      name: '磐石供应链有限公司',
      contact: '赵砚青',
      phone: '137 5566 8890',
      address: '苏州市工业园区磐石智造园 8 号栋',
    },
    buyer: {
      name: '华东设备服务中心',
      contact: '钱书瑶',
      phone: '139 0155 2276',
      address: '南京市建邺区江东中路 108 号 16 层',
    },
  },
  rows,
}
