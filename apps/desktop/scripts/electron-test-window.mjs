/** 等待客户端创建指定页面的窗口。 */
export async function waitForClientWindow(app, file) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const page = app.windows().find((entry) => {
      return !entry.isClosed() && entry.url().includes(`/${file}`)
    })
    if (page) {
      return page
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`Client window was not created: ${file}`)
}
