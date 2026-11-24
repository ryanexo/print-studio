import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron } from 'playwright'

const data = await mkdtemp(join(tmpdir(), 'print-studio-client-'))
const packaged = process.argv.includes('--packaged')
const app = await electron.launch(
  packaged
    ? {
        args: [`--user-data-dir=${data}`],
        executablePath: join(
          import.meta.dirname,
          'release',
          'win-unpacked',
          'Print Studio.exe',
        ),
      }
    : { args: ['.', `--user-data-dir=${data}`], cwd: import.meta.dirname },
)
try {
  const window = await app.firstWindow()
  const errors = []
  window.on('pageerror', (error) => errors.push(error.message))
  await window.waitForSelector('.client__designer iframe', { timeout: 30000 })
  const frame = window.frameLocator('.client__designer iframe')
  await frame
    .getByText('欢迎模板（横向 A4）', { exact: false })
    .first()
    .waitFor({ timeout: 30000 })
  const info = await window.evaluate(() => window.desktop.serverInfo())
  const printers = await window.evaluate(() => window.desktop.listPrinters())
  if (info.url !== 'ws://127.0.0.1:17890/v1') {
    throw new Error(`Unexpected service address: ${info.url}`)
  }
  await window.getByRole('button', { name: '生成配对码' }).click()
  await window.getByText('在网页输入一次性配对码').waitFor()
  const pairing = await window.evaluate(() => window.desktop.serverInfo())
  if (!pairing.pairing || !/^\d{6}$/.test(pairing.pairing.code)) {
    throw new Error('Pairing code was not displayed')
  }
  const reconnected = await window.evaluate(() => window.desktop.reconnect())
  if (reconnected.url !== info.url || reconnected.pairing !== null) {
    throw new Error('Service did not restart correctly')
  }
  const renderPath = packaged
    ? join(
        import.meta.dirname,
        'release',
        'win-unpacked',
        'resources',
        'app.asar',
        'dist',
        'ui',
        'render.html',
      )
    : join(import.meta.dirname, 'dist', 'ui', 'render.html')
  const rendered = await app.evaluate(async ({ BrowserWindow }, file) => {
    const renderer = new BrowserWindow({
      show: false,
      webPreferences: {
        contextIsolation: true,
        partition: 'print-renderer',
        sandbox: true,
      },
    })
    try {
      await renderer.loadFile(file)
      return await renderer.webContents.executeJavaScript(
        `window.renderPrintDocument({name:'test',version:'1.0',pages:[{id:'p',name:'p',width:210,height:297,background:'#fff',elements:[],guides:[]}]},{})`,
      )
    } finally {
      renderer.destroy()
    }
  }, renderPath)
  if (errors.length > 0 || !rendered.content.includes('data-print-page')) {
    throw new Error(`Desktop smoke test failed: ${JSON.stringify(errors)}`)
  }
  console.log(
    JSON.stringify({
      errors,
      printers: printers.length,
      rendered: true,
      title: await window.title(),
      url: info.url,
    }),
  )
} finally {
  await app.close()
  await rm(data, { force: true, recursive: true })
}
