import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

const studioEntry = '@printstack/print-studio'
const studioSdk = await import(studioEntry)
for (const entry of ['ui', 'vue']) {
  assert.throws(() => import.meta.resolve(`${studioEntry}/${entry}`), {
    code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
  })
}
for (const name of [
  'PrintDesigner',
  'SForm',
  'ButtonGroup',
  'useDesigner',
  'installDesigner',
  'installVueErrors',
  'getDesignerContext',
  'installBuiltinCommands',
]) {
  assert.ok(!(name in studioSdk), `Unexpected public export: ${name}`)
}
const resolveForStudio = createRequire(import.meta.resolve(studioEntry))
for (const name of ['vue', 'pinia', 'vue-i18n', 'tdesign-vue-next']) {
  assert.throws(() => resolveForStudio.resolve(name), {
    code: 'MODULE_NOT_FOUND',
  })
}

const entries = [
  ['@printstack/bridge', 'createPrintClient'],
  ['@printstack/bridge/studio', 'createPrintPlugin'],
  ['@printstack/print-studio', 'createBem'],
  ['@printstack/print-studio', 'createDesigner'],
  ['@printstack/print-studio', 'createPrinter'],
  ['@printstack/protocol', 'Client'],
  ['@printstack/protocol/node', 'createWebSocketServer'],
]
for (const [entry, symbol] of entries) {
  const esm = await import(entry)
  assert.ok(esm[symbol], `${entry}: missing ESM export ${symbol}`)
  assert.match(
    fileURLToPath(import.meta.resolve(entry)),
    /[/\\]dist[/\\]es[/\\]/,
  )
}

for (const [name, globalName, symbols] of [
  ['protocol', 'PrintProtocol', ['Client', 'createWebSocketOpener']],
  [
    'bridge',
    'PrintBridge',
    ['createPrintClient', 'createPrintPlugin', 'createPrintTarget'],
  ],
]) {
  const base = `@printstack/${name}/browser/${name}`
  const esm = await import(`${base}.es.js`)
  const script = await readFile(
    fileURLToPath(import.meta.resolve(`${base}.iife.js`)),
    'utf8',
  )
  const context = {
    AbortController,
    clearTimeout,
    console,
    setTimeout,
    TextDecoder,
    TextEncoder,
    URL,
  }
  runInNewContext(script, context)
  for (const symbol of symbols) {
    assert.equal(
      typeof esm[symbol],
      'function',
      `${base}: missing ESM export ${symbol}`,
    )
    assert.equal(
      typeof context[globalName]?.[symbol],
      'function',
      `${base}: missing IIFE export ${symbol}`,
    )
  }
}

for (const css of ['design-system.css', 'theme.css']) {
  const text = await readFile(
    fileURLToPath(import.meta.resolve(`@printstack/print-studio/${css}`)),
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

for (const load of [(entry) => import(entry)]) {
  const { createDesigner, createPrinter } = await load(
    '@printstack/print-studio',
  )
  const studio = createDesigner({ storage: false })
  const document = studio.document.data
  studio.dispose()
  const printer = createPrinter()
  try {
    const result = await printer.toHTML(document, {})
    assert.match(result.html, /<section data-print-page/)
    assert.deepEqual(result.warnings, [])
    const pdf = await printer.toPDF(document, {})
    assert.equal(await pdf.blob.slice(0, 5).text(), '%PDF-')
  } finally {
    printer.dispose()
  }
}

console.log('ESM, browser bundles, CSS, HTML and PDF rendering verified')
