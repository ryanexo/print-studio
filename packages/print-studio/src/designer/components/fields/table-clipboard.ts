/** 解析电子表格的纯文本剪贴板：保留空格、前导零和引号内的换行。 */
export function parseGridClipboard(text: string): string[][] {
  const rows: string[][] = []
  let atStart = true,
    quoted = false,
    row: string[] = [],
    value = ''
  const input = text.replace(/\r\n?/g, '\n')
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (quoted && ch === '"') {
      if (input[i + 1] === '"') {
        value += '"'
        i++
      } else {
        quoted = false
      }
    } else if (atStart && ch === '"') {
      quoted = true
      atStart = false
    } else if (!quoted && (ch === '\t' || ch === '\n')) {
      row.push(value)
      value = ''
      atStart = true
      if (ch === '\n') {
        rows.push(row)
        row = []
      }
    } else {
      value += ch
      atStart = false
    }
  }
  if (row.length || value || !input.endsWith('\n')) {
    row.push(value)
    rows.push(row)
  }
  return rows
}
