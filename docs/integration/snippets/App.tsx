import { useEffect, useRef, useState } from 'react'
import {
  actionKeys,
  actions,
  errorMessage,
  mountOrderPrinting,
} from './order-printing'

export default function App() {
  const container = useRef<HTMLDivElement>(null)
  const [printing, setPrinting] =
    useState<Awaited<ReturnType<typeof mountOrderPrinting>>>()
  const [status, setStatus] = useState('正在加载模板…')

  useEffect(() => {
    const el = container.current
    if (!el) return
    const controller = new AbortController()
    const { signal } = controller
    const report = (message: string) => {
      if (!signal.aborted) setStatus(message)
    }
    void mountOrderPrinting(el, signal, report)
      .then((output) => {
        if (!signal.aborted) setPrinting(output)
      })
      .catch((error: unknown) => report(errorMessage(error)))
    return () => controller.abort()
  }, [])

  return (
    <>
      <h1>生产订单打印</h1>
      {actionKeys.map((action) => (
        <button
          key={action}
          type="button"
          disabled={!printing}
          onClick={() => void printing?.run(action)}
        >
          {actions[action]}
        </button>
      ))}
      <p role="status">{status}</p>
      <div ref={container} style={{ height: '80vh' }} />
    </>
  )
}
