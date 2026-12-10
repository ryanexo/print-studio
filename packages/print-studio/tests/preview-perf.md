# 浏览器预览压测

压测从当前构建的发布入口调用 `printer.preview()` 和 `studio.preview(input, { mode: 'designer' })`。不提交打印任务，也不会开启系统打印窗口。压测台不是常规 E2E；不要在同机并行跑多个重负载。首次运行需要已有 Playwright Chromium（缺失时执行 `pnpm exec playwright install chromium`）。

## 浏览器里观察

```powershell
pnpm --filter @printstack/print-studio build
pnpm --dir packages/print-studio exec vite --config tests/vite.config.ts --host 127.0.0.1 --port 5195 --strictPort
```

打开 `http://127.0.0.1:5195/tests/preview-perf.html`。在 Performance 面板开始录制，选择入口、场景和目标页数后点「开始」。产出的 `preview-perf:<入口>:<场景>:<页数>` 时间标记覆盖 HTML 生成或预览到两帧。录制一次打开，另录一次滚动、跳尾页、缩放、回首页和关闭；巨量样本建议先从 500 页开始。

## 批量与复测

```powershell
pnpm --dir packages/print-studio exec node tests/preview-perf.mjs --cases 'table:printer:500,codes:designer:1000,images-unique:designer:2000'
pnpm --dir packages/print-studio exec node tests/preview-perf.mjs --cases 'table:html:500' --cpu-profile
```

- 用法：`--cases '场景:入口:页数,...'`。入口为 `printer`、`designer` 或 `html`（只生成 HTML，用于分离 DOM/预览开销）。省略 `--cases` 会运行 500 / 1,000 / 2,000 页的主场景矩阵。
- `--repeats N` 默认 1；`--headed` 打开可见 Chromium；`--timeout 毫秒` 默认 75000。独立进程看门狗用于捕获渲染长任务导致 SDK 超时回调无法及时运行的情况。宿主剩余物理内存低于 2 GiB 时关闭当次浏览器并记录 `memory-guard`，不等同于 Chromium OOM。
- 每个病例用新的浏览器。压测逐行写入 `test-results/preview-perf/*.jsonl`（`--out` 可修改目录）。`--cpu-profile` 另外写可由 DevTools 加载的 JS CPU 采样文件；采样会影响耗时，只用于诊断。

| 场景 | 负载 |
| --- | --- |
| `table` | 一个动态绑定、跨页的大表格，30 行 × 12 列/页，带重复表头 |
| `codes` | 一个 4 × 3 的循环区块网格；每标签含 CODE128、CODE39、纠错级别 Q 的 QR、文本和底框；码值随记录变化 |
| `images-shared` | 每页两个 200 × 200 PNG 元素，复用同一 URL |
| `images-unique` | 每页两个 200 × 200 PNG 元素，URL 缓存键逐图变化，文件内容相同 |
| `images-large` | 每页两个 1420 × 940 PNG 元素，复用同一 URL |
| `light` | 单文字元素/页，用来观察纯页数和预览壳的成本 |

`loadingFrameMs` 是请求起点到第一次可检测到加载壳的动画帧；`readyMs` 是 SDK 返回时间，不计构造样本或设计器 `loadJson()`。`paintMs` 和交互计时跨两次 `requestAnimationFrame`，不是逐像素可见性的保证。`stages` 是 `toHTML` 首次上报各阶段的相对时间，`render` 首次上报在第一张纸生成之后。

窗口化预览的 `pages` 是逻辑总页数；`mountedPages`、`thumbnails` 和 `nodes` 为采样时已挂载的内容。`chars` 是首帧 HTML 长度，和 `html` 入口生成的完整 HTML 长度不是同一指标。CDP 的 `ready.nodes` 还包含其他文档和脱离节点；`heapMiB` 是 JS 堆采样，不含完整 DOM/图片/GPU 占用。关闭后执行一次显式 GC，再记录清理情况。

脚本核对逻辑页数、首尾页表格或条码内容、首屏图片、告警、首尾页可达性，以及视口和缩略图的挂载规模。全量 HTML 则核对完整页数。`invalid` 表示虽可能打开，但未通过检查。
