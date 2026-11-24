/** 在内存中保存最近的客户端诊断信息。 */
export function createDiagnosticLog() {
  const entries: string[] = []
  return {
    list(): string[] {
      return [...entries].reverse()
    },
    record(message: string): void {
      entries.push(`${new Date().toISOString()} ${message}`)
      if (entries.length > 200) {
        entries.shift()
      }
    },
  }
}
