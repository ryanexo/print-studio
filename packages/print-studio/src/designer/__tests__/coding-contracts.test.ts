import type { Statement } from 'typescript'

import {
  createSourceFile,
  isCallExpression,
  isExpressionStatement,
  isFunctionDeclaration,
  isIdentifier,
  isVariableStatement,
  ScriptKind,
  ScriptTarget,
} from 'typescript'
import { describe, expect, it } from 'vitest'
import { parse } from 'vue/compiler-sfc'

import { registerBuiltinElements } from '../../elements'

registerBuiltinElements()

const components = import.meta.glob<string>('../../**/*.vue', {
  eager: true,
  import: 'default',
  query: '?raw',
})

function statementPhase(statement: Statement): number | undefined {
  if (isVariableStatement(statement)) {
    return 0
  }
  if (isFunctionDeclaration(statement)) {
    return 1
  }
  if (
    !isExpressionStatement(statement) ||
    !isCallExpression(statement.expression) ||
    !isIdentifier(statement.expression.expression)
  ) {
    return undefined
  }

  const name = statement.expression.expression.text
  if (name === 'provide' || /^provide[A-Z]/.test(name)) {
    return 2
  }
  if (
    ['watch', 'watchEffect', 'watchPostEffect', 'watchSyncEffect'].includes(
      name,
    )
  ) {
    return 3
  }
  if (
    [
      'onActivated',
      'onBeforeMount',
      'onBeforeUnmount',
      'onBeforeUpdate',
      'onDeactivated',
      'onErrorCaptured',
      'onMounted',
      'onScopeDispose',
      'onServerPrefetch',
      'onUnmounted',
      'onUpdated',
    ].includes(name)
  ) {
    return 4
  }
  return undefined
}

describe('Vue coding contracts', () => {
  it.each(Object.entries(components))(
    '%s orders declarations, functions, provides, watches and lifecycle hooks',
    (file, source) => {
      const descriptor = parse(source).descriptor
      const script = descriptor.scriptSetup ?? descriptor.script
      if (!script) {
        return
      }
      const ast = createSourceFile(
        file,
        script.content,
        ScriptTarget.Latest,
        true,
        ScriptKind.TS,
      )
      let phase = 0
      for (const statement of ast.statements) {
        const nextPhase = statementPhase(statement)
        if (nextPhase === undefined) {
          continue
        }
        const line =
          ast.getLineAndCharacterOfPosition(statement.getStart(ast)).line +
          script.loc.start.line
        expect(nextPhase, `${file}:${line}`).toBeGreaterThanOrEqual(phase)
        phase = nextPhase
      }
    },
  )
})
