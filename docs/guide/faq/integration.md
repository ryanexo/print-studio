# 框架集成与业务接入

Vue / React / Angular 集成、保存流程与桌面打印连接的问题。

## React 项目里能用 `<PrintDesigner>` 吗？

**问题现象**：想找 React 组件入口。

**解决方案**：包未提供 React 组件；React 通过主入口 `createDesigner()` + `studio.mount({ el })` 挂载，生命周期用 `useEffect` + 清理函数管理。完整函数组件示例见[多框架接入实战](/integration/frameworks)。

**相关文档**：[多框架接入实战](/integration/frameworks)、[设计器实例 API](/api/designer)

## `useDesigner()` 的 `onSave` 或 `initialDocument` 没有生效

**问题现象**：传了创建选项但行为不符。

**可能原因**：复用了显式 `context` 或祖先注入的上下文——复用上下文时不会重新应用创建选项。

**解决方案**：把 `onSave`、`storage`、`rendering` 等配置写在**创建上下文**的位置；切换文档统一用 `studio.document.load()` / `loadJson()`。

**相关文档**：[Vue 3 组件集成](/integration/vue)

## 保存后模板没有写回

**问题现象**：点「保存模板」提示失败，或刷新后改动丢失。

**可能原因**：未配置 `onSave`（保存命令不可用或抛错）；示例后端或 `/api` 代理未启动。

**排查步骤**：

1. 看页面是否提示保存成功，再刷新确认。
2. 出现 HTTP 错误时确认后端已启动、前端代理指向正确端口。

**解决方案**：配置 `onSave` 把文档 PUT 到服务端；示例后端重启会还原初始模板，属预期行为。

**相关文档**：[嵌入设计器](/integration/print-studio)、[完整接入流程](/getting-started/workflow)

## Bridge 无法连接

**问题现象**：网页连不上桌面打印服务。

**排查步骤**：

1. 确认 Desktop 已启动。
2. 确认网页使用了正确的 WebSocket 地址。
3. 确认完成了网页授权或六位配对码流程。

**相关文档**：[桌面打印桥接](/output/desktop-bridge)、[Desktop 接入](/integration/desktop)

## 网页可以打印，桌面不能静默打印

**问题现象**：浏览器打印正常，静默打印无反应。

**说明**：网页打印只依赖浏览器；静默打印还需要 Bridge、Desktop、授权和可用打印机。

**排查步骤**：按[嵌入设计器的「验证输出链路」](/integration/print-studio#验证输出链路)逐步验证网页与桌面两条链路。

**相关文档**：[嵌入设计器](/integration/print-studio)

## 任务提交后没有出纸

**问题现象**：Desktop 显示已提交但没有纸张输出。

**说明**：`submitted` 只表示**系统打印队列已接收**，不能证明物理设备已出纸。

**排查步骤**：在 Desktop 的「进行中任务」和「任务历史」核对任务状态与目标打印机。

**相关文档**：[桌面打印桥接](/output/desktop-bridge)

## 路由切换后模板状态丢失

**问题现象**：切换路由再回来，设计器被重置。

**可能原因**：原实例随组件卸载被释放，或重新进入路由时创建了新实例。

**解决方案**：需要跨路由保活时，在业务模块（如 Pinia store）中用 `createDesigner()` 创建并自行管理 `dispose()`，再传给 `<PrintDesigner :studio="studio" />`。

**相关文档**：[Vue 3 组件集成](/integration/vue#上下文选择与共享规则)
