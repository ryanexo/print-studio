import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const entries = {
  '@printstack/bridge': 'createPrintClient',
  '@printstack/bridge/studio': 'createPrintPlugin',
  '@printstack/print-studio': 'createDesigner',
  '@printstack/print-studio/core': 'createBem',
  '@printstack/print-studio/printer': 'createPrinter',
  '@printstack/print-studio/ui': 'SForm',
  '@printstack/print-studio/vue': 'useDesigner',
  '@printstack/protocol': 'Client',
  '@printstack/protocol/node': 'createWebSocketServer',
}
for (const [entry, symbol] of Object.entries(entries)) {
  const esm = await import(entry)
  const cjs = require(entry)
  assert.ok(esm[symbol], `${entry}: missing ESM export ${symbol}`)
  assert.ok(cjs[symbol], `${entry}: missing CommonJS export ${symbol}`)
  assert.match(
    fileURLToPath(import.meta.resolve(entry)),
    /[/\\]dist[/\\]es[/\\]/,
  )
  assert.match(require.resolve(entry), /[/\\]dist[/\\]cjs[/\\]/)
}

for (const css of ['design-system.css', 'theme.css']) {
  const text = await readFile(
    require.resolve(`@printstack/print-studio/${css}`),
    'utf8',
  )
  assert.match(text, /--color-panel/)
  assert.doesNotMatch(text, /@(?:import|source)\s/)
  if (css === 'design-system.css') {
    assert.doesNotMatch(text, /@theme\s/)
  } else {
    assert.match(text, /@theme\s/)
    assert.doesNotMatch(text, /--designer-min-width:/)
  }
}

for (const load of [(entry) => import(entry), require]) {
  const { createSeedDocument } = await load('@printstack/print-studio/core')
  const { createPrinter } = await load('@printstack/print-studio/printer')
  const printer = createPrinter()
  try {
    const result = await printer.toHTML(createSeedDocument(), {})
    assert.match(result.html, /<section data-print-page/)
    assert.deepEqual(result.warnings, [])
  } finally {
    printer.dispose()
  }
}

console.log('ESM, CommonJS, CSS and HTML rendering verified')
