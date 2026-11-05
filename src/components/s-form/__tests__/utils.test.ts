import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'

import type { SFormSchemaNode } from '../types'

import {
  basisToPx,
  buildAncestorGroups,
  cloneValues,
  collectFieldPaths,
  collectHiddenFieldPaths,
  executeRevealChain,
  getByPath,
  isGroupSchemaNode,
  normalizeGap,
  omitPaths,
  resolveColumns,
  setByPath,
} from '../utils'

/**
 * 构造与 resolveHidden 等价的判定：节点自身 hidden 标记，或命中指定 id（分组）
 */
function createHiddenPredicate(hiddenIds: string[]) {
  return (node: SFormSchemaNode): boolean => {
    const id = isGroupSchemaNode(node) ? node.id : (node.id ?? node.field)
    return hiddenIds.includes(id) || !!node.hidden
  }
}

describe('getByPath', () => {
  it('读取顶层与嵌套值', () => {
    const source = { detail: { city: 'hz' }, name: 'a' }
    expect(getByPath(source, 'name')).toBe('a')
    expect(getByPath(source, 'detail.city')).toBe('hz')
  })

  it('缺失路径与非对象中途返回 undefined', () => {
    expect(getByPath({ name: 'a' }, 'missing')).toBeUndefined()
    expect(getByPath({ name: null }, 'name.city')).toBeUndefined()
    expect(getByPath(undefined, 'name')).toBeUndefined()
  })
})

describe('setByPath', () => {
  it('顶层与嵌套写入，自动创建中间层对象', () => {
    const target: Record<string, unknown> = {}
    setByPath(target, 'name', 'a')
    setByPath(target, 'detail.city', 'hz')
    expect(target).toEqual({ detail: { city: 'hz' }, name: 'a' })
  })

  it('数字索引段把中间层创建为数组', () => {
    const target: Record<string, unknown> = {}
    setByPath(target, 'items.0.qty', 3)
    expect(Array.isArray(target.items)).toBe(true)
    expect((target.items as Record<string, unknown>[])[0]).toEqual({ qty: 3 })
  })

  it('已有数组按索引复用，不替换为对象', () => {
    const list: Record<string, unknown>[] = [{ qty: 1 }]
    const target = { items: list }
    setByPath(target, 'items.1.qty', 5)
    expect(Array.isArray(target.items)).toBe(true)
    expect(list[1]).toEqual({ qty: 5 })
  })
})

describe('cloneValues', () => {
  it('原始值原样返回', () => {
    expect(cloneValues({ a: 1, b: 'x', c: null, d: true })).toEqual({
      a: 1,
      b: 'x',
      c: null,
      d: true,
    })
  })

  it('嵌套对象与数组断开引用（含 reactive 输入）', () => {
    const source = reactive({ list: [1, 2], nested: { level: 1 } })
    const cloned = cloneValues(source)
    expect(cloned).not.toBe(source)

    const nested = cloned.nested as { level: number }
    expect(nested).not.toBe(source.nested)
    nested.level = 999
    expect(source.nested.level).toBe(1)

    const list = cloned.list as number[]
    expect(list).not.toBe(source.list)
    list.push(3)
    expect(source.list).toEqual([1, 2])
  })

  it('Date 实例拷贝为等值新实例', () => {
    const date = new Date('2026-01-01T00:00:00Z')
    const cloned = cloneValues({ when: date })
    expect(cloned.when).not.toBe(date)
    expect(cloned.when).toEqual(date)
  })
})

describe('omitPaths', () => {
  it('仅删除指定叶子路径', () => {
    const result = omitPaths({ a: 1, b: { c: 2, d: 3 } }, ['b.c'])
    expect(result).toEqual({ a: 1, b: { d: 3 } })
  })

  it('剔除后变空的普通对象父级级联删除', () => {
    const result = omitPaths({ a: 1, e: { f: {} } }, ['e.f', 'missing.x'])
    expect(result).toEqual({ a: 1 })
  })

  it('不改动原对象', () => {
    const source = { b: { c: 2 } }
    omitPaths(source, ['b.c'])
    expect(source).toEqual({ b: { c: 2 } })
  })
})

describe('collectFieldPaths', () => {
  it('深度优先收集含分组在内的全部字段', () => {
    const paths = collectFieldPaths([
      { field: 'a', type: 'input' },
      {
        group: { children: [{ field: 'g1.x', type: 'input' }] },
        id: 'g1',
      },
      { field: 'b', type: 'input' },
    ])
    expect(paths).toEqual(['a', 'g1.x', 'b'])
  })
})

describe('collectHiddenFieldPaths', () => {
  it('组隐藏时子字段整体视为隐藏，可见组内逐字段判定', () => {
    const schema: SFormSchemaNode[] = [
      { field: 'a', type: 'input' },
      {
        group: {
          children: [
            { field: 'g1.x', type: 'input' },
            { field: 'g1.y', type: 'input' },
          ],
        },
        hidden: true,
        id: 'g1',
      },
      {
        group: {
          children: [
            { field: 'g2.visible', type: 'input' },
            { field: 'g2.hidden', hidden: true, type: 'input' },
          ],
        },
        id: 'g2',
      },
    ]
    const hidden = collectHiddenFieldPaths(
      schema,
      createHiddenPredicate(['g1']),
    )
    expect(hidden).toEqual(['g1.x', 'g1.y', 'g2.hidden'])
  })
})

describe('buildAncestorGroups', () => {
  it('构建字段 → 祖先分组链（外→内）', () => {
    const groups = buildAncestorGroups([
      { field: 'top', type: 'input' },
      {
        group: {
          children: [
            { field: 'mid', type: 'input' },
            {
              group: { children: [{ field: 'deep', type: 'input' }] },
              id: 'inner',
            },
          ],
        },
        id: 'outer',
      },
    ])
    expect(groups.get('top')).toEqual([])
    expect(groups.get('mid')).toEqual(['outer'])
    expect(groups.get('deep')).toEqual(['outer', 'inner'])
  })
})

describe('executeRevealChain', () => {
  it('空链时仅委托根布局定位字段本身', () => {
    const rootCalls: string[] = []
    const handled = executeRevealChain({
      chain: [],
      field: 'name',
      getGroupHandle: () => undefined,
      getRootHandle: () => {
        return {
          reveal(target: string): boolean {
            rootCalls.push(target)
            return true
          },
        }
      },
    })
    expect(handled).toBe(true)
    expect(rootCalls).toEqual(['name'])
  })

  it('由外向内逐层委托：根收到首个分组，各组收到下一层目标直至字段', () => {
    const calls: string[] = []
    const handled = executeRevealChain({
      chain: ['outer', 'inner'],
      field: 'deep',
      getGroupHandle: (groupId) => {
        return {
          reveal(target: string): boolean {
            calls.push(`${groupId}:${target}`)
            return true
          },
        }
      },
      getRootHandle: () => {
        return {
          reveal(target: string): boolean {
            calls.push(`root:${target}`)
            return true
          },
        }
      },
    })
    expect(handled).toBe(true)
    expect(calls).toEqual(['root:outer', 'outer:inner', 'inner:deep'])
  })

  it('根布局未实现 reveal 时回退（返回 false）', () => {
    const handled = executeRevealChain({
      chain: [],
      field: 'name',
      getGroupHandle: () => undefined,
      getRootHandle: () => null,
    })
    expect(handled).toBe(false)
  })

  it('任一分组未处理即返回 false，且不中断后续层调用', () => {
    const calls: string[] = []
    const handled = executeRevealChain({
      chain: ['outer', 'inner'],
      field: 'deep',
      getGroupHandle: (groupId) => {
        if (groupId === 'outer') {
          return undefined
        }
        return {
          reveal(target: string): boolean {
            calls.push(`${groupId}:${target}`)
            return true
          },
        }
      },
      getRootHandle: () => {
        return {
          reveal(): boolean {
            return false
          },
        }
      },
    })
    expect(handled).toBe(false)
    expect(calls).toEqual(['inner:deep'])
  })
})

describe('resolveColumns', () => {
  it('数字列数直接收敛为正整数', () => {
    expect(resolveColumns(900, 3)).toBe(3)
    expect(resolveColumns(900, 0)).toBe(1)
  })

  it('缺省为 1 列', () => {
    expect(resolveColumns(900, undefined)).toBe(1)
  })

  it('按容器宽度命中断点档位', () => {
    const cols = { lg: 4, md: 3, sm: 2, xs: 1 }
    expect(resolveColumns(100, cols)).toBe(1)
    expect(resolveColumns(800, cols)).toBe(2)
    expect(resolveColumns(1000, cols)).toBe(3)
    expect(resolveColumns(1500, cols)).toBe(4)
  })

  it('宽度低于全部已定义档位时回退首个定义值', () => {
    expect(resolveColumns(100, { sm: 2 })).toBe(2)
  })
})

describe('normalizeGap / basisToPx', () => {
  it('间距归一化为水平 / 垂直 CSS 值', () => {
    expect(normalizeGap(undefined)).toEqual({})
    expect(normalizeGap(8)).toEqual({ columnGap: '8px', rowGap: '8px' })
    expect(normalizeGap([10, 20])).toEqual({
      columnGap: '10px',
      rowGap: '20px',
    })
    expect(normalizeGap('1rem')).toEqual({
      columnGap: '1rem',
      rowGap: '1rem',
    })
  })

  it('basis 折算像素宽', () => {
    expect(basisToPx(240, 1000)).toBe(240)
    expect(basisToPx('50%', 1000)).toBe(500)
    expect(basisToPx('12px', 1000)).toBe(12)
  })
})
