import { chromium } from '@playwright/test'
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { createServer } from 'vite'

const { values } = parseArgs({
  options: {
    cases: { type: 'string' },
    'cpu-profile': { type: 'boolean' },
    headed: { type: 'boolean' },
    out: { type: 'string' },
    repeats: { default: '1', type: 'string' },
    timeout: { default: '75000', type: 'string' },
  },
})
const scenarios = [
  'table',
  'codes',
  'images-shared',
  'images-unique',
  'images-large',
  'light',
]
const modes = ['html', 'printer', 'designer']
const cases = values.cases
  ? values.cases.split(',').map((spec) => {
      const [scenario, mode, pages, extra] = spec.split(':')
      if (extra !== undefined) {
        throw new Error(`Invalid case: ${spec}`)
      }
      return { mode, pages: Number(pages), scenario }
    })
  : [500, 1000, 2000].flatMap((pages) =>
      scenarios.slice(0, 4).flatMap((scenario) =>
        modes.map((mode) => {
          return { mode, pages, scenario }
        }),
      ),
    )
const timeoutMs = Number(values.timeout)
const repeats = Number(values.repeats)
if (
  cases.some(
    ({ mode, pages, scenario }) =>
      !modes.includes(mode) ||
      !scenarios.includes(scenario) ||
      !Number.isSafeInteger(pages) ||
      pages < 1,
  ) ||
  !Number.isSafeInteger(repeats) ||
  repeats < 1 ||
  !Number.isSafeInteger(timeoutMs) ||
  timeoutMs < 1000
) {
  throw new Error(
    'Use --cases scenario:mode:pages[,scenario:mode:pages] and positive --repeats/--timeout.',
  )
}
const packageRoot = path.resolve(import.meta.dirname, '..')
const out = path.resolve(
  values.out ?? path.join(packageRoot, '../../test-results/preview-perf'),
)
await mkdir(out, { recursive: true })
const stamp = new Date().toISOString().replaceAll(':', '-')
const file = path.join(out, `${stamp}.jsonl`)
const viewport = { height: 1000, width: 1440 }
const server = await createServer({
  configFile: path.join(import.meta.dirname, 'vite.config.ts'),
  root: packageRoot,
  server: { host: '127.0.0.1', port: 0, watch: null },
})

function timeout(operation, ms) {
  let timer
  return Promise.race([
    operation,
    new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`External watchdog: ${ms} ms`)),
        ms,
      )
    }),
  ]).finally(() => clearTimeout(timer))
}

async function snapshot(cdp) {
  const [perf, dom] = await Promise.all([
    cdp.send('Performance.getMetrics'),
    cdp.send('Memory.getDOMCounters'),
  ])
  const metrics = Object.fromEntries(
    perf.metrics.map(({ name, value }) => [name, value]),
  )
  return {
    ...dom,
    heapMiB: metrics.JSHeapUsedSize / 2 ** 20,
    layoutMs: metrics.LayoutDuration * 1000,
    scriptMs: metrics.ScriptDuration * 1000,
    styleMs: metrics.RecalcStyleDuration * 1000,
    taskMs: metrics.TaskDuration * 1000,
  }
}

function validate(spec, result, interaction) {
  const issues = []
  if (result.pages !== spec.pages) {
    issues.push(`page count ${result.pages} != ${spec.pages}`)
  }
  if (result.warnings) {
    issues.push(`${result.warnings} warnings`)
  }
  if (spec.mode !== 'html') {
    const sampledPages = result.virtual ? 1 : spec.pages
    let imagesPerPage = 0
    if (spec.scenario === 'codes') {
      imagesPerPage = 12
    } else if (spec.scenario.startsWith('images-')) {
      imagesPerPage = 2
    }
    const images = imagesPerPage * sampledPages
    if (result.imageFailures || result.imageLoaded !== images) {
      issues.push(
        `images loaded ${result.imageLoaded}/${images}, placeholders: ${result.imageFailures}`,
      )
    }
    if (
      spec.scenario === 'codes' &&
      (result.svgCount !== sampledPages * 24 ||
        interaction.lastContent.svg !== 24)
    ) {
      issues.push(`barcode SVGs: ${result.svgCount}`)
    }
    if (
      spec.scenario === 'table' &&
      (result.tableRows !== sampledPages * 30 ||
        interaction.lastContent.rows !== 30)
    ) {
      issues.push(`table rows: ${result.tableRows}`)
    }
    if (
      result.virtual &&
      (result.mountedPages > 12 || result.thumbnails > 12)
    ) {
      issues.push('preview or thumbnail viewport contains too many pages')
    }
    if (interaction.lastContent.images !== imagesPerPage) {
      issues.push('unexpected last page image count')
    }
    if (!interaction.reachedEnd || !interaction.reachedStart) {
      issues.push('navigation did not reach the target page')
    }
    if (
      interaction.tailPageStepPx !== undefined &&
      interaction.tailPageStepPx <= 0
    ) {
      issues.push('last two pages share the same or reversed scroll position')
    }
    if (spec.mode === 'printer' && !interaction.tailBottomReachable) {
      issues.push(
        'the bottom of the last page is outside the reachable scroll range',
      )
    }
  }
  return issues
}

async function trial(baseURL, spec) {
  const browser = await chromium.launch({ headless: !values.headed })
  const messages = []
  const record = (message) => {
    if (messages.length < 12) {
      messages.push(message.slice(0, 500))
    }
  }
  const faults = { crash: false, lowMemory: false }
  const initialFreeGiB = os.freemem() / 2 ** 30
  let minFreeGiB = initialFreeGiB
  // Avoid driving the rest of this workstation into paging/OOM; this is not an SDK limit.
  const memoryGuard = setInterval(() => {
    minFreeGiB = Math.min(minFreeGiB, os.freemem() / 2 ** 30)
    if (!faults.lowMemory && minFreeGiB < 2) {
      faults.lowMemory = true
      void browser.close().catch(() => {})
    }
  }, 1000)
  let phase = 'setup'
  let result
  let interaction
  let baseline
  let ready
  let afterInteraction
  let afterClose
  let cpuProfile
  try {
    const page = await browser.newPage({ viewport })
    page.on('crash', () => {
      faults.crash = true
    })
    page.on('pageerror', (error) => record(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        record(message.text())
      }
    })
    const cdp = await page.context().newCDPSession(page)
    await page.goto(`${baseURL}/tests/preview-perf.html`, { timeout: 30_000 })
    await cdp.send('Performance.enable')
    baseline = await snapshot(cdp)
    if (values['cpu-profile']) {
      await cdp.send('Profiler.enable')
      await cdp.send('Profiler.start')
    }
    phase = 'preview'
    result = await timeout(
      page.evaluate((settings) => window.previewPerf.run(settings), {
        ...spec,
        timeoutMs,
      }),
      timeoutMs + 10_000,
    )
    ready = await timeout(snapshot(cdp), 10_000)
    if (spec.mode !== 'html') {
      phase = 'interact'
      interaction = await timeout(
        page.evaluate((mode) => window.previewPerf.interact(mode), spec.mode),
        15_000,
      )
      afterInteraction = await timeout(snapshot(cdp), 10_000)
    }
    if (values['cpu-profile']) {
      const { profile } = await timeout(cdp.send('Profiler.stop'), 10_000)
      cpuProfile = `${stamp}-${spec.scenario}-${spec.mode}-${spec.pages}-${spec.repeat}.cpuprofile`
      await writeFile(path.join(out, cpuProfile), JSON.stringify(profile))
    }
    phase = 'close'
    await timeout(
      page.evaluate(() => window.previewPerf.close()),
      10_000,
    )
    await timeout(cdp.send('HeapProfiler.collectGarbage'), 15_000)
    afterClose = await timeout(snapshot(cdp), 10_000)
    const issues = validate(spec, result, interaction)
    return {
      ...spec,
      afterClose,
      afterInteraction,
      baseline,
      cpuProfile,
      hostMemory: { initialFreeGiB, minFreeGiB },
      interaction,
      issues,
      messages,
      ready,
      result,
      status: issues.length ? 'invalid' : 'ok',
    }
  } catch (error) {
    return {
      ...spec,
      afterInteraction,
      baseline,
      error: String(error).slice(0, 1000),
      hostMemory: { initialFreeGiB, minFreeGiB },
      interaction,
      messages,
      phase,
      ready,
      result,
      status: faults.lowMemory
        ? 'memory-guard'
        : faults.crash
          ? 'crash'
          : /timeout|watchdog/i.test(String(error))
            ? 'timeout'
            : 'error',
    }
  } finally {
    clearInterval(memoryGuard)
    await browser.close()
  }
}

try {
  await server.listen()
  const baseURL = server.resolvedUrls.local[0].replace(/\/$/, '')
  const browser = await chromium.launch({ headless: !values.headed })
  const meta = {
    browser: browser.version(),
    cpu: os.cpus()[0]?.model,
    headed: !!values.headed,
    platform: os.platform(),
    ramGiB: os.totalmem() / 2 ** 30,
    time: new Date().toISOString(),
    timeoutMs,
    viewport,
  }
  await browser.close()
  await writeFile(file, `${JSON.stringify({ meta })}\n`)
  console.log(`Writing ${file}`)
  for (const spec of cases) {
    for (let repeat = 1; repeat <= repeats; repeat++) {
      const label = `${spec.scenario}:${spec.mode}:${spec.pages} #${repeat}`
      console.log(`Starting ${label}`)
      const result = await trial(baseURL, { ...spec, repeat })
      await appendFile(file, `${JSON.stringify(result)}\n`)
      console.log(
        `${label}: ${result.status}; ready=${Math.round(result.result?.readyMs ?? 0)} ms; ${result.error ?? result.issues.join('; ')}`,
      )
      if (result.status === 'memory-guard') {
        break
      }
    }
  }
} finally {
  await server.close()
}
