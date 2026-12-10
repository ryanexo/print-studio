# Print Studio 桌面客户端

Print Studio 桌面客户端连接业务网页与本机打印机。它在本地启动一个打印服务，接收网页提交的模板、HTML 或 PDF，渲染、预览后送入系统打印队列；也可以直接选择模板文件发起打印。任务历史、打印配置和网页授权全部保存在本机。

[客户端下载](https://github.com/ryanexo/print-studio/releases) · [官方文档](https://print-studio-docs.github.io) · [Print Studio 设计器](../../packages/print-studio/README.md) · [Bridge SDK](../../packages/bridge/README.md) · [官方QQ群1128218276](https://qm.qq.com/q/NZeGxPpT6C)

![工作台](../../docs/public/images/desktop-overview.png)

---

## 功能一览

**本地打印**：在「工作台」点击「快速打印」，选择模板 JSON 并填入业务数据，在打印窗口确认打印机、份数和打印参数后提交；也可以把模板文件直接拖入「最近任务」区域。

![快速打印](../../docs/public/images/desktop-quick-print.png)

HTML 和 PDF 预览都在内容下方提供翻页操作；模板和 HTML 还可直接输入页码。

![快速打印的模板预览](../../docs/public/images/desktop-print-preview.png)

**打印任务**：「进行中任务」展示排队与执行中的任务，可调整顺序、暂停或取消；「任务历史」提供搜索、筛选、详情、重试和重新打印，客户端重启时按[任务阶段](#打印任务)恢复或结束未完成任务。侧栏折叠时，点击打印任务图标选择这两个页面。

![进行中任务](../../docs/public/images/desktop-jobs-queue.png)

![任务历史](../../docs/public/images/desktop-jobs-history.png)

**打印机管理**：查看系统识别的打印机和驱动报告的状态，设置客户端默认打印机，打印测试页。

![打印机管理](../../docs/public/images/desktop-printers.png)

**网页接入**：业务网页通过本地 WebSocket 连接客户端，首次配对需要确认网页来源并授权，也可以启用一次性配对码，授权可随时撤销。

![网页配对](../../docs/public/images/desktop-pairing.png)

**运行管理**：主题、系统托盘、开机自启、打印超时和诊断日志均在「设置」中调整；未保存主题偏好时跟随系统。「运行日志」支持按日期、分类和关键词查询并导出。

![设置](../../docs/public/images/desktop-settings.png)

![运行日志](../../docs/public/images/desktop-logs.png)

---

## 安装

发行包在仓库内构建：

```bash
pnpm desktop:build   # 构建依赖并生成当前平台发行包
```

Windows 安装器输出为 `apps/desktop/release/Print Studio Desktop v<版本>.exe`，默认为所有用户安装到 `C:\Program Files\PrintStudio`，安装向导支持更换目录；所选目录的最后一级不是 `PrintStudio` 时，安装器会在其中创建 `PrintStudio` 子目录。`pnpm --filter @printstack/desktop dist:portable` 可生成 Windows 单文件便携版。客户端数据保存在系统用户数据目录，详见[数据与备份](#数据与备份)。

桌面客户端的 `package.json` 版本号更新并推送到 `master` 后，GitHub Actions 构建 Windows x64 安装器并发布到仓库 Releases，标签为 `desktop-v<版本>`。也可在 Actions 中手动运行 **Publish desktop release** 补发当前版本；已有 Release 不会被覆盖。

## 软件升级（离线）

支持已安装的 Windows x64 NSIS 版本。已配对网页提供完整安装包及签名清单，Desktop 不访问更新服务器。网页可先通过 `update.check` 核对签名和客户端版本，此检查不会弹出确认。收到提议后，在 Desktop 确认接收；校验成功后，Desktop 弹出安装确认，可选择「退出并安装」或「稍后」。选择「稍后」或因有未完成打印任务无法安装时，可点击标题栏连接状态旁的「更新待安装」重新打开安装确认，也可从「设置 → 关于 → 软件升级」进入。退出客户端会丢弃未安装的暂存包。便携版和未预置升级公钥的安装版仍使用人工升级；开发版仅支持下文的验证模式。

### 准备部署包

1. 在 Windows 上，将 `apps/desktop/package.json` 的 `version` 改为尚未发布的三段稳定版本。使用专用于发布的 Ed25519 密钥，从仓库根目录运行：

   ```sh
   pnpm desktop:publish-update --private-key "C:/keys/desktop-update" --destination "D:/site/public/desktop"
   ```

   命令从 Ed25519 私钥派生构建公钥，打包 Windows x64 NSIS 完整安装器，再用私钥签发 `.exe.update.json`。私钥支持 PKCS#8 PEM 或未加密的 OpenSSH 格式；同名 `.pub` 存在时会核对密钥，也可用 `--public-key <OpenSSH 公钥路径>` 显式指定。后续版本必须复用同一对密钥；首次需要手动安装内置该公钥的版本。

2. 命令先将版本化的 `.exe` 和 `.exe.update.json` 放入目标目录，再更新固定入口 `update.json`。它不覆盖同版本产物；已有入口时，新版本必须更高且使用同一签名密钥。目标目录不允许并行发布。若进程被强制终止，确认没有发布进程后再移除残留的 `.update-publish.lock`。命令不执行网站部署；如果逐文件上传，先确保新版 EXE 可访问，再替换 `update.json`。不要把签名私钥交给 Web 或 Desktop。

只构建安装包时，使用 `pnpm desktop:build --public-key "C:/path/to/update.pub"`。`--public-key` 接受文件路径或 `--public-key="<公钥内容>"`，支持 OpenSSH 公钥、SPKI PEM 和 SPKI DER Base64 文本。省略参数时使用 `PRINT_STUDIO_UPDATE_PUBLIC_KEY`；未配置或显式传 `--public-key=` 时不内置公钥。单独签发已有安装包可使用 `node apps/desktop/scripts/sign-update.mjs <安装器路径> <私钥路径>`，并将 `PRINT_STUDIO_UPDATE_PUBLIC_KEY` 设为与安装包内置公钥匹配的 SPKI DER Base64 文本。

现有桌面发布工作流可以生成清单：设置仓库变量 `PRINT_STUDIO_UPDATE_PUBLIC_KEY`（SPKI DER Base64）和仓库密钥 `PRINT_STUDIO_UPDATE_PRIVATE_KEY`（Ed25519 PEM），稳定版发布时会附带 `.exe.update.json`。两者不匹配则停止发布；未设置公钥时仍发布手动安装包。配置仓库发布不影响已安装客户端的离线运行。

### 开发验证

在 `pnpm desktop:dev` 启动前同时设置 `PRINT_STUDIO_E2E_UPDATE_VERSION`（如 `1.0.0`）和 `PRINT_STUDIO_E2E_UPDATE_PUBLIC_KEY`（测试 Ed25519 公钥的 SPKI DER Base64）。版本号用于升级比较和网页的版本检查响应，不改变客户端显示版本。用对应测试私钥签名的包可通过 example 的「客户端离线升级」验证配对、确认接收和验签到暂存；开发版的「软件升级」仅展示校验结果并允许放弃暂存包，不提供安装操作。正式打包版本忽略这两个变量。

自动化验证：先运行 `pnpm bridge:build` 和 `pnpm --filter @printstack/desktop build:app`，再运行 `pnpm --filter @printstack/desktop e2e desktop-update.e2e.ts`。测试自动生成签名密钥，使用隔离的客户端配置，不执行安装。实际安装验收请在隔离的 Windows x64 环境中安装较低版本，再通过同一公钥签名的较高版本完成升级，重启后在「关于」核对版本。

## 快速开始

### 运行开发版

开发环境需要 Node.js 24 和 `pnpm@12.6.0`。在仓库根目录运行：

```bash
pnpm install
pnpm desktop
```

客户端启动后即可打印本地模板，或供业务网页连接。开发模式下，主窗口及对话框的 Vue 组件和样式支持热更新；修改主进程、preload、打印渲染或工作区依赖包后，需重新运行开发命令。

### 打印本地模板

1. 在「打印机管理」确认系统打印机，必要时设置客户端默认打印机。
2. 在「工作台 → 最近任务」点击「快速打印」，选择模板 JSON 文件并输入数据 JSON 对象；没有数据时输入 `{}`。
3. 点击「下一步」，在打印窗口确认预览、打印机和参数后提交。可拖动标题栏移动打印窗口。
4. 在「进行中任务」或「任务历史」查看状态和详情。

模板由 Print Studio 设计器创建。任务显示「已提交」表示系统队列已接收，不能证明已经出纸；结果未知时，请先检查系统队列和设备，再决定是否重试。

### 连接业务网页

1. 保持客户端运行，默认服务地址为 `ws://127.0.0.1:17890/v1`，可在「设置 → 连接设置」修改。
2. 网页使用 `@printstack/bridge` 连接客户端。网页发起授权时，客户端会显示工作区供操作员核对网页来源并确认。如果授权对话框无法显示，本次请求会被拒绝；请从网页重试。Windows 不允许切换焦点时，工作区会短暂置顶。启用配对码后，先在客户端生成一次性配对码，由网页提交。
3. 在「网页配对」查看或撤销授权；撤销后网页需要重新配对。

集成方可在授权前调用 `client.getDesktopInfo(['pairingMode'])` 选择配对界面。该查询仅返回当前配对方式（`approval` 或 `code`），不会触发授权确认，也不返回配对码。

接入代码见下方的[网页接入](#网页接入)。

## 使用说明

### 打印任务

「进行中任务」分页展示排队及执行中的任务，支持跨页选择。等待中的任务可以调整顺序、暂停或编辑打印参数；如果编辑期间任务已开始执行或状态已变化，旧草稿不能保存。需要确保有时间修改时，请先暂停任务。任务提交给系统前可以取消；已渲染的任务可预览保存的产物。

「任务历史」提供搜索、筛选、详情及执行记录。重试和重新打印会使用已保存的模板及数据创建新任务，原记录仍会保留。打印内容过期后，记录仍可查看，但不能再基于该内容重印。

客户端重启后会恢复排队和渲染中的任务；等待预览确认的任务会取消，中断提交的任务标记为结果未知，不会自动重打。默认保留最近 30 天、最多 10,000 条终态记录；仍保留的记录最多可使用 90 天内的打印内容。

### 连接与授权

默认使用本机回环地址。端口被占用时，可在「设置 → 连接设置」更换端口，或释放端口后重新连接。编辑时无效的地址或端口会在对应字段旁提示，修正后才能测试或确认。更改监听地址或端口后，网页也需要使用相同的 WebSocket 地址。

HTTP 和 HTTPS 网页均可申请配对，无需手动添加网页来源。业务网页建议使用 HTTPS。首次配对仍须人工授权，配对码模式还须提供有效配对码。只批准认识的网页来源；已授权的来源可在连接页撤销。

监听非本机地址前必须启用 TLS，证书需要覆盖浏览器使用的连接地址。在「设置 → 连接设置 → TLS 加密」可选择现有证书，或点击「生成证书」一并配置服务端证书和私钥。生成的证书覆盖 `localhost`、回环地址、当前监听地址和生成时的本机网卡 IP，有效期约一年。更改连接配置会重启服务并断开现有连接；生成证书不会改变 TLS 开关。

生成后会打开「证书信任指南」，也可点击「TLS 证书路径」旁的问号重新打开。用「打开根证书」或「打开证书所在文件夹」找到 `print-studio-root.crt`，按指南在每台发起网页连接的设备上导入它。不要传输服务端私钥；如果 TLS 尚未启用，导入后回到客户端启用 TLS，再刷新网页并重新连接。

检测到客户端生成的证书后，「生成证书」会换成「删除生成的证书」。删除会清理客户端生成的证书和私钥（包括未使用的旧文件），不会删除自备证书或修改信任库。若非本机监听使用生成文件，须先改为本机监听。删除正在使用的生成文件会清空 TLS 配置、停用 TLS 并重启监听；仅清理未使用的文件不会重启监听。删除后可重新生成并信任新根证书；请在曾导入的设备上手动移除不再使用的旧根证书。

授权允许该网页来源枚举打印机和提交任务；网页提供的账号仅用于提示，不验证网页的登录身份。网页默认将凭据保存在该来源的 `localStorage`，客户端保存凭据摘要。业务系统应自行控制页面访问并防范脚本注入。

### 设置与日志

「设置 → 常规」默认启用系统托盘，关闭窗口时默认询问。按钮依次为「取消」「最小化到托盘」「关闭窗口」；未启用托盘时不显示中间选项。勾选「不再询问」后选择「最小化到托盘」或「关闭窗口」，会将关闭行为设为「直接关闭」，并分别启用或停用系统托盘图标；取消不会保存设置。直接关闭时，启用托盘则隐藏窗口，否则退出；可在「设置 → 常规」恢复询问。主动退出不受关闭行为设置影响。开机自启适用于 Windows 和 macOS 的打包版本；移动或重命名 Windows 便携版前，先关闭开机自启。移动完成后可重新开启。

「设置 → 打印设置」的单任务页数上限默认 2000 页，可修改为正整数，无需重启。快速打印和网页任务共用此上限，按自动分页或直接打印内容的总页数检查，不受打印页码范围影响。超限时会显示页数和上限。渲染超时默认 60 秒，提交超时默认 30 秒；渲染警告默认记录并继续打印。

「运行日志」支持按日期、分类（应用、服务、连接、配对、打印）和关键词查询及导出，条目带级别标签。日志页显示所选日期的文件大小和当前目录内受管理日志文件的合计大小。每次最多加载当日最近 20 MiB 的完整记录；超过时，搜索和导出仅针对已加载记录，更早的记录可在日志目录查看。诊断日志默认保存在用户数据目录的 `logs` 下，按本地日期保存；新写入按 32 MiB 轮转，每天保留当前和上一分卷。日志包括 WebSocket 接入、协议握手、公开信息查询、认证、配对与拒绝结果；相关记录可查看网页来源、会话 ID、协议错误码和协商扩展等技术字段，不记录配对码、认证令牌或请求正文。高频连接事件可能被限频。网页发起的探测只在桌面留下实际收到的连接与握手记录，不代表网页侧已经判定探测成功。写入失败时「设置 → 常规」会显示警告。关闭「记录日志」时不可调整保留时间；自定义天数须输入 1–3650 的整数。

「设置 → 任务」可将任务历史保留时间设为 7 天、30 天或自定义天数，也可按结束时间手动清理（过去 1 小时、24 小时、7 天、30 天，或全部时间）。清理移除已结束任务的历史、执行记录和产物，保留防止同一提交被重复打印的去重记录，不影响未结束的任务。

「设置 → 重置」会清除客户端任务历史、设置、网页授权、诊断日志和客户端生成的 TLS 文件，不会删除已导出的文件、客户端资料目录外的证书文件或系统信任库中的证书。请先完成或取消所有未结束的任务，再完整输入「重置所有数据」确认。默认清理完成后退出，不会重建数据库；勾选「重置后重新启动」才会立即按默认设置初始化。

## 数据与备份

| 内容                   | 存储位置            |
| ---------------------- | ------------------- |
| 客户端设置和连接配置   | `settings.sqlite`   |
| 网页授权记录           | `trust.sqlite`      |
| 任务、执行记录和事件   | `print-jobs.sqlite` |
| 任务内容快照及渲染产物 | `artifacts/`        |
| 客户端生成的 TLS 文件  | `tls/`              |

所有版本（含 Windows 便携版）均将数据库和任务产物保存在 Electron 用户数据目录（`userData`）。数据库不存在时自动创建；任务数据库未加密。

升级或迁移前请退出客户端并备份这三个数据库和 `artifacts/`；使用客户端生成的 TLS 证书时，同时备份 `tls/` 并妥善保管私钥。首次启动 Windows 便携版时，如果用户数据目录没有客户端数据库或任务产物，则复制启动器旁的旧资料，不修改原件；已有数据则不覆盖、不合并。重置仅清理当前资料，不删除旧资料，也不会再次导入。安装版不会自动查找便携版启动器旁的数据。首次创建设置库时会从用户数据目录导入已有的 `preferences.json` 和 `connection.json`。旧连接设置中的手动网页来源列表不再生效，其他连接设置保留。

## 网页接入

网页通过 `@printstack/bridge` 与运行中的桌面客户端通信。SDK 负责连接、配对、认证和请求编码；打印由桌面客户端执行。以下示例使用 TypeScript，适用于浏览器页面。

```bash
pnpm add @printstack/bridge
```

先按[桌面打印桥接教程](https://print-studio-docs.github.io/output/desktop-bridge)创建 `print-client.ts` 并在用户主动操作时完成配对，然后提交第一单 HTML 打印：

```ts
import { client } from './print-client'

// 已完成配对后，页面刷新可使用 connect() 静默恢复。
if ((await client.connect()) !== 'ready') throw new Error('请先授权桌面客户端')
const job = await client.printHTML('<h1>订单示例</h1><p>打印内容</p>')
const result = await client.jobs.wait(job.id, { timeoutMs: 60_000 })
console.log('打印任务状态', result.status, result.error)
```

提交模板、HTML 或 PDF 分别使用 `client.print({ document, input })`、`client.printHTML(html)` 和 `client.printPDF(pdf)`，均可指定 `copies`、`printerId` 与 `options`（纸张、方向、单双面、灰度、页码范围、缩放，以及 `preview` / `silent` 模式）。连接和业务方法只复用已有凭据；只有显式调用 `client.pair()` 或 `client.pair(code)` 会申请新授权。`printHTML()` 返回已接收的任务快照，`jobs.wait()` 等待终态；二者均不保证实际出纸，等待超时也不会取消任务。Windows 不允许切换焦点时，打印预览或打印机选择窗口会短暂置顶。静默打印不显示预览；未指定打印机且配置的目标不可用时，桌面端仍会要求选择设备。页面不再使用客户端时调用 `client.dispose()`。

配对码 120 秒内有效，使用一次后失效；桌面拒绝授权或撤销授权后需要重新授权，启用配对码模式时还需输入有效的配对码。提交过程中撤销授权可能使本次提交结果未知，重新配对后不能仅凭旧幂等键判断可以安全重试，应先确认桌面任务记录或业务状态。打印模板由 Print Studio 设计器创建，设计器也可以通过 `createPrintPlugin` 直接注册桌面打印目标，见 [Bridge SDK 的 Print Studio 集成](../../packages/bridge/README.md)。

详细 API（打印机与任务查询、幂等重试、错误码、自定义存储与传输）见 [Bridge SDK](../../packages/bridge/README.md) 与[桌面桥接 API](https://print-studio-docs.github.io/api/bridge)；自行实现客户端时参照 [Print Protocol v1](../../packages/protocol/docs/protocol.md)。

---

## 开发与验证

以下命令均在仓库根目录执行：

| 命令 | 用途 |
| --- | --- |
| `pnpm desktop` 或 `pnpm desktop:dev` | 构建依赖和客户端，启动开发环境 |
| `pnpm desktop:build [--public-key <路径或内容>]` | 构建依赖并生成当前平台发行包，可选内置升级公钥 |
| `pnpm desktop:publish-update --private-key <路径> --destination <目录>` | 构建 Windows x64 离线升级包、签发清单并写入站点静态目录 |
| `pnpm desktop:start` | 启动已构建的客户端 |
| `pnpm desktop:smoke` | 构建并执行 Electron 冒烟检查 |
| `pnpm --filter @printstack/desktop e2e` | 对已构建的客户端运行 Playwright 端到端测试，可指定测试文件 |
| `pnpm test apps/desktop/src/tests` | 运行客户端测试，可进一步指定测试文件 |
| `pnpm --filter @printstack/desktop typecheck` | 检查客户端类型 |
| `pnpm --filter @printstack/desktop dist:portable` | 生成 Windows 单文件便携版，须先构建依赖 |
| `node apps/desktop/scripts/capture-docs.mjs` | 使用已构建的客户端，在隔离数据目录重新生成本 README 截图；追加 `--preview-only` 仅重截快速打印的模板预览，不提交到系统打印队列 |

网页打印端到端测试 `web-print.e2e.ts` 使用 Bridge 浏览器构建产物，默认模拟系统打印队列接收请求。可设置 `PRINT_STUDIO_E2E_EXECUTABLE` 指定已打包的桌面客户端，或设置 `PRINT_STUDIO_E2E_PRINTER` 指定真实系统打印机（会实际向打印机提交任务）。

打印超时压测 `print-stress.e2e.ts` 使用已构建的客户端和 Bridge，覆盖大体积 HTML/PDF、页数与体积上限，以及渲染、提交超时后的恢复。设置 `PRINT_STUDIO_STRESS=1` 后，从仓库根目录执行 `pnpm --filter @printstack/desktop e2e print-stress.e2e.ts --workers 1`。测试记录各阶段耗时和任务终态；默认仅使用 Chromium 生成 PDF 或模拟系统回调，不提交到打印机。若设置 `PRINT_STUDIO_E2E_PRINTER`，负载用例会向指定设备提交多页任务，请只指定专用测试队列。

只跑三张延迟图片的用例时，在上述命令后加 `-g "waits for delayed image bodies"`。该用例分别验证网络图片被隔离会话拦截、受控图片的响应体到齐后才打印，并检查生成的 PDF 包含三张图片；不会向系统打印机提交。

多连接队列压测 `print-queue-stress.e2e.ts` 同样使用 `PRINT_STUDIO_STRESS=1`；从仓库根目录运行 `pnpm --filter @printstack/desktop e2e print-queue-stress.e2e.ts --workers 1`。用例通过 8 条已授权的 WebSocket 连接验证突发提交的 `SERVER_BUSY`、队列满载的 `QUEUE_FULL`、同键重试及按序排空，并记录队列页的长任务。使用真实队列和持久化，模拟打印机枚举与提交回调，不会向真实打印机提交。

客户端基于 Electron、Vue 3 和 TypeScript：`src/main/` 负责连接、存储、队列和系统打印，`src/preload/` 提供受限的宿主接口，`src/renderer/` 实现工作区和打印界面，`src/shared/` 保存跨进程契约。开发约束和扩展方式见 [AGENTS.md](AGENTS.md)。开发模式可打开独立的开发者工具窗口；打包后可通过环境变量 `PRINT_STUDIO_DEVELOPER=1` 启用。
