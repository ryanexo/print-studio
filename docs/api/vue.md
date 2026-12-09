# Vue 集成接口

<ApiDoc name="@printstack/print-studio/vue" kind="module">
  面向 Vue 3 应用提供组合式函数 <code>useDesigner()</code>、可视化设计器组件 <code>&lt;PrintDesigner&gt;</code> 与应用级安装函数 <code>installDesigner()</code>；本页同时列出主入口的低阶命令式挂载 API <code>attachDesigner()</code>。
</ApiDoc>

## useDesigner()

```ts
import { useDesigner } from '@printstack/print-studio/vue'
import type {
  Designer,
  EditorContext,
  DesignerOptions,
} from '@printstack/print-studio'

interface UseDesignerOptions extends DesignerOptions {
  context?: EditorContext
}

function useDesigner(options?: UseDesignerOptions): Designer
```

<ApiParams
  label="选项"
  :rows="[
    { name: 'context', type: 'EditorContext', description: '显式复用已有编辑器上下文；省略时先查找祖先组件注入，若无则新建实例' },
    { name: '其余选项', type: 'DesignerOptions', description: '与 createDesigner() 一致；仅在新建实例时应用，复用上下文时仅应用 defaultElementType' },
  ]"
/>

- npm ESM 产物中的 `useDesigner()` 不会在宿主 Vue 作用域卸载时自动释放实例。请在宿主中注册 `onScopeDispose(() => studio.dispose())`；借用的编辑器上下文仍由原始创建方释放。

## PrintDesigner 组件

### Props

<ApiParams
  label="Props"
  :rows="[
    { name: 'studio', type: 'Designer', description: '推荐传入的业务设计器实例；不支持热切换，切换需变更组件 key' },
    { name: 'context', type: 'EditorContext', description: '低阶复用已有上下文；studio 优先级高于 context' },
    { name: 'classPrefix', type: 'string', default: &quot;'ps'&quot;, description: '当前视图自有 BEM 类名前缀（TDesign 保留 t- 前缀），挂载时确定' },
    { name: 'initialDocument', type: 'PrintDocument', description: '初始文档；具有独立 watcher，传入 studio 后推荐统一走 studio.document.load()' },
    { name: 'onSave', type: '(document: PrintDocument) => Promise<void>', description: '组件自建上下文时的保存回调；传入已有 studio 时忽略' },
    { name: 'storage', type: 'DocumentStorage | false', default: 'false', description: '组件自建上下文时的草稿策略；传入已有 studio 时忽略' },
    { name: 'defaultPreferences', type: 'DesignerPreferences', description: '组件自建上下文时未读取到有效偏好所用的默认值；复用上下文时忽略' },
    { name: 'persistPreferences / preferenceStorage', type: 'boolean / PreferenceStorage', default: 'false', description: '组件自建上下文时的偏好存储配置；传入已有 studio 时忽略' },
    { name: 'rendering / elements / parsers / resources', type: '同 DesignerOptions', description: '组件自建上下文时的渲染与扩展配置；传入已有 studio 时忽略' },
    { name: 'startup', type: 'DesignerStartupOptions', description: '控制内置加载页显示、阶段监听（onStageChange）与失败重试（onRetry）' },
    { name: 'plugins', type: 'PluginInput[]', description: '挂载初始化阶段安装的插件数组' },
    { name: 'presets', type: 'DesignerPresets', description: '预设数据源与页面模板（{ dataSources?, pageTemplates? }）' },
    { name: 'settings', type: 'Partial<DesignerSettings>', description: '画布与编辑器设置（如 previewWithData、showMargins）' },
    { name: 'ui', type: 'Partial<Record<string, boolean>>', default: '全部 true', description: '界面区域开关：menuBar / toolBar / optionsBar / panels / infoBar' },
    { name: 'zIndex', type: 'number', description: '设计器内部浮层与弹窗层级基准' },
  ]"
/>

### 事件（Emits）

| 事件名 | 回调参数 | 触发时机 |
| --- | --- | --- |
| `ready` | `context: EditorContext` | 设计器界面与内置能力初始化完成 |
| `dirty-change` | `dirty: boolean` | 文档未保存状态变更时（不回放初始值） |
| `error` | `error: unknown` | 命令、启动或组件树路径捕获异常时 |
| `dispose` | — | 视图卸载或关联实例销毁时 |

### 组件实例暴露成员（ref）

| 成员 | 签名 | 说明 |
| --- | --- | --- |
| `context` | `EditorContext` | 当前组件使用的底层上下文 |
| `getDocument()` | `() => PrintDocument` | 获取当前文档只读快照 |
| `loadDocument(document)` | `(document: PrintDocument) => void` | 加载文档对象 |
| `save()` | `() => Promise<void>` | 触发保存回调 |
| `isDirty()` | `() => boolean` | 查询当前文档是否有未保存变更 |

## 低阶挂载与辅助函数

### attachDesigner()

来自 `@printstack/print-studio`，同步返回句柄的命令式挂载入口（推荐优先使用 `studio.mount({ el })`）：

```ts
import { attachDesigner } from '@printstack/print-studio'

const container = document.getElementById('designer-root')
if (container instanceof HTMLElement) {
  const mounted = attachDesigner(container)
  try {
    await mounted.ready
    console.log('设计器已就绪，文档名：', mounted.studio.document.data.name)
  } finally {
    // 未传外部 studio 时，unmount() 会连带 dispose 自建实例
    mounted.unmount()
  }
}
```

- 同一容器重复挂载会抛出异常；在 `ready` 完成前调用 `unmount()` 会停止后续启动阶段回调并取消加载页动画。

### installDesigner() / installBuiltinCommands() / getDesignerContext()

- `installDesigner()`（`@printstack/print-studio/vue`）：在 Vue 应用层注册设计器能力；应用卸载时解除其浏览器错误监听，并在未被替换时恢复先前的 Vue 错误处理器。
- `installBuiltinCommands(ctx)`（`@printstack/print-studio`）：向自定义上下文单独安装设计器内置命令，返回卸载函数。
- `getDesignerContext(studio)`（`@printstack/print-studio`）：读取仍有效的 `Designer` 实例所关联的 `EditorContext`。
