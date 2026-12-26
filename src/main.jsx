// First: it replaces localStorage before any module reads it.
import './data/storagePrefix'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { requestPersistentStorage } from './utils/appStorage'
// Statically, not with import() inside boot(). Importing these dynamically made
// them initialise AFTER App's own static graph had begun, which changed module
// evaluation order enough to surface a cycle: the page died with "Cannot access
// 'N' before initialization" and rendered nothing. The app imports both of these
// from everywhere already, so importing them here adds no edge to the graph.
import { repository } from './data/repository'
import { bindSharedSettings } from './data/settingsBinding'
import { watchBackups } from './utils/backup'

// Ask before the app writes anything: every board and every evaluation lives
// in localStorage, which a browser is otherwise free to evict under disk
// pressure. See appStorage.js — best effort, never blocks startup.
requestPersistentStorage()

/**
 * The store starts itself: a local one is filled from its snapshot, a shared one
 * opens a session. What it returns a promise for is waited for, because a view
 * mounted over a store not yet filled sees an empty one.
 *
 * Never allowed to stop the app coming up.
 */
async function boot() {
  try {
    const result = await repository.start()
    watchBackups()
    if (result?.hydrated) {
      console.info(`Loaded the shipped ${result.season?.year ?? ''} data: ${result.documents} documents.`)
      // The repository caches per collection, and hydration wrote underneath it.
      repository.invalidate()
    }
  } catch (err) {
    console.warn('Could not load the shipped data; starting empty.', err?.message ?? err)
  }

  // Settings that are there at once are in the first screen; a store that takes
  // longer is not waited for.
  const settings = bindSharedSettings().catch(err => console.warn('Could not read the settings.', err?.message ?? err))
  await Promise.race([settings, new Promise(done => setTimeout(done, 0))])

  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )
}

boot()
