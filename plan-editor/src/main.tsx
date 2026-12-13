import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './App'
import { useEditor } from './editor/store'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// `?debug` exposes the store for automated tests and console poking.
if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { editor: useEditor })
