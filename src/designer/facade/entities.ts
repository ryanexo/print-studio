import { cloneDeep } from 'es-toolkit'

import type { EntityReference } from '@/designer-types'

import type { EditorContext } from '../context/editor-context'

export type { EntityReference } from '@/designer-types'

export function requireResult<Result>(result: Result | undefined): Result {
  if (result === undefined) {
    throw new Error('Design entity is unavailable')
  }
  return result
}

export function entityId(reference: EntityReference): string {
  return typeof reference === 'string' ? reference : reference.id
}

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

export type FacadeAccess = ReturnType<typeof createFacadeAccess>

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
