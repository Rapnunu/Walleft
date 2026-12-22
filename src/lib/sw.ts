/**
 * Registers the offline service worker and keeps the app up to date.
 * A new version takes over as soon as it is downloaded, and the page reloads
 * once no form is open, so an app left open never stays on an old version.
 */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return
  const hadController = !!navigator.serviceWorker.controller
  let reloading = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // The first install takes control without a reload; only reload on updates.
    if (!hadController || reloading) return
    reloading = true
    const reloadWhenIdle = () => {
      if (document.querySelector('[role="dialog"]')) setTimeout(reloadWhenIdle, 1500)
      else location.reload()
    }
    reloadWhenIdle()
  })
  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
      // Look for a new version whenever the app comes back to the screen.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg?.update?.().catch(() => {})
      })
    } catch {
      // Offline support is optional; the app still works without it.
    }
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}
