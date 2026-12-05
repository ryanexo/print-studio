export const input = {
  items: [
    'A-01-01',
    'A-01-02',
    'A-01-03',
    'A-01-04',
    'A-02-01',
    'A-02-02',
    'A-02-03',
    'A-02-04',
    'B-01-01',
    'B-01-02',
    'B-01-03',
    'B-01-04',
  ].map((location) => ({
    location,
    zone: location.startsWith('A') ? '常温区' : '重货区',
    handling: location.startsWith('A') ? '先进先出' : '底层存放',
    inventory: `BIN:${location}:C2026-11`,
  })),
}
