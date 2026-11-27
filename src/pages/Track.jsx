import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useLang } from '../i18n/index.jsx'
import { supabase } from '../lib/supabaseClient'
import { formatPhone, formatPrice, normalizePhone } from '../lib/utils'
import { usePageMeta } from '../lib/seo'
import { formatToken, normalizeToken, tokenFromHash } from '../lib/tracking'

const STYLE = {
  new: 'bg-gold/15 text-gold-dark',
  processing: 'bg-blue-50 text-blue-600',
  done: 'bg-green-50 text-green-600',
  cancelled: 'bg-red-50 text-red-500',
}

const inputCls = 'w-full rounded-xl border border-ink/15 bg-transparent px-4 py-3.5 text-[15px] outline-none transition-colors focus:border-gold'

export default function Track() {
  const { t, lang } = useLang()
  const location = useLocation()
  // Token URL fragmentida (#code=...) keladi: u serverga/jurnallarga yuborilmaydi. Eski ?code= havolalari qabul qilinmaydi.
  const [code, setCode] = useState(() => formatToken(tokenFromHash(location.hash) || ''))
  const [phone, setPhone] = useState('')
  const [state, setState] = useState('idle') // idle | loading | found | missing | limited | error
  const [order, setOrder] = useState(null)

  // Shaxsiy sahifa: qidiruv tizimlariga ko'rsatilmaydi
  usePageMeta({ title: t('track.title'), description: t('track.subtitle'), noindex: true })

  useEffect(() => {
    const fromHash = tokenFromHash(location.hash)
    if (fromHash) setCode(formatToken(fromHash))
  }, [location.hash])

  async function handleSubmit(e) {
    e.preventDefault()
    if (state === 'loading') return
    const normalized = normalizePhone(phone)
    const clean = code.trim().replace(/^#/, '')
    // 32 belgili token yoki eski (v1.3) 8 belgili raqam
    const token = normalizeToken(clean)
    const legacy = /^[0-9a-f]{8}$/i.test(clean) ? clean.toLowerCase() : null
    if ((!token && !legacy) || !normalized) {
      setState('missing')
      return
    }
    setState('loading')
    const { data, error } = await supabase.rpc('track_order', { p_code: token || legacy, p_phone: normalized })
    if (error) {
      console.error('Kuzatish xatosi:', error)
      setState('error')
      return
    }
    const row = Array.isArray(data) ? data[0] : data
    if (row?.error === 'rate_limited') {
      setState('limited')
      return
    }
    if (!row?.ok) {
      setState('missing')
      return
    }
    setOrder(row)
    setState('found')
  }

  return (
    <div className="mx-auto max-w-xl px-5 pb-24 pt-32 sm:px-8 sm:pt-40">
      <h1 className="mb-3 text-center font-display text-4xl sm:text-5xl">{t('track.title')}</h1>
      <p className="mb-10 text-center text-mute">{t('track.subtitle')}</p>

      <form onSubmit={handleSubmit} noValidate className="space-y-4 rounded-3xl border border-ink/10 bg-white/60 p-6 sm:p-8">
        <label className="block">
          <span className="mb-1.5 block text-xs uppercase tracking-widest text-mute">{t('track.code')}</span>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" maxLength={48} autoComplete="off" spellCheck={false} className={`${inputCls} font-mono text-sm uppercase tracking-wider`} />
          <span className="mt-1.5 block text-xs text-mute">{t('track.code_hint')}</span>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs uppercase tracking-widest text-mute">{t('product.phone')}</span>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            onBlur={() => {
              const n = normalizePhone(phone)
              if (n) setPhone(formatPhone(n))
            }}
            placeholder={t('product.phone_ph')}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={20}
            className={inputCls}
          />
        </label>
        <button type="submit" disabled={state === 'loading'} className="w-full rounded-full bg-ink py-4 text-sm uppercase tracking-widest2 text-ivory transition-colors hover:bg-gold-dark disabled:opacity-60">
          {state === 'loading' ? t('product.sending') : t('track.check')}
        </button>
      </form>

      {state === 'missing' && <p className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{t('track.not_found')}</p>}
      {state === 'limited' && <p className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{t('track.rate_limited')}</p>}
      {state === 'error' && <p className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{t('product.err_generic')}</p>}

      {state === 'found' && order && (
        <div className="mt-6 rounded-3xl border border-gold/40 bg-gold/5 p-6 sm:p-8" aria-live="polite">
          <p className="mb-3 text-xs tracking-wide text-mute">
            #{order.ref} · {new Date(order.created_at).toLocaleString('ru-RU')}
          </p>
          {/* Faqat minimal ma'lumot: qatorlar, jami, holat. Manzil, izoh, ism, telefon ko'rsatilmaydi. */}
          <ul className="mb-3 divide-y divide-ink/10 text-sm">
            {(order.items || []).map((it, i) => (
              <li key={i} className="flex justify-between gap-3 py-2">
                <span>{it.name}{Number(it.qty) > 1 ? ` ×${it.qty}` : ''}</span>
                <span className="whitespace-nowrap">{formatPrice(Number(it.price) * Number(it.qty), lang)}</span>
              </li>
            ))}
          </ul>
          <p className="mb-4 text-sm font-medium text-gold-dark">{t('cart.total')}: {formatPrice(order.total, lang)}</p>
          <span className={`inline-block rounded-full px-4 py-1.5 text-xs font-medium uppercase tracking-wide ${STYLE[order.status] || STYLE.new}`}>
            {t(`track.status_${order.status || 'new'}`)}
          </span>
        </div>
      )}
    </div>
  )
}
