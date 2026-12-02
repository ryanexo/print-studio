import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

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

// 校验两个入口都将 worker 定位到包内资产，并能处理完整的渲染响应。
let workerUrl
const previousWorker = globalThis.Worker
class TestWorker {
  constructor(url, options) {
    workerUrl = new URL(url)
    assert.equal(options.type, 'module')
  }

  postMessage({ id, task }) {
    assert.equal(task.kind, 'html')
    queueMicrotask(() => {
      this.onmessage({
        data: {
          id,
          ok: true,
          output: { html: '<p>worker</p>', kind: 'html', warnings: [] },
        },
      })
    })
  }

  terminate() {}
}

const studio = '@printstack/print-studio'
const printerEntry = `${studio}/printer`
const esmEntry = import.meta.resolve(printerEntry)
const cjsEntry = pathToFileURL(require.resolve(printerEntry)).href

globalThis.Worker = TestWorker
try {
  for (const { core, entry, printer: printerModule } of [
    {
      core: await import(`${studio}/core`),
      entry: esmEntry,
      printer: await import(printerEntry),
    },
    {
      core: require(`${studio}/core`),
      entry: cjsEntry,
      printer: require(printerEntry),
    },
  ]) {
    workerUrl = undefined
    const printer = printerModule.createPrinter({ rendering: { worker: true } })
    try {
      const output = await printer.toHTML(core.createSeedDocument(), {})
      assert.equal(output.execution.backend, 'worker')
      assert.equal(output.html, '<p>worker</p>')
      assert.ok(workerUrl, `${entry}: worker was not created`)
      assert.equal(workerUrl.protocol, 'file:')
      assert.ok(workerUrl.href.startsWith(new URL('../', entry).href))
      const worker = await readFile(workerUrl)
      assert.ok(worker.length > 0)
    } finally {
      printer.dispose()
    }
  }
} finally {
  if (previousWorker === undefined) {
    delete globalThis.Worker
  } else {
    globalThis.Worker = previousWorker
  }
}
console.log('ESM, CommonJS, CSS and worker entries verified')
