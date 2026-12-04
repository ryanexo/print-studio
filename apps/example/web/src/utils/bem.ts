export interface ClassNs {
  b: (blockSuffix?: string) => string
  e: (element: string, blockSuffix?: string) => string
  m: (modifier: string, element?: string, blockSuffix?: string) => string
}

export function useClassNs(block: string): ClassNs {
  const b = (blockSuffix?: string) =>
    blockSuffix ? `${block}-${blockSuffix}` : block
  const e = (element: string, blockSuffix?: string) =>
    `${b(blockSuffix)}__${element}`
  const m = (modifier: string, element?: string, blockSuffix?: string) =>
    element
      ? `${e(element, blockSuffix)}--${modifier}`
      : `${b(blockSuffix)}--${modifier}`

  return { b, e, m }
}
