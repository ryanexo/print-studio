import { isTerminalStatus, jobStatuses } from '@printstack/bridge'
import { strict as assert } from 'node:assert'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron } from 'playwright'

import { localLogDate } from '../src/shared/diagnostics.ts'
import { cancelPrintPreview } from './electron-test-preview.mjs'
import { waitForClientWindow } from './electron-test-window.mjs'
import { prepareSmokeProfile, selectSmokePort } from './smoke-profile.mjs'

/** 演示用标签模板：与快速打印向导的输入格式一致。 */
const DEMO_TEMPLATE = {
  name: '订单标签',
  pages: [
    {
      background: '#ffffff',
      elements: [
        {
          height: 8,
          id: 'el-title',
          locked: false,
          name: '标题',
          opacity: 1,
          props: {
            autoHeight: false,
            background: 'transparent',
            color: '#111111',
            fontFamily: 'Microsoft YaHei',
            fontSize: 13,
            fontStyle: 'normal',
            fontWeight: '600',
            letterSpacing: 0,
            lineHeight: 1.4,
            padding: 0,
            text: '订单标签',
            textAlign: 'left',
            textDecoration: 'none',
            verticalAlign: 'top',
          },
          rotation: 0,
          type: 'text',
          visible: true,
          width: 70,
          x: 6,
          y: 5,
        },
        {
          height: 8,
          id: 'el-order',
          locked: false,
          name: '订单号',
          opacity: 1,
          props: {
            autoHeight: false,
            background: 'transparent',
            color: '#111111',
            fontFamily: 'Microsoft YaHei',
            fontSize: 10,
            fontStyle: 'normal',
            fontWeight: '400',
            letterSpacing: 0,
            lineHeight: 1.4,
            padding: 0,
            text: '订单号：{{ orderNo }}',
            textAlign: 'left',
            textDecoration: 'none',
            verticalAlign: 'top',
          },
          rotation: 0,
          type: 'text',
          visible: true,
          width: 78,
          x: 6,
          y: 17,
        },
        {
          height: 8,
          id: 'el-receiver',
          locked: false,
          name: '收件人',
          opacity: 1,
          props: {
            autoHeight: false,
            background: 'transparent',
            color: '#111111',
            fontFamily: 'Microsoft YaHei',
            fontSize: 10,
            fontStyle: 'normal',
            fontWeight: '400',
            letterSpacing: 0,
            lineHeight: 1.4,
            padding: 0,
            text: '收件人：{{ receiver }}',
            textAlign: 'left',
            textDecoration: 'none',
            verticalAlign: 'top',
          },
          rotation: 0,
          type: 'text',
          visible: true,
          width: 78,
          x: 6,
          y: 27,
        },
        {
          height: 8,
          id: 'el-product',
          locked: false,
          name: '商品',
          opacity: 1,
          props: {
            autoHeight: false,
            background: 'transparent',
            color: '#111111',
            fontFamily: 'Microsoft YaHei',
            fontSize: 10,
            fontStyle: 'normal',
            fontWeight: '400',
            letterSpacing: 0,
            lineHeight: 1.4,
            padding: 0,
            text: '商品：{{ product }}',
            textAlign: 'left',
            textDecoration: 'none',
            verticalAlign: 'top',
          },
          rotation: 0,
          type: 'text',
          visible: true,
          width: 78,
          x: 6,
          y: 37,
        },
      ],
      guides: [],
      height: 60,
      id: 'page-1',
      name: '第 1 页',
      width: 90,
    },
  ],
  version: '1.0',
}

/** 快速打印向导展示的演示数据。 */
const DEMO_DATA = {
  orderNo: 'SO-20261201-0866',
  product: 'A4 复印纸 500 张 × 5 包',
  receiver: '王小明 138****6688',
}

/** 预览任务展示的销售订单 HTML。 */
const RECEIPT_HTML = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body {
        color: #1f1f1f;
        font-family: 'Microsoft YaHei', sans-serif;
        margin: 0;
        padding: 36px 40px;
      }
      h1 {
        font-size: 22px;
        margin: 0 0 4px;
      }
      .meta {
        color: #666;
        font-size: 12px;
        margin-bottom: 20px;
      }
      table {
        border-collapse: collapse;
        font-size: 13px;
        width: 100%;
      }
      th,
      td {
        border-bottom: 1px solid #e5e6eb;
        padding: 9px 8px;
        text-align: left;
      }
      th {
        background: #f5f6f8;
      }
      .total {
        font-size: 15px;
        font-weight: 600;
        margin-top: 16px;
        text-align: right;
      }
    </style>
  </head>
  <body>
    <h1>销售订单</h1>
    <p class="meta">订单号 SO-20261201-0866 · 下单时间 2026-12-01 12:14 · 客户：王小明</p>
    <table>
      <thead>
        <tr><th>商品</th><th>数量</th><th>单价</th><th>小计</th></tr>
      </thead>
      <tbody>
        <tr><td>A4 复印纸 500 张 × 5 包</td><td>2</td><td>¥120.00</td><td>¥240.00</td></tr>
        <tr><td>无线激光鼠标</td><td>1</td><td>¥199.00</td><td>¥199.00</td></tr>
        <tr><td>中性笔 0.5mm 黑色 × 12 支</td><td>3</td><td>¥18.00</td><td>¥54.00</td></tr>
      </tbody>
    </table>
    <p class="total">合计：¥493.00</p>
  </body>
</html>`

/** 预置的诊断日志，保证运行日志页有可展示的记录。 */
function seedLogLines(port) {
  const base = Date.now() - 40 * 60 * 1000
  const entries = [
    [0, '服务启动：桌面客户端 0.1.0'],
    [1200, `连接服务：已监听 ws://127.0.0.1:${port}/v1`],
    [2400, '配对服务：已加载已授权网页列表'],
    [3600, '打印队列：已加载任务历史'],
  ]
  return entries
    .map(([offset, message]) => {
      const time = new Date(base + offset)
      return `${time.toISOString()} ${message}`
    })
    .join('\n')
}

/** 演示任务只使用预览模式，不会直接提交系统队列。 */
async function submitPreview(window, { content, idempotencyKey, printerName }) {
  return window.evaluate((request) => window.desktop.submit(request), {
    content,
    copies: 1,
    idempotencyKey,
    input: {},
    options: { mode: 'preview' },
    printerName,
  })
}

/** 轮询示例任务并确认它进入期望的终态。 */
async function waitForJobStatus(window, id, expected) {
  await window.waitForFunction(
    async ({ id, terminal }) => {
      const jobs = await window.desktop.listJobs()
      return terminal.includes(jobs.find((job) => job.id === id)?.status)
    },
    { id, terminal: jobStatuses.filter(isTerminalStatus) },
  )
  const jobs = await window.evaluate(() => window.desktop.listJobs())
  assert.equal(jobs.find((job) => job.id === id)?.status, expected)
}

/** 通过主菜单导航到指定页面。 */
async function navigate(window, ...names) {
  const menu = window.getByRole('navigation', { name: '主菜单' })
  for (const name of names) {
    await menu.getByRole('button', { exact: true, name }).click()
  }
}

/** 截取页面视口并写入目标路径。 */
async function capture(page, path) {
  await page.mouse.move(0, 0)
  await page.waitForTimeout(400)
  await page.screenshot({ animations: 'disabled', path })
  console.log(`captured ${path}`)
}

/** 生成失败示例，再打开等待确认的预览；不会点击确认打印。 */
async function prepareDemoJobs(app, window) {
  await window.getByRole('region', { name: '最近任务' }).waitFor()
  const printers = await window.evaluate(() => window.desktop.listPrinters())
  const printer = printers.find((entry) => entry.isDefault) ?? printers[0]
  const printerName = printer?.name ?? '办公室打印机'
  for (const idempotencyKey of ['docs-invalid-pdf-1', 'docs-invalid-pdf-2']) {
    const { id } = await submitPreview(window, {
      content: {
        data: Buffer.from('Invalid demo PDF').toString('base64'),
        type: 'pdf',
      },
      idempotencyKey,
      printerName,
    })
    await waitForJobStatus(window, id, 'failed')
  }

  const { id } = await submitPreview(window, {
    content: {
      data: Buffer.from(RECEIPT_HTML).toString('base64'),
      type: 'html',
    },
    idempotencyKey: 'docs-demo-preview',
    printerName,
  })
  const preview = await waitForClientWindow(app, 'windows/print-preview.html')
  await preview.getByRole('navigation', { name: '预览分页' }).waitFor()
  return { id, preview }
}

/** 打开快速打印向导并填入截图所需的示例模板和数据。 */
async function prepareQuickPrint(window) {
  const recent = window.getByRole('region', { name: '最近任务' })
  await recent.getByRole('button', { exact: true, name: '快速打印' }).click()
  const wizard = window.getByRole('dialog', { name: '快速打印' })
  await wizard.waitFor()
  // 点击按钮会把页面滚到「最近任务」，重置滚动让背景保持页首状态。
  await window.evaluate(() => {
    for (const entry of document.querySelectorAll('body *')) {
      if (entry.scrollTop > 0) {
        entry.scrollTop = 0
      }
    }
  })
  await wizard.locator('input[type=file]').setInputFiles({
    buffer: Buffer.from(JSON.stringify(DEMO_TEMPLATE, null, 2), 'utf8'),
    mimeType: 'application/json',
    name: '订单标签.json',
  })
  await wizard.locator('#client-quick-template').waitFor()
  await wizard
    .getByRole('textbox', { name: '输入数据（JSON）' })
    .fill(JSON.stringify(DEMO_DATA, null, 2))
  return wizard
}

/** 截取快速打印的模板预览并取消，不提交打印任务。 */
async function captureTemplatePreview(app, wizard, screenshot) {
  await wizard.getByRole('button', { exact: true, name: '下一步' }).click()
  const preview = await waitForClientWindow(app, 'print-preview.html')
  await preview
    .frameLocator('iframe[srcdoc]')
    .getByText(DEMO_DATA.orderNo, { exact: false })
    .waitFor()
  await screenshot(preview, 'print-preview')
  await cancelPrintPreview(preview)
  await wizard.getByRole('button', { exact: true, name: '取消' }).click()
  await wizard.waitFor({ state: 'hidden' })
}

/** 截取已生成任务历史及其他工作区页面。 */
async function captureWorkspacePages(window, screenshot) {
  await navigate(window, '打印任务', '任务历史')
  await screenshot(window, 'jobs-history')

  await navigate(window, '打印机管理')
  await window
    .getByRole('heading', { exact: true, name: '系统打印机' })
    .waitFor()
  await screenshot(window, 'printers')

  await navigate(window, '网页配对')
  const generate = window.getByRole('button', { name: '生成配对码' }).first()
  await generate.click()
  await window.getByText(/剩余 \d+ 秒/).waitFor()
  await screenshot(window, 'pairing')

  await navigate(window, '设置')
  await window.getByRole('radiogroup', { name: '主题模式' }).waitFor()
  // 文档图片使用示例路径，不发布截图机器的用户目录。
  await window
    .getByRole('textbox', { exact: true, name: '日志目录' })
    .evaluate((input) => {
      input.value = String.raw`C:\PrintStudio\logs`
    })
  await screenshot(window, 'settings')

  await navigate(window, '运行日志')
  await window.locator('[data-search-kind="log"]').first().waitFor()
  await screenshot(window, 'logs')
}

/** 准备隔离配置并预置当天的诊断记录。 */
async function prepareCaptureProfile(data) {
  const port = await selectSmokePort()
  await prepareSmokeProfile(data, port)
  await mkdir(join(data, 'logs'), { recursive: true })
  await writeFile(
    join(data, 'logs', `client-${localLogDate(new Date())}.log`),
    `${seedLogLines(port)}\n`,
  )
}

/** 在独立用户数据目录运行截图流程，结束后清理窗口和资料。 */
async function captureDesktopDocs(previewOnly) {
  const outputDir = join(import.meta.dirname, '../../../docs/public/images')
  const data = await mkdtemp(join(tmpdir(), 'print-studio-docs-'))
  const screenshot = (page, name) =>
    capture(page, join(outputDir, `desktop-${name}.png`))
  let app
  try {
    await mkdir(outputDir, { recursive: true })
    await prepareCaptureProfile(data)
    app = await electron.launch({
      args: ['.', `--user-data-dir=${data}`, '--force-device-scale-factor=2'],
      cwd: join(import.meta.dirname, '..'),
    })
    const window = await waitForClientWindow(app, 'windows/index.html')
    window.context().setDefaultTimeout(15_000)
    window.on('dialog', (dialog) => void dialog.dismiss())

    await window.getByRole('region', { name: '最近任务' }).waitFor()
    if (!previewOnly) {
      await screenshot(window, 'overview')
    }
    const wizard = await prepareQuickPrint(window)
    if (!previewOnly) {
      await screenshot(window, 'quick-print')
    }
    await captureTemplatePreview(app, wizard, screenshot)
    if (previewOnly) {
      return
    }
    const demo = await prepareDemoJobs(app, window)
    await navigate(window, '打印任务', '进行中任务')
    await screenshot(window, 'jobs-queue')
    await cancelPrintPreview(demo.preview)
    await waitForJobStatus(window, demo.id, 'canceled')
    await captureWorkspacePages(window, screenshot)
  } finally {
    try {
      if (app) {
        await app.evaluate(({ BrowserWindow }) => {
          for (const window of BrowserWindow.getAllWindows()) {
            if (!window.isDestroyed()) window.destroy()
          }
        })
      }
    } finally {
      try {
        await app?.close()
      } finally {
        await rm(data, { force: true, recursive: true })
      }
    }
  }
}

await captureDesktopDocs(process.argv.includes('--preview-only'))
