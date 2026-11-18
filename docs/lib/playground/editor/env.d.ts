// Playground 编辑器的 Vite 资源模块声明（?worker / ?raw）
declare module '*?worker' {
  const workerConstructor: new () => Worker
  export default workerConstructor
}

declare module '*?raw' {
  const content: string
  export default content
}

declare module 'monaco-editor/esm/vs/language/typescript/tsMode.js'
