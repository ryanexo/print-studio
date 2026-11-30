import { cloneDeep } from 'es-toolkit'

import type { EntityReference } from '../../designer-types'
import type { EditorContext } from '../context/editor-context'

export type { EntityReference } from '../../designer-types'

/** 解包查询结果；实体不存在时抛出错误。 */
export function requireResult<Result>(result: Result | undefined): Result {
  if (result === undefined) {
    throw new Error('Design entity is unavailable')
  }
  return result
}

/** 从实体引用中取 ID：字符串直接使用，对象取其 `id` 字段。 */
export function entityId(reference: EntityReference): string {
  return typeof reference === 'string' ? reference : reference.id
}

/**
 * 创建门面访问层：封装 store 读取、命令分发与错误采集。
 * 每个最外层操作经 `run` 包装，异常统一汇入 `ctx.errors`（source 形如
 * `studio.<操作>`）后原样抛出；门面释放后拒绝后续访问。
 *
 * @param ctx - 编辑器上下文。
 * @returns 含 `command` / `run` / `store` / `dispose` 的访问对象。
 */
export function createFacadeAccess(ctx: EditorContext) {
  let disposed = false
  let operationDepth = 0

  function store() {
    if (disposed) {
      throw new Error('Designer facade has been disposed')
    }
    return ctx.store()
  }

  function run<Result>(source: string, operation: () => Result): Result {
    store()
    const outermost = operationDepth === 0
    operationDepth += 1
    try {
      const result = operation()
      if (outermost && result instanceof Promise) {
        return result.catch(async (error: unknown) => {
          await ctx.errors.capture(error, { source: `studio.${source}` })
          throw error
        }) as Result
      }
      return result
    } catch (error) {
      if (outermost) {
        void ctx.errors.capture(error, { source: `studio.${source}` })
      }
      throw error
    } finally {
      operationDepth -= 1
    }
  }

  return {
    command<Result = void>(id: string, ...args: unknown[]): Result {
      return run(id, () => ctx.commands.invoke(id, ...args)) as Result
    },
    dispose() {
      disposed = true
    },
    run,
    store,
  }
}

/** 门面访问层类型。 */
export type FacadeAccess = ReturnType<typeof createFacadeAccess>

/**
 * 创建同类实体的集合门面：按 {@link EntityReference} 查询、更新与删除，
 * 句柄的 `data` 为实体的深拷贝快照。
 *
 * @param access - 门面访问层。
 * @param domain - 领域名，用于错误消息与错误采集 source。
 * @param operations - 底层实体的 list / remove / update 实现。
 */
export function createEntityCollection<Model extends { id: string }, Patch>(
  access: FacadeAccess,
  domain: string,
  operations: {
    list(): Model[]
    remove(id: string): void
    update(id: string, patch: Patch): void
  },
) {
  function resolve(reference: EntityReference): Model | undefined {
    access.store()
    return operations.list().find((model) => model.id === entityId(reference))
  }

  function requireEntity(reference: EntityReference): Model {
    const model = resolve(reference)
    if (!model) {
      throw new Error(`${domain} not found: ${entityId(reference)}`)
    }
    return model
  }

  function update(reference: EntityReference, patch: Patch): void {
    access.run(`${domain}.update`, () => {
      requireEntity(reference)
      operations.update(entityId(reference), cloneDeep(patch))
    })
  }

  function remove(reference: EntityReference): void {
    access.run(`${domain}.remove`, () => {
      if (resolve(reference)) {
        operations.remove(entityId(reference))
      }
    })
  }

  function handle(reference: EntityReference) {
    const id = entityId(reference)
    return {
      get data(): Model | undefined {
        const model = resolve(id)
        return model ? cloneDeep(model) : undefined
      },
      id,
      remove() {
        remove(id)
      },
      update(patch: Patch) {
        update(id, patch)
      },
    }
  }

  return {
    get(reference: EntityReference) {
      return resolve(reference) ? handle(reference) : undefined
    },
    get list() {
      access.store()
      return operations.list().map((model) => handle(model))
    },
    remove,
    update,
  }
}
