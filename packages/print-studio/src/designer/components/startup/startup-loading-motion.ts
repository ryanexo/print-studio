const MINIMUM_LOADING_DURATION_MS = 1200
const LOADING_FADE_DURATION_MS = 360
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

export function waitForLoadingPaint(signal: AbortSignal): Promise<void> {
  return waitForTask(signal, (finish) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const frame = requestAnimationFrame(() => {
      // Let the browser paint the stage before continuing startup.
      timer = setTimeout(finish, 0)
    })

    return () => {
      if (timer === undefined) {
        cancelAnimationFrame(frame)
      } else {
        clearTimeout(timer)
      }
    }
  })
}

export async function playLoadingExit(
  element: HTMLElement,
  startedAt: number,
  signal: AbortSignal,
): Promise<void> {
  const remaining =
    MINIMUM_LOADING_DURATION_MS - (performance.now() - startedAt)
  if (remaining > 0) {
    await waitForTask(signal, (finish) => {
      const timer = setTimeout(finish, remaining)
      return () => clearTimeout(timer)
    })
  }

  if (signal.aborted) {
    return
  }

  element.inert = true
  try {
    if (!window.matchMedia(REDUCED_MOTION_QUERY).matches) {
      await fadeOut(element, signal)
    }
  } catch (error) {
    // The bootstrap keeps the loading view available for failure and retry.
    element.inert = false
    throw error
  }
}

async function fadeOut(
  element: HTMLElement,
  signal: AbortSignal,
): Promise<void> {
  const animation = element.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: LOADING_FADE_DURATION_MS,
    easing: 'ease-in-out',
    fill: 'forwards',
  })
  signal.addEventListener('abort', cancelFade, { once: true })

  try {
    await animation.finished
    if (!signal.aborted) {
      // Preserve the last frame until the caller removes the view.
      element.style.opacity = '0'
    }
  } catch (error) {
    if (!signal.aborted) {
      throw error
    }
  } finally {
    signal.removeEventListener('abort', cancelFade)
    if (!signal.aborted) {
      cancelFade()
    }
  }

  function cancelFade(): void {
    animation.cancel()
  }
}

function waitForTask(
  signal: AbortSignal,
  schedule: (finish: () => void) => () => void,
): Promise<void> {
  if (signal.aborted) {
    return Promise.resolve()
  }

  return new Promise<void>((resolve) => {
    const cancelTask = schedule(finish)
    signal.addEventListener('abort', abort, { once: true })

    function finish(): void {
      signal.removeEventListener('abort', abort)
      resolve()
    }

    function abort(): void {
      cancelTask()
      finish()
    }
  })
}
