// Let the first page load finish before validating files for offline use.
if (window.isSecureContext && 'serviceWorker' in navigator) {
  window.addEventListener(
    'load',
    async () => {
      try {
        const registration = await navigator.serviceWorker.register('./sw.js', { scope: './' })
        let checkedAt = Date.now()
        document.addEventListener('visibilitychange', () => {
          if (document.hidden || !navigator.onLine || Date.now() - checkedAt < 3600000) return
          checkedAt = Date.now()
          registration.update().catch(() => {}) // An offline game can keep its last complete version.
        })
        const notify = () => window.dispatchEvent(new Event('hermatic:update-ready'))
        function watch() {
          const worker = registration.installing
          if (!worker || !registration.active) return
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed') notify()
          })
        }
        if (registration.waiting) notify()
        watch()
        registration.addEventListener('updatefound', watch)
      } catch (error) {
        console.warn('Offline installation failed', error)
      }
    },
    { once: true },
  )
}
