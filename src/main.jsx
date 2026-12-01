
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { loadOffline } from './offlineStore.js'

const KEY = 'continuum.workspace.v1'

async function startApp() {
  try {
    const backup = await loadOffline('currentWorkspace')

    if (backup?.state && !localStorage.getItem(KEY)) {
      localStorage.setItem(
        KEY,
        JSON.stringify(backup.state)
      )

      if (
        Array.isArray(backup.history) &&
        !localStorage.getItem(KEY + '.history')
      ) {
        localStorage.setItem(
          KEY + '.history',
          JSON.stringify(backup.history)
        )
      }

      console.log('Workspace recovered from IndexedDB')
    }
  } catch (error) {
    console.warn('IndexedDB recovery unavailable', error)
  }

  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>
  )

  // Register service worker in production only
  if (
    import.meta.env.PROD &&
    'serviceWorker' in navigator
  ) {
    navigator.serviceWorker
      .register('/sw.js')
      .then(async () => {
        await navigator.serviceWorker.ready
        console.log('Continuum offline service worker ready')
      })
      .catch(error => {
        console.error(
          'Service worker registration failed',
          error
        )
      })
  }
}

startApp()
