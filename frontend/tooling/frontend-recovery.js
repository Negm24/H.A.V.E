const statusUrl = document.currentScript.dataset.status
const retry = document.querySelector('.have-error-action')
let inFlight = false

async function checkAvailability() {
  if (inFlight || document.hidden || !retry) return
  inFlight = true
  try {
    const response = await fetch(statusUrl, { credentials: 'omit', signal: AbortSignal.timeout(4000) })
    if (response.ok && response.headers.get('X-Have-App-Status') === '1' && (await response.json()).mode === 'live') {
      location.replace(retry.href)
    }
  } catch { /* The link remains usable during an interrupted connection. */ }
  finally { inFlight = false }
}

setInterval(checkAvailability, 15_000 + Math.round(Math.random() * 5000))
document.addEventListener('visibilitychange', checkAvailability)
window.addEventListener('online', checkAvailability)
