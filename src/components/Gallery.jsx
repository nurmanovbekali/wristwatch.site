import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { useLang } from '../i18n/index.jsx'
import { altFor } from '../lib/gallery'
import SafeImage from './SafeImage.jsx'

const MAX_ZOOM = 3

// Mahsulot rasmlari galereyasi: soat TO'LIQ ko'rinadi (object-contain), chapga/o'ngga surish, strelkalar, adaptiv kichik rasmlar,
// to'liq ekran ko'rish (lightbox) va kattalashtirish (zoom). Har bir rasmning alt matni: "Nom — 2 / 5".
export default function Gallery({ images = [], alt = '' }) {
  const { t } = useLang()
  const [index, setIndex] = useState(0)
  const [open, setOpen] = useState(false)
  const touch = useRef(null)
  const key = images.join('|')
  const list = images.length ? images : ['']
  const current = Math.min(index, list.length - 1)
  const altOf = (i) => altFor(alt, i, list.length)

  useEffect(() => setIndex(0), [key])

  const go = useCallback((delta) => setIndex((i) => (i + delta + list.length) % list.length), [list.length])

  function onTouchStart(e) {
    touch.current = e.touches[0].clientX
  }
  function onTouchEnd(e) {
    if (touch.current === null || list.length < 2) return
    const dx = e.changedTouches[0].clientX - touch.current
    touch.current = null
    if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
  }

  return (
    <div className="md:sticky md:top-28">
      <div
        className="relative aspect-square overflow-hidden rounded-3xl bg-paper"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <motion.button
          type="button"
          key={`${key}:${current}`}
          onClick={() => list[current] && setOpen(true)}
          aria-label={`${t('product.fullscreen')}: ${altOf(current)}`}
          title={t('product.zoom_hint')}
          className="block h-full w-full cursor-zoom-in p-2 sm:p-4"
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          <SafeImage src={list[current]} alt={altOf(current)} eager className="h-full w-full object-contain" />
        </motion.button>

        {list.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label={t('product.prev')}
              className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-ivory/85 text-ink shadow-md backdrop-blur transition-colors hover:bg-ivory"
            >
              ←
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label={t('product.next')}
              className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-ivory/85 text-ink shadow-md backdrop-blur transition-colors hover:bg-ivory"
            >
              →
            </button>
            <span className="absolute bottom-3 right-3 rounded-full bg-ink/70 px-3 py-1 text-xs text-ivory">
              {current + 1} / {list.length}
            </span>
          </>
        )}
      </div>

      {list.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {list.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={t('product.photo_n', { n: i + 1 })}
              aria-current={i === current}
              className={`h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl border-2 bg-paper transition-colors sm:h-[72px] sm:w-[72px] lg:h-20 lg:w-20 ${
                i === current ? 'border-gold' : 'border-transparent opacity-70 hover:opacity-100'
              }`}
            >
              <SafeImage src={src} alt={altOf(i)} className="h-full w-full object-contain" />
            </button>
          ))}
        </div>
      )}

      {open && list[current] && <Lightbox list={list} index={current} altOf={altOf} go={go} onClose={() => setOpen(false)} />}
    </div>
  )
}

// To'liq ekran: Esc — yopish, ← → — almashtirish, +/− yoki g'ildirak — zoom, zoomda sudrab surish, ikki marta bosish — zoom almashtirish.
function Lightbox({ list, index, altOf, go, onClose }) {
  const { t } = useLang()
  const [zoom, setZoom] = useState(1)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const drag = useRef(null)
  const closeRef = useRef(null)

  const setZ = useCallback((z) => {
    const v = Math.min(MAX_ZOOM, Math.max(1, z))
    setZoom(v)
    if (v === 1) setPos({ x: 0, y: 0 })
  }, [])

  // Rasm almashganda zoom tiklanadi
  useEffect(() => {
    setZoom(1)
    setPos({ x: 0, y: 0 })
  }, [index])

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft' && list.length > 1) go(-1)
      else if (e.key === 'ArrowRight' && list.length > 1) go(1)
      else if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(MAX_ZOOM, +(z + 0.5).toFixed(2)))
      else if (e.key === '-') setZ(zoom - 0.5)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [go, list.length, onClose, setZ, zoom])

  function onPointerDown(e) {
    if (zoom <= 1) return
    drag.current = { x: e.clientX - pos.x, y: e.clientY - pos.y }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  function onPointerMove(e) {
    if (!drag.current) return
    setPos({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y })
  }
  function onPointerUp() {
    drag.current = null
  }

  const btn = 'flex h-11 w-11 items-center justify-center rounded-full bg-ivory/15 text-xl text-ivory backdrop-blur transition-colors hover:bg-ivory/30'

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-ink/95" role="dialog" aria-modal="true" aria-label={altOf(index)}>
      <div className="flex items-center justify-between gap-3 p-3 sm:p-4">
        <span className="rounded-full bg-ivory/10 px-3 py-1 text-xs text-ivory">{index + 1} / {list.length}</span>
        <div className="flex items-center gap-2">
          <button type="button" className={btn} onClick={() => setZ(zoom - 0.5)} disabled={zoom <= 1} aria-label={t('product.zoom_out')}>−</button>
          <button type="button" className={btn} onClick={() => setZ(zoom + 0.5)} disabled={zoom >= MAX_ZOOM} aria-label={t('product.zoom_in')}>+</button>
          <button type="button" ref={closeRef} className={btn} onClick={onClose} aria-label={t('product.close')}>✕</button>
        </div>
      </div>

      <div
        className={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden ${zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'}`}
        style={{ touchAction: zoom > 1 ? 'none' : 'pan-y' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => setZ(zoom > 1 ? 1 : 2)}
        onWheel={(e) => setZ(zoom + (e.deltaY < 0 ? 0.25 : -0.25))}
        onClick={(e) => {
          if (e.target === e.currentTarget && zoom === 1) onClose()
        }}
      >
        <img
          src={list[index]}
          alt={altOf(index)}
          draggable={false}
          className="max-h-full max-w-full select-none object-contain"
          style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${zoom})`, transition: drag.current ? 'none' : 'transform 0.15s ease-out' }}
        />
        {list.length > 1 && (
          <>
            <button type="button" className={`${btn} absolute left-3 top-1/2 -translate-y-1/2`} onClick={() => go(-1)} aria-label={t('product.prev')}>←</button>
            <button type="button" className={`${btn} absolute right-3 top-1/2 -translate-y-1/2`} onClick={() => go(1)} aria-label={t('product.next')}>→</button>
          </>
        )}
      </div>
    </div>
  )
}
