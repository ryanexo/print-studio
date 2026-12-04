export const input = {
  items: Array.from({ length: 19 }, (_, index) => ({
    name: `精品咖啡 ${index + 1}`,
    spec: index % 2 ? '250 g' : '500 g',
    price: 32.5 + index,
    sku: `SKU-${1000 + index}`,
  })),
}
