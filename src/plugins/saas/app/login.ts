import { watchEffect } from 'vue'

import { trans } from '@/locales/runtime'

const form = document.querySelector<HTMLFormElement>('#login-form')
const error = document.querySelector('#error')
const button = form?.querySelector('button')

if (!form || !error || !button) {
  throw new Error('Login form is incomplete')
}

watchEffect(() => {
  document.title = trans('app.saas.loginTitle')
  for (const element of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    element.textContent = trans(`app.saas.${element.dataset.i18n}`)
  }
})

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  button.disabled = true
  error.textContent = ''
  try {
    const data = Object.fromEntries(new FormData(form))
    const response = await fetch('/api/session', {
      body: JSON.stringify(data),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    })
    if (!response.ok) {
      error.textContent =
        response.status === 429
          ? trans('app.saas.loginRateLimited')
          : trans('app.saas.loginInvalid')
      return
    }
    window.location.replace('/')
  } catch {
    error.textContent = trans('app.saas.loginUnavailable')
  } finally {
    button.disabled = false
  }
})
