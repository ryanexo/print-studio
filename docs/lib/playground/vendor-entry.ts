// Playground 沙箱运行器的 vendor 聚合入口：
// 把主入口 + core + designer + runtime 打成单一 ESM bundle，
// runner.html 通过 import map 将裸导入 `print-studio` 指向该产物。
// 注意：用户代码只从 `print-studio` 裸导入，避免子路径产生重复模块实例
// （elementRegistry 等全局单例必须唯一）。
export * from 'print-studio'
export * from 'print-studio/core'
export * from 'print-studio/designer'
export * from 'print-studio/runtime'
