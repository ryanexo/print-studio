```bash
pnpm add @printstack/print-studio
```

在支持 TypeScript 的浏览器项目中，使用下面两个文件（以 Vite 项目根目录为例）。不需要后端、Bridge 或 Desktop。

::: code-group

<<< @/getting-started/snippets/index.html [index.html]

<<< @/getting-started/snippets/main.ts [main.ts]

:::

运行项目的开发命令（Vite 项目通常是 `pnpm dev`）。看到「订单样张」后，点页面上的「预览订单」，应显示 `SO-1001`；打开设计器的「数据预览」，画布使用的是示例值 `SO-1000`。点「浏览器打印」应打开打印对话框，可取消，不需要实际出纸。修改模板后选「文件 → 保存模板」，刷新页面可验证模板已保存到当前浏览器。
