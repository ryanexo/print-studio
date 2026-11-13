# 版本与迁移

## 当前文档基线

本套文档跟随仓库当前构建，当前包版本为 **0.1.0**，文档 JSON 的 `DOCUMENT_VERSION` 为 **1.0**；两者不是同一个版本号。版本依据分别为根 `package.json`、`build/lib-manifest.ts` 与 `print-studio/core` 导出的常量。源码可构建不表示同名包已经发布到 npm。

| 项目 | 当前范围 | 验证边界 |
| --- | --- | --- |
| 模块 | ESM，按 `exports` 使用公共入口 | 不提供 CommonJS 接入承诺 |
| Vue | 生成包声明 `^3.5.0` 运行时依赖 | 示例使用 Vue 3.5；宿主应确保共享兼容 Vue 实例 |
| 状态与界面依赖 | Pinia、vue-i18n、TDesign 随生成包声明安装 | 无需宿主为独立工作区安装 Pinia 插件 |
| 桌面 Chromium | 提供 Playwright 浏览器验收脚本 | 具体通过状态以当前执行结果为准；系统打印需人工验收 |
| Firefox / Safari | 使用浏览器 DOM、Canvas、字体与下载能力 | 尚无自动验收，不声明最低支持版本 |
| 移动端 | 可打开文档；设计器需足够宽高 | 尚未完成触控设计与打印验收 |
| Node.js / SSR | 静态导入能力不等于服务端输出 | DOM / Canvas 输出不承诺在服务端直接运行 |
| PDF / 图片 / 字体 | 浏览器资源加载与跨域策略参与结果 | 需使用实际资源和设备验收 |

目前没有已发布历史版本对应的独立文档站，也没有经过验证的完整浏览器最低版本矩阵。后续发布时保留对应 tag 的文档与验收记录，再为可访问的历史站点增加版本选择；不生成没有对应发布产物的版本链接。

## 入口迁移对照

| 旧用法或场景 | 当前入口与操作 |
| --- | --- |
| 将设计器运行时当作纯输出实例 | 从 `print-studio/runtime` 导入 `createPrintRenderer`，按[纯输出迁移](../reference/renderer)调整 |
| Vue 页面反复创建独立工作区 | `print-studio/vue` 的 `usePrintStudio`；显式共享实例并确认上下文复用条件 |
| 非 Vue 宿主挂载界面 | `createPrintStudio()` 后调用 `studio.mount({ el })`；卸载 `unmount`，销毁 `dispose`。低阶等价入口为 `print-studio/designer` 的 `mountPrintDesigner` |
| 导入内部源码路径 | 改用包导出的根、`core`、`vue`、`designer`、`runtime` 入口 |
| 保存文档后直接修改快照 | 经 `studio.document/page/...` API 修改；加载后重新查询句柄 |
| 设计器注册了自定义元素，输出端未注册 | 在加载文档前，两侧注册同一份纯元素定义 |

迁移前导出 JSON 备份，保留数据绑定样例；迁移后验证加载、编辑、保存恢复、HTML、PDF 与预览清理。元素自身属性演进通过 `normalizeProps` 保持幂等，不能假设包版本更新会自动迁移所有业务类型。

## 输出资源准备变更

输出方法的主要参数顺序保持不变，新增 `rendering.fonts` 字体源配置及 `execution.timeoutMs`。升级时将手动等待 `document.fonts.ready` 的输出流程改为直接等待输出 API；业务字体需通过 `rendering.fonts` 或可读取的 `@font-face` 提供，自定义文本元素补充 `getResources`，见[资源契约](../reference/plugins#自定义元素的字体资源)。

字体会在测量和分页前加载，因此实际字体尺寸可能改变旧输出的换行和页数。字体失败会拒绝输出；默认 60000ms 的资源任务超时覆盖准备与渲染，预览和打印还包含 iframe 等待，原先仅将 `timeoutMs` 当作页面装载超时的调用需要重新评估预算。对慢速资源可显式增大该值，不能仅调整 `workerTimeoutMs`。验证普通及旋转文本、表格、远程字体与图片的失败、取消和销毁清理。

## 发布时维护

每次发布核对包版本、导出入口、运行时依赖、文档 JSON 版本和实验能力，运行 `pnpm build` 与 `pnpm docs:test`，记录操作系统及浏览器版本。新增历史文档站后，版本入口必须指向实际可访问产物；尚无验证的浏览器和设备保留“未验收”。
