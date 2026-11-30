import { cloneDeep } from 'es-toolkit'

import type { PrintDocument } from '../core/types'
import type { BrowserOutputOptions } from './browser-output'

/** 通过 `@printstack/print-studio/printer` 的模块扩充声明目标选项和结果。 */
export interface PrintTargetTypes {
  browser: { options: BrowserOutputOptions; result: { warnings: string[] } }
}

/** 传给打印目标的模板与数据快照。 */
export interface PrintTargetRequest {
  document: PrintDocument
  input: Record<string, unknown>
  options: PrintTargetOptions<string> & { target: string }
}

/** 按单次调用选项或实例默认配置调用的打印目标。 */
export interface PrintTarget<Result = unknown> {
  /** 省略目标标识时使用此目标，每个实例最多设置一个。 */
  readonly default?: boolean
  /** 实例内唯一的标识，`browser` 由宿主保留。 */
  readonly id: string
  /** 处理模板与输入快照，返回该目标的打印结果。 */
  print(request: PrintTargetRequest): Promise<Result>
}

/** 打印选项由目标标识决定。 */
export type PrintTargetOptions<T extends string> =
  (T extends keyof PrintTargetTypes
    ? PrintTargetTypes[T]['options']
    : Record<string, unknown>) & { target?: T }

/** 打印结果由显式目标标识决定。 */
export type PrintTargetResult<T extends string> =
  T extends keyof PrintTargetTypes ? PrintTargetTypes[T]['result'] : unknown

/** 插件投稿的打印目标扩展点。 */
export const PRINT_TARGET_POINT = 'designer.print.targets'

/** 验证扩展点投稿。浏览器目标由宿主提供。 */
export function isPrintTarget(value: unknown): value is PrintTarget {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    !!value.id.trim() &&
    value.id !== 'browser' &&
    (!('default' in value) ||
      value.default === undefined ||
      typeof value.default === 'boolean') &&
    'print' in value &&
    typeof value.print === 'function'
  )
}

/** 验证注册列表，避免不同提供者占用同一目标或默认项。 */
export function validatePrintTargets(targets: readonly PrintTarget[]): void {
  const ids = new Set<string>()
  let defaultFound = false
  for (const target of targets) {
    if (!isPrintTarget(target)) {
      throw new Error('Invalid print target')
    }
    if (ids.has(target.id)) {
      throw new Error(`Duplicate print target: ${target.id}`)
    }
    if (target.default && defaultFound) {
      throw new Error(`Conflicting default print target: ${target.id}`)
    }
    ids.add(target.id)
    defaultFound ||= target.default === true
  }
}

/** 选择打印目标。失败直接交给调用方统一处理。 */
export async function routePrint(
  targets: readonly PrintTarget[],
  document: PrintDocument,
  input: Record<string, unknown>,
  options: (BrowserOutputOptions & { target?: string }) | undefined,
  browser: (options?: BrowserOutputOptions) => Promise<{ warnings: string[] }>,
): Promise<unknown> {
  const id =
    options?.target ?? targets.find((item) => item.default)?.id ?? 'browser'
  if (id === 'browser') {
    return browser(options)
  }
  const target = targets.find((item) => item.id === id)
  if (!target) {
    throw new Error(`Print target is not registered: ${id}`)
  }
  return target.print({
    document: cloneDeep(document),
    input: cloneDeep(input),
    options: { ...options, target: id },
  })
}
