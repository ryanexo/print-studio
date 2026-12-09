import { cloneDeep } from 'es-toolkit'

import type { PrintDocument } from '../core/types'
import type { BrowserOutputOptions } from './browser-output'

/**
 * 打印目标类型映射表。
 *
 * 第三方目标可通过对 `@printstack/print-studio/printer` 做 TypeScript 模块扩充（`declare module`）
 * 声明自身的 `options` 与 `result` 类型，使 `print()` 自动获得强类型提示。
 */
export interface PrintTargetTypes {}

/** 插件声明的目标标识。 */
export type PrintTargetId = Extract<keyof PrintTargetTypes, string>

/** 浏览器打印返回的渲染及打印告警。 */
export type BrowserPrintResult = { warnings: string[] }

/** 省略目标时提供浏览器打印选项，由浏览器或实例的默认目标接收。 */
export type DefaultPrintOptions = BrowserOutputOptions & { target?: never }

/** 目标标识与所有目标共用的调用控制选项。 */
type TargetRoute<T extends string = string> = {
  /** 分派前由路由检查，分派后由目标处理。 */
  signal?: AbortSignal
  target: T
}

/** 运行时路由使用的选项；目标专属参数由各目标接收。 */
export type PrintRouteOptions = DefaultPrintOptions | TargetRoute

/** 传给打印目标的模板与数据快照。 */
export interface PrintTargetRequest {
  /** 待打印文档的深拷贝快照。 */
  document: PrintDocument
  /** 注入模板的打印数据深拷贝快照。 */
  input: Record<string, unknown>
  /** 本次调用的打印选项，包含已解析的 `target` 标识。 */
  options: Record<string, unknown> & TargetRoute
}

/** 按单次调用选项或实例默认配置调用的打印目标。 */
export interface PrintTarget<Result = unknown> {
  /** 省略目标标识时使用此目标，每个实例最多设置一个。 */
  readonly default?: boolean
  /** 实例内唯一的目标标识。 */
  readonly id: string
  /** 处理模板与输入快照，返回该目标的打印结果。 */
  print(request: PrintTargetRequest): Promise<Result>
}

/** 按目标标识推导该目标接受的调用选项。 */
export type PrintTargetOptions<T extends PrintTargetId> =
  T extends PrintTargetId
    ? PrintTargetTypes[T] extends { options: infer Options }
      ? Options & TargetRoute<T>
      : never
    : never

/** 打印结果由显式目标标识决定。 */
export type PrintTargetResult<T extends PrintTargetId> =
  PrintTargetTypes[T] extends { result: infer Result } ? Result : never

/** 插件投稿的打印目标扩展点。 */
export const PRINT_TARGET_POINT = 'designer.print.targets'

/** 验证扩展点投稿。 */
export function isPrintTarget(value: unknown): value is PrintTarget {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    !!value.id.trim() &&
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
  options: PrintRouteOptions | undefined,
  browser: (options?: BrowserOutputOptions) => Promise<BrowserPrintResult>,
): Promise<unknown> {
  options?.signal?.throwIfAborted()
  const id = options?.target
  const target =
    id === undefined
      ? targets.find((item) => item.default)
      : targets.find((item) => item.id === id)
  if (!target) {
    if (options?.target === undefined) {
      return browser(options)
    }
    throw new Error(`Print target is not registered: ${id}`)
  }
  return target.print({
    document: cloneDeep(document),
    input: cloneDeep(input),
    options: { ...options, target: target.id },
  })
}
