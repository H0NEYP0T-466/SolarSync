import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
const { default: App } = await (import.meta.env.MODE !== 'presentation' &&
new URLSearchParams(location.search).has('live')
  ? import('./LiveApp')
  : import('./App'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
