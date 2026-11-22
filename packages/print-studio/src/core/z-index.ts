/** 弹层层级的缺省起始基准。 */
export const DEFAULT_INITIAL_Z_INDEX = 2000

/** 已登记弹层的信息。 */
export interface ZIndexEntry {
  /** 弹层标识，由 {@link ZIndexManager.open} 递增分配。 */
  id: number
  /** 是否参与「最上层」判定与置顶。 */
  interactive: boolean
  /** 当前 CSS z-index。 */
  zIndex: number
}

/** 登记弹层的选项。 */
export interface ZIndexOptions {
  /** 是否参与「最上层」判定；缺省为 `true`。 */
  interactive?: boolean
  /** 指定初始层级；缺省自动分配下一个递增层级。 */
  zIndex?: number
}

/** 弹层层级的持久化状态：管理器逻辑（{@link ZIndexManager}）与数据的分离载体。 */
export interface ZIndexState {
  /** 当前已分配的最大层级。 */
  currentZIndex: number
  /** 已登记的弹层。 */
  entries: ZIndexEntry[]
  /** 层级起始基准。 */
  initialZIndex: number
  /** 弹层 id 发号器。 */
  sequence: number
}

/** 弹层（对话框、浮层等）z-index 分配与置顶判定的契约。 */
export interface ZIndexService {
  /** 把弹层置顶，返回新层级；id 未知时返回 `undefined`。 */
  bringToFront(id: number): number | undefined
  /** 注销弹层。 */
  close(id: number): void
  /** 调整层级起始基准，当前层级不会低于新基准。 */
  configure(initialZIndex: number): void
  /** 当前已分配的最大层级。 */
  readonly currentZIndex: number
  /** 按 id 查询弹层。 */
  get(id: number): undefined | ZIndexEntry
  /** 层级起始基准。 */
  readonly initialZIndex: number
  /** 弹层是否为最上层的可交互（interactive）弹层。 */
  isTop(id: number): boolean
  /** 分配下一个递增层级。 */
  nextZIndex(): number
  /** 登记弹层并返回其 id。 */
  open(options?: ZIndexOptions): number
}

function validateZIndex(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 2147483647) {
    throw new Error(`Invalid z-index: ${value}`)
  }
}

/** 创建弹层层级状态，`initialZIndex` 缺省为 {@link DEFAULT_INITIAL_Z_INDEX}。 */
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

/** {@link ZIndexService} 的默认实现：围绕 {@link ZIndexState} 的弹层层级管理器。 */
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
