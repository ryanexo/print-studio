import { createApp } from './app'

const port = Number(process.env.PORT ?? 3001)
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('PORT 必须是有效端口号')

createApp().listen(port, 'localhost', () => {
  console.log(`Example API listening on http://localhost:${port}`)
})
