import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Styles that bring font files are imported here, not in index.css, where the build would lose the files.
import '@fontsource-variable/plus-jakarta-sans'
import 'katex/dist/katex.min.css'
import './index.css'
import App from './App.tsx'
import { AuthProvider } from './components/auth/AuthContext'

// After an update, a tab that was already open asks for files that no longer exist. Reload once to get the new version.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('reloaded_at') ?? 0);
  if (Date.now() - last < 30_000) return;
  event.preventDefault();
  sessionStorage.setItem('reloaded_at', String(Date.now()));
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)
