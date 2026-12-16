import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './App'
import { player, teleport, input } from './lib/player'
import { useApp } from './project/store'
import { useTour } from './store/useTour'

// iPad/iPhone Safari ignores user-scalable=no — stop pinches from zooming the page.
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// `?debug` exposes internals in the console (and lets automated screenshot tests move the visitor).
if (new URLSearchParams(location.search).has('debug')) {
  Object.assign(window, { tour: { player, teleport, input, store: useTour, app: useApp } })
}

// Offline after the first visit (site work often has no signal). Production builds only.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
    // The first visit loads the bundle before the worker exists, so cache what this page already
    // loaded; otherwise the app would only work offline from the second visit on.
    const own = performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .filter((u) => u.startsWith(location.origin) && u.includes('/assets/'))
    caches.open('walkthrough-v2').then((c) => c.addAll(own)).catch(() => {})
  })
}
