import { useCallback, useEffect, useState } from 'react'
import { aggregateLines } from './cartMath'

// Savat faqat mijozning brauzerida (localStorage) saqlanadi. Narxlar buyurtma paytida serverda qayta hisoblanadi.
const KEY = 'ww_cart'
const EVT = 'ww-cart-change'
const MAX_LINES = 10
const MAX_QTY = 10
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    if (!Array.isArray(v)) return []
    // Takroriy qatorlar birlashtiriladi, son 1..MAX_QTY ga keltiriladi (buzilgan/qo'lda o'zgartirilgan localStorage ham xavfsiz)
    return aggregateLines(v.filter((x) => x && typeof x.id === 'string' && UUID_RE.test(x.id)))
  } catch {
    return []
  }
}

function write(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVT))
}

export function useCart() {
  const [lines, setLines] = useState(read)

  useEffect(() => {
    const sync = () => setLines(read())
    window.addEventListener(EVT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(EVT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  const add = useCallback((id) => {
    const cur = read()
    const found = cur.find((l) => l.id === id)
    if (found) found.qty = Math.min(MAX_QTY, found.qty + 1)
    else if (cur.length < MAX_LINES) cur.unshift({ id, qty: 1 })
    write(cur)
  }, [])

  const setQty = useCallback((id, qty) => {
    const q = Math.min(MAX_QTY, Math.max(1, Number(qty) || 1))
    write(read().map((l) => (l.id === id ? { ...l, qty: q } : l)))
  }, [])

  const remove = useCallback((id) => write(read().filter((l) => l.id !== id)), [])
  const clear = useCallback(() => write([]), [])

  return {
    lines,
    count: lines.reduce((n, l) => n + l.qty, 0),
    has: (id) => lines.some((l) => l.id === id),
    add,
    setQty,
    remove,
    clear,
    MAX_QTY,
  }
}
