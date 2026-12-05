const products: [
  name: string,
  spec: string,
  price: number,
  memberPrice: number,
][] = [
  ['精品咖啡豆·耶加雪菲', '浅烘 250g', 68, 62],
  ['精品咖啡豆·曼特宁', '深烘 250g', 58, 52],
  ['挂耳咖啡 10 包装', '中度烘培', 42, 38],
  ['冷萃咖啡液 5 袋装', '冷萃原液', 49, 45],
  ['精品咖啡豆·瑰夏', '水洗 100g', 128, 118],
  ['桂花风味咖啡豆', '特调 250g', 55, 49],
]

export const input = {
  items: Array.from({ length: 48 }, (_, index) => {
    const [name, spec, price, memberPrice] = products[index % products.length]
    return {
      name,
      spec,
      price,
      memberPrice,
      sku: `69${String(482100000 + index * 13).padStart(10, '0')}`,
    }
  }),
}
