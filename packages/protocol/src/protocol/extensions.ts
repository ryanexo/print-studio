import type { ExtensionContract, PayloadCodec } from './contract'

import { validateExtensionContract } from './contract'

/** 运行时可注册的扩展数量上限。 */
export const MAX_EXTENSIONS = 64
const MAX_CAPABILITIES = 256

/** 两端共用的扩展注册表；宿主可为只读契约附加处理器绑定。 */
export class ExtensionRegistry<
  T extends { readonly contract: Readonly<ExtensionContract> },
> {
  private readonly entries = new Map<string, Readonly<T>>()
  private memberCount = 0

  contracts(): readonly Readonly<ExtensionContract>[] {
    return Array.from(this.entries.values(), ({ contract }) => contract)
  }

  get(id: string): Readonly<T> | undefined {
    return this.entries.get(id)
  }

  register(
    source: ExtensionContract,
    bind: (contract: Readonly<ExtensionContract>) => T,
  ): void {
    validateExtensionContract(source)
    if (this.entries.size >= MAX_EXTENSIONS)
      throw new RangeError('Too many extensions')
    if (this.entries.has(source.id)) throw new RangeError('Duplicate extension')
    const addedMembers =
      Object.keys(source.methods).length + Object.keys(source.events).length
    if (this.memberCount + addedMembers > MAX_CAPABILITIES)
      throw new RangeError('Too many capabilities')

    const contract = Object.freeze({
      events: snapshotMembers(source.events, ({ access, params }) => ({
        access,
        params: snapshotCodec(params),
      })),
      id: source.id,
      methods: snapshotMembers(
        source.methods,
        ({ access, params, result }) => ({
          access,
          params: snapshotCodec(params),
          result: snapshotCodec(result),
        }),
      ),
      version: source.version,
    })
    this.entries.set(contract.id, Object.freeze(bind(contract)))
    this.memberCount += addedMembers
  }
}

function snapshotCodec({ decode, encode }: PayloadCodec): PayloadCodec {
  return Object.freeze({ decode, encode })
}

function snapshotMembers<T, U>(
  members: Readonly<Record<string, T>>,
  copy: (member: T) => U,
): Readonly<Record<string, Readonly<U>>> {
  return Object.freeze(
    Object.fromEntries(
      Object.entries(members).map(([name, member]) => [
        name,
        Object.freeze(copy(member)),
      ]),
    ),
  )
}
