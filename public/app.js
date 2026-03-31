// Active navigation highlighting
document.addEventListener('DOMContentLoaded', () => {
  const path = window.location.pathname.replace(/\/$/, '') || '/'
  const pageMap = { '/': 'dashboard', '/index.html': 'dashboard', '/log.html': 'log', '/plan.html': 'plan', '/settings.html': 'settings' }
  const current = pageMap[path] || 'dashboard'
  document.querySelectorAll('[data-page]').forEach(el => {
    if (el.dataset.page === current) el.classList.add('active')
  })
})

// API helpers
const api = {
  async get(path) {
    const res = await fetch(path)
    if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`)
    return res.json()
  },
  async post(path, body) {
    const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    if (!res.ok) { const err = await res.json().catch(() => ({ error: res.statusText })); throw new Error(err.error || res.statusText) }
    return res.json()
  },
  async put(path, body) {
    const res = await fetch(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    if (!res.ok) { const err = await res.json().catch(() => ({ error: res.statusText })); throw new Error(err.error || res.statusText) }
    return res.json()
  },
  async delete(path) {
    const res = await fetch(path, { method: 'DELETE' })
    if (!res.ok) throw new Error(`DELETE ${path} failed: ${res.status}`)
    return res.status === 204 ? null : res.json()
  },
  async upload(path, formData) {
    const res = await fetch(path, { method: 'POST', body: formData })
    if (!res.ok) { const err = await res.json().catch(() => ({ error: res.statusText })); throw new Error(err.error || res.statusText) }
    return res.json()
  },
}

// Formatters
function formatDate(dateStr) {
  if (!dateStr) return '—'
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function formatDuration(min) {
  if (!min) return '—'
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

function formatDistance(km) {
  return km != null ? km.toFixed(1) + ' km' : '—'
}

function typeBadge(type) {
  const map = { run: ['type-run', '▶ Run'], bike: ['type-bike', '◈ Bike'], swim: ['type-swim', '~ Swim'], other: ['type-other', '· Other'] }
  const [cls, label] = map[type] || map.other
  return `<span class="type-badge ${cls}">${label}</span>`
}

function statusBadge(status) {
  const map = { 'on-track': ['status-on', '✓ on track'], 'behind': ['status-behind', '✗ behind'], 'ahead': ['status-ahead', '↑ ahead'], 'pending': ['status-pending', 'pending'] }
  const [cls, label] = map[status] || map.pending
  return `<span class="status-badge ${cls}">${label}</span>`
}

function intensityPill(intensity) {
  const map = { easy: 'int-easy', moderate: 'int-moderate', hard: 'int-hard' }
  return `<span class="intensity-pill ${map[intensity] || ''}">${intensity}</span>`
}
