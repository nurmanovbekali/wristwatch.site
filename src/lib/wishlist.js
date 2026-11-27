import { useCallback, useEffect, useState } from 'react'

// Sevimli soatlar faqat mijozning o'z brauzerida (localStorage) saqlanadi — server kerak emas.
const KEY = 'ww_wishlist'
const EVT = 'ww-wishlist-change'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && UUID_RE.test(x)).slice(0, 200) : []
  } catch {
    return []
  }
}

function write(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    /* xotira to'la yoki ruxsat yo'q — jim o'tkazib yuboramiz */
  }
  window.dispatchEvent(new Event(EVT))
}

export function useWishlist() {
  const [ids, setIds] = useState(read)

  useEffect(() => {
    const sync = () => setIds(read())
    window.addEventListener(EVT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(EVT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  const toggle = useCallback((id) => {
    const cur = read()
    write(cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur])
  }, [])

  return { ids, has: (id) => ids.includes(id), toggle }
}
