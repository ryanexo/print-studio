import { describe, expect, it } from 'vitest'

import { createSeedDocument, createTemplate } from '../document-model'
import { prunePageExtensions } from '../page-extensions'

describe('page extension pruning', () => {
  it('keeps the template collection stable when no resources are removed', () => {
    const document = createSeedDocument()
    const templates = document.templates
    prunePageExtensions(document)
    expect(document.templates).toBe(templates)

    document.templates = undefined
    prunePageExtensions(document)
    expect(document.templates).toBeUndefined()
  })

  it('removes orphaned resources while retaining unrelated templates', () => {
    const document = createSeedDocument()
    const kept = createTemplate('Kept')
    const orphan = createTemplate('Orphan')
    orphan.owner = { elementId: 'missing-element', purpose: 'continuation' }
    document.templates = [kept, orphan]
    prunePageExtensions(document)
    expect(document.templates).toEqual([kept])

    const templates = document.templates
    prunePageExtensions(document)
    expect(document.templates).toBe(templates)
  })
})
