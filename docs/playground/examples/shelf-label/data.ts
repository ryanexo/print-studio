export const input = {
  items: ['A-01-01', 'A-01-02', 'A-02-01', 'B-01-01'].map((location) => ({
    location,
    zone: location.startsWith('A') ? '常温区' : '重货区',
    handling: location.startsWith('A') ? '先进先出' : '底层存放',
    inventory: `BIN:${location}`,
  })),
}
