import { PROTOCOL_VERSION } from '@printstack/print-protocol'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron } from 'playwright'
import { WebSocket } from 'ws'

/** 发送一个 WebSocket 请求并读取对应响应。 */
function request(socket, id, method, params = {}) {
  return new Promise((resolve, reject) => {
    socket.once('error', reject)
    socket.once('message', (text) => {
      socket.removeListener('error', reject)
      resolve(JSON.parse(text.toString()))
    })
    socket.send(JSON.stringify({ id, method, params }))
  })
}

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
let socket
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
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({
      checkboxChecked: false,
      response: 1,
    })
  })
  socket = new WebSocket(info.url, { origin: 'https://print.example.com' })
  await new Promise((resolve, reject) => {
    socket.once('open', resolve)
    socket.once('error', reject)
  })
  const hello = await request(socket, '1', 'hello', {
    protocol: PROTOCOL_VERSION,
  })
  const paired = await request(socket, '2', 'pair', {
    account: 'Smoke test',
    code: pairing.pairing.code,
  })
  if (!hello.ok || !paired.ok) {
    throw new Error('Could not pair smoke test connection')
  }
  if (printers.length) {
    const selecting = request(socket, '3', 'printers.select')
    const picker = window.getByRole('dialog', { name: '选择打印机' })
    await picker.waitFor()
    await picker.getByLabel('打印机').selectOption(printers[0].name)
    await picker.getByRole('button', { exact: true, name: '打印' }).click()
    const selected = await selecting
    if (!selected.ok || selected.result.name !== printers[0].name) {
      throw new Error('Printer selection did not return the chosen printer')
    }
  }
  const cancelling = request(socket, '4', 'printers.select')
  const picker = window.getByRole('dialog', { name: '选择打印机' })
  await picker.waitFor()
  await picker.press('Escape')
  const cancelled = await cancelling
  if (cancelled.ok || cancelled.error.code !== 'PRINTER_SELECTION_CANCELLED') {
    throw new Error('Printer selection cancellation was not reported')
  }
  socket.close()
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
      defaultPrinter:
        printers.find((printer) => printer.isDefault)?.name ?? null,
      errors,
      printers: printers.length,
      printerSelection: true,
      rendered: true,
      title: await window.title(),
      url: info.url,
    }),
  )
} finally {
  socket?.close()
  await app.close()
  await rm(data, { force: true, recursive: true })
}
