import { useEffect } from 'react'
import { useLang } from '../i18n/index.jsx'

const SITE = 'WristWatch.uz'

function setMeta(attr, key, value) {
  if (!value) return
  let el = document.head.querySelector(`meta[${attr}="${key}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', value)
}

/**
 * Sahifa sarlavhasi va tavsifini o'rnatadi (brauzer yorlig'i, Google, ulashilgan havola uchun).
 * `jsonLd` berilsa — Google uchun tuzilgan ma'lumot (mahsulot, narx, mavjudligi) qo'shiladi.
 */
export function usePageMeta({ title, description, image, jsonLd, noindex = false } = {}) {
  const { lang } = useLang()
  const ld = jsonLd ? JSON.stringify(jsonLd) : ''

  useEffect(() => {
    document.title = title ? `${title} — ${SITE}` : `${SITE} — Time. Style. You.`
    setMeta('name', 'description', description)
    setMeta('property', 'og:title', title ? `${title} — ${SITE}` : null)
    setMeta('property', 'og:description', description)
    if (image) setMeta('property', 'og:image', image)

    // Shaxsiy sahifalar (masalan /track) qidiruv tizimlariga ko'rsatilmaydi
    let robots
    if (noindex) {
      robots = document.createElement('meta')
      robots.setAttribute('name', 'robots')
      robots.setAttribute('content', 'noindex, nofollow')
      document.head.appendChild(robots)
    }

    let script
    if (ld) {
      script = document.createElement('script')
      script.type = 'application/ld+json'
      script.text = ld
      document.head.appendChild(script)
    }
    return () => {
      if (script) script.remove()
      if (robots) robots.remove()
    }
  }, [title, description, image, ld, lang, noindex])
}

/** Kategoriya nomini tanlangan tilda qaytaradi (tarjima yo'q bo'lsa — asl nomi). */
export function categoryLabel(t, category) {
  if (!category) return ''
  const key = `categories.${String(category).toLowerCase()}`
  const v = t(key)
  return v === key ? category : v
}
