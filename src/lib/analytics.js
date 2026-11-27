// Ixtiyoriy, cookie'siz analitika (Plausible). Yoqish uchun Netlify env ga VITE_PLAUSIBLE_DOMAIN=saytingiz.uz yozing.
// Sozlanmagan bo'lsa hech narsa yuklanmaydi.
export function initAnalytics() {
  const domain = (import.meta.env.VITE_PLAUSIBLE_DOMAIN || '').trim()
  if (!domain || typeof document === 'undefined') return
  if (window.location.pathname.startsWith('/admin')) return
  const s = document.createElement('script')
  s.defer = true
  s.setAttribute('data-domain', domain)
  s.src = 'https://plausible.io/js/script.js'
  document.head.appendChild(s)
}
