import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useLang } from '../i18n/index.jsx'
import { BRAND } from '../lib/config'

// Doim ko'rinib turadigan "Telegramda yozing" tugmasi (mijoz savol bersa, bir bosishda yozadi).
// Mahsulot sahifasida telefon ekranida pastdagi "Buyurtma berish" paneli bilan to'qnashmasligi uchun yashiriladi.
export default function FloatingContact() {
  const { t } = useLang()
  const { pathname } = useLocation()
  const [show, setShow] = useState(false)

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 500)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const onProduct = pathname.startsWith('/product/')

  return (
    <AnimatePresence>
      {show && (
        <motion.a
          href={BRAND.telegramBot}
          target="_blank"
          rel="noreferrer"
          aria-label={t('floating.write')}
          title={t('floating.write')}
          initial={{ opacity: 0, y: 20, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.9 }}
          transition={{ duration: 0.35 }}
          className={`fixed bottom-5 right-5 z-40 items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm text-ivory shadow-xl shadow-ink/20 transition-colors hover:bg-gold-dark ${
            onProduct ? 'hidden md:flex' : 'flex'
          }`}
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
            <path d="M9.78 15.17l-.4 4.02c.57 0 .82-.25 1.12-.54l2.69-2.57 5.57 4.08c1.02.57 1.74.27 2.02-.94l3.66-17.15h0c.32-1.5-.54-2.08-1.54-1.71L1.38 9.6c-1.47.57-1.45 1.39-.25 1.76l5.5 1.71L19.4 5.1c.6-.4 1.15-.18.7.22" />
          </svg>
          <span className="hidden sm:inline">{t('floating.write')}</span>
        </motion.a>
      )}
    </AnimatePresence>
  )
}
