export const DEFAULT_INITIAL_Z_INDEX = 2000

export interface ZIndexEntry {
  id: number
  interactive: boolean
  zIndex: number
}

export interface ZIndexOptions {
  interactive?: boolean
  zIndex?: number
}

export interface ZIndexState {
  currentZIndex: number
  entries: ZIndexEntry[]
  initialZIndex: number
  sequence: number
}

export interface ZIndexService {
  bringToFront(id: number): number | undefined
  close(id: number): void
  configure(initialZIndex: number): void
  readonly currentZIndex: number
  get(id: number): undefined | ZIndexEntry
  readonly initialZIndex: number
  isTop(id: number): boolean
  nextZIndex(): number
  open(options?: ZIndexOptions): number
}

function validateZIndex(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 2147483647) {
    throw new Error(`Invalid z-index: ${value}`)
  }
}

export function createZIndexState(
  initialZIndex = DEFAULT_INITIAL_Z_INDEX,
): ZIndexState {
  validateZIndex(initialZIndex)

  return {
    currentZIndex: initialZIndex,
    entries: [],
    initialZIndex,
    sequence: 0,
  }
}

export class ZIndexManager implements ZIndexService {
  get currentZIndex(): number {
    return this.state.currentZIndex
  }

  get initialZIndex(): number {
    return this.state.initialZIndex
  }

  constructor(private state: ZIndexState) {}

  bringToFront(id: number): number | undefined {
    const entry = this.get(id)
    if (!entry) {
      return undefined
    }

    entry.zIndex = this.nextZIndex()
    return entry.zIndex
  }

  close(id: number): void {
    this.state.entries = this.state.entries.filter((entry) => entry.id !== id)
  }

  configure(initialZIndex: number): void {
    validateZIndex(initialZIndex)
    this.state.initialZIndex = initialZIndex
    this.state.currentZIndex = Math.max(initialZIndex, this.currentZIndex)
  }

  get(id: number): undefined | ZIndexEntry {
    return this.state.entries.find((entry) => entry.id === id)
  }

  isTop(id: number): boolean {
    const entry = this.get(id)
    if (!entry?.interactive) {
      return false
    }

    return !this.state.entries.some((candidate) => {
      return (
        candidate.interactive &&
        (candidate.zIndex > entry.zIndex ||
          (candidate.zIndex === entry.zIndex && candidate.id > entry.id))
      )
    })
  }

  nextZIndex(): number {
    const value = Math.max(this.initialZIndex, this.currentZIndex) + 1
    validateZIndex(value)
    this.state.currentZIndex = value
    return value
  }

  open(options: ZIndexOptions = {}): number {
    const value = options.zIndex ?? this.nextZIndex()
    validateZIndex(value)
    this.state.currentZIndex = Math.max(this.currentZIndex, value)
    const id = ++this.state.sequence
    this.state.entries.push({
      id,
      interactive: options.interactive ?? true,
      zIndex: value,
    })
    return id
  }
}
