import { describe, expect, it } from 'vitest'

import { createSeedDocument, deserializeDocument } from '@/core/document-model'
import { INITIAL_PARSER_VERSION } from '@/core/parser-version'
import { createRenderRuntime } from '@/parser/render-runtime'
import { ParserRegistry } from '@/parser/types'

describe('parser versions', () => {
  it('defaults an omitted parser version to the initial version', () => {
    const document = { ...createSeedDocument(), parserVersion: undefined }
    const result = deserializeDocument(document)
    expect(result.document.parserVersion).toBe(INITIAL_PARSER_VERSION)
  })

  it('selects the requested version and does not fall back to another parser', async () => {
    const parsers = new ParserRegistry()
    parsers.register({
      id: 'html',
      label: 'Initial',
      parse: async () => 'initial',
    })
    parsers.register({
      id: 'html',
      label: 'Second',
      parse: async () => 'unused',
      render: async (_document, execution) => {
        return {
          output: String(execution.input?.value),
          warnings: ['second version'],
        }
      },
      version: '2.0.0',
    })
    const runtime = createRenderRuntime({ parsers })
    try {
      const document = { ...createSeedDocument(), parserVersion: '2.0.0' }
      const result = await runtime.html(document, { value: 'second' })
      expect(result.html).toBe('second')
      expect(result.warnings).toEqual(['second version'])
      await expect(
        runtime.html({ ...document, parserVersion: '3.0.0' }),
      ).rejects.toThrow('Unsupported html parser version: 3.0.0')
      expect(parsers.get('html', INITIAL_PARSER_VERSION)).toBeDefined()
    } finally {
      runtime.dispose()
    }
  })
})
