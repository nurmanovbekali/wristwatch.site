import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useLang } from '../i18n/index.jsx'
import { supabase } from '../lib/supabaseClient'
import { BRAND } from '../lib/config'
import { REGIONS } from '../lib/regions'
import { useCart } from '../lib/cart'
import { formatPhone, formatPrice, normalizePhone, orderErrorKey, submitCartOrder } from '../lib/utils'
import { usePageMeta } from '../lib/seo'
import SafeImage from '../components/SafeImage.jsx'
import OrderReceipt from '../components/OrderReceipt.jsx'
import { buildCart } from '../lib/cartMath'

const EASE = [0.16, 1, 0.3, 1]
const inputCls = (err) =>
  `w-full rounded-xl border bg-transparent px-4 py-3.5 text-[15px] outline-none transition-colors focus:border-gold ${err ? 'border-red-400' : 'border-ink/15'}`

function Field({ label, error, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs uppercase tracking-widest text-mute">{label}</span>
      {children}
      {error && <span className="mt-1.5 block text-sm text-red-500">{error}</span>}
    </label>
  )
}

export default function Cart() {
  const { t, lang } = useLang()
  const { lines, setQty, remove, clear, MAX_QTY } = useCart()
  const [products, setProducts] = useState({})
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [region, setRegion] = useState('')
  const [address, setAddress] = useState('')
  const [comment, setComment] = useState('')
  const [website, setWebsite] = useState('')
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState('idle') // idle | sending | done | error
  const [receipt, setReceipt] = useState(null) // server javobi: ref, jami, qatorlar, kuzatish tokeni
  const [errorKey, setErrorKey] = useState('product.err_generic')
  const doneRef = useRef(null)

  usePageMeta({ title: t('cart.title') })

  const idsKey = lines.map((l) => l.id).join(',')
  useEffect(() => {
    if (status === 'done') return undefined
    if (!lines.length) {
      setLoading(false)
      return undefined
    }
    let active = true
    setLoading(true)
    setLoadFailed(false)
    supabase
      .from('products')
      .select('*')
      .in('id', lines.map((l) => l.id))
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setLoadFailed(true)
          setLoading(false)
          return
        }
        const map = Object.fromEntries((data || []).map((p) => [p.id, p]))
        setProducts(map)
        // Katalogdan olib tashlangan soatlar savatdan avtomatik chiqariladi
        lines.forEach((l) => {
          if (!map[l.id]) remove(l.id)
        })
        setLoading(false)
      })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, status])

  useEffect(() => {
    if (status === 'done') {
      const timer = setTimeout(() => doneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [status])

  // Savat har safar Supabase'dan qayta yuklangan JORIY mahsulotlar bilan hisoblanadi (localStorage dagi narx ishlatilmaydi).
  // Takroriy qatorlar birlashtiriladi; sotuvda yo'q/narxsiz mahsulot bilan buyurtma berib bo'lmaydi. Server baribir qayta hisoblaydi.
  const cart = useMemo(() => buildCart(lines, products), [lines, products])
  const rows = cart.rows
  const hasSoldOut = cart.unavailable.length > 0
  const total = cart.total

  async function handleSubmit(e) {
    e.preventDefault()
    if (status === 'sending' || !rows.length || hasSoldOut) return

    const errs = {}
    if (name.trim().length < 2) errs.name = t('product.err_name')
    const normalized = normalizePhone(phone)
    if (!normalized) errs.phone = t('product.err_phone')
    if (!region) errs.region = t('product.err_region')
    if (address.trim().length < 5) errs.address = t('product.err_address')
    setErrors(errs)
    if (Object.keys(errs).length) return

    if (website) {
      setStatus('done')
      return
    }

    setStatus('sending')
    try {
      const res = await submitCartOrder({
        lines: rows.map((r) => r.line),
        name: name.trim(),
        phone: normalized,
        region,
        address: address.trim(),
        comment: comment.trim(),
        website,
      })
      setReceipt(res)
      clear()
      setStatus('done')
    } catch (err) {
      console.error('Buyurtma xatosi:', err)
      setErrorKey(orderErrorKey(err))
      setStatus('error')
    }
  }

  const wrap = 'mx-auto max-w-5xl px-5 pb-24 pt-32 sm:px-8 sm:pt-40'

  if (status === 'done') {
    return (
      <div className={wrap}>
        <motion.div ref={doneRef} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease: EASE }} className="mx-auto max-w-xl rounded-3xl border border-gold/40 bg-gold/5 p-8 text-center">
          <h1 className="mb-2 font-display text-3xl text-gold-dark">{t('product.success_title')}</h1>
          <p className="mb-2 text-ink/65">{t('product.success_text')}</p>
          <OrderReceipt result={receipt} />
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            {receipt?.token && (
              <Link to={`/track#code=${receipt.token}`} className="rounded-full border border-ink/20 px-6 py-3 text-sm uppercase tracking-widest2 hover:border-gold">
                {t('track.cta')}
              </Link>
            )}
            <Link to="/catalog" className="rounded-full bg-ink px-6 py-3 text-sm uppercase tracking-widest2 text-ivory hover:bg-gold-dark">
              {t('product.back_catalog')}
            </Link>
          </div>
        </motion.div>
      </div>
    )
  }

  return (
    <div className={wrap}>
      <h1 className="mb-10 font-display text-4xl sm:text-5xl">{t('cart.title')}</h1>

      {loading ? (
        <p className="text-mute">{t('common.loading')}</p>
      ) : loadFailed ? (
        <p className="text-mute">{t('product.err_generic')}</p>
      ) : rows.length === 0 ? (
        <div className="py-20 text-center">
          <p className="mb-6 text-mute">{t('cart.empty')}</p>
          <Link to="/catalog" className="rounded-full bg-ink px-7 py-3 text-sm uppercase tracking-widest2 text-ivory hover:bg-gold-dark">
            {t('cart.browse')}
          </Link>
        </div>
      ) : (
        <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <ul className="divide-y divide-ink/10 border-y border-ink/10">
              {rows.map(({ line, product }) => {
                const pname = product[`name_${lang}`] || product.name_uz
                const soldOut = product.in_stock === false
                return (
                  <li key={line.id} className="flex gap-4 py-5">
                    <Link to={`/product/${product.id}`} className="h-24 w-24 flex-shrink-0 overflow-hidden rounded-xl bg-paper">
                      <SafeImage src={product.image_url} alt={pname} className="h-full w-full object-contain" />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link to={`/product/${product.id}`} className="block truncate font-display text-lg hover:text-gold-dark">
                        {pname}
                      </Link>
                      <p className="text-sm font-medium text-gold-dark">{formatPrice(product.price, lang)}</p>
                      {soldOut && <p className="mt-1 text-xs text-red-500">{t('cart.unavailable')}</p>}
                      <div className="mt-3 flex items-center gap-3">
                        <div className="flex items-center rounded-full border border-ink/15">
                          <button type="button" onClick={() => setQty(line.id, line.qty - 1)} disabled={line.qty <= 1} aria-label="−" className="h-9 w-9 text-lg text-ink/60 hover:text-ink disabled:opacity-30">−</button>
                          <span className="w-8 text-center text-sm" aria-live="polite">{line.qty}</span>
                          <button type="button" onClick={() => setQty(line.id, line.qty + 1)} disabled={line.qty >= MAX_QTY} aria-label="+" className="h-9 w-9 text-lg text-ink/60 hover:text-ink disabled:opacity-30">+</button>
                        </div>
                        <button type="button" onClick={() => remove(line.id)} className="text-xs uppercase tracking-wide text-mute hover:text-red-500">
                          {t('cart.remove')}
                        </button>
                      </div>
                    </div>
                    <p className="whitespace-nowrap text-sm font-medium">{formatPrice(Number(product.price) * line.qty, lang)}</p>
                  </li>
                )
              })}
            </ul>
            <div className="mt-6 flex items-center justify-between">
              <span className="text-sm uppercase tracking-widest2 text-mute">{t('cart.total')}</span>
              <span className="font-display text-3xl text-gold-dark">{formatPrice(total, lang)}</span>
            </div>
            <p className="mt-2 text-xs text-mute">{t('cart.price_note')}</p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4 rounded-3xl border border-ink/10 bg-white/60 p-6 sm:p-8">
            <h2 className="font-display text-2xl">{t('cart.checkout_title')}</h2>
            <Field label={t('product.name')} error={errors.name}>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('product.name_ph')} autoComplete="name" maxLength={100} className={inputCls(errors.name)} />
            </Field>
            <Field label={t('product.phone')} error={errors.phone}>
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
                className={inputCls(errors.phone)}
              />
            </Field>
            <Field label={t('product.region')} error={errors.region}>
              <select value={region} onChange={(e) => setRegion(e.target.value)} className={inputCls(errors.region)}>
                <option value="">{t('product.region_ph')}</option>
                {REGIONS.map((r) => (
                  <option key={r.uz} value={r.uz}>{r[lang] || r.uz}</option>
                ))}
              </select>
            </Field>
            <Field label={t('product.address')} error={errors.address}>
              <textarea value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t('product.address_ph')} rows={2} maxLength={300} className={`${inputCls(errors.address)} resize-none`} />
            </Field>
            <Field label={t('product.comment')}>
              <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t('product.comment_ph')} maxLength={500} className={inputCls(false)} />
            </Field>

            <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', height: 0, overflow: 'hidden' }}>
              <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" />
            </div>

            {hasSoldOut && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{t('cart.sold_out_block')}</p>}

            <button type="submit" disabled={status === 'sending' || hasSoldOut} className="w-full rounded-full bg-ink py-4 text-sm uppercase tracking-widest2 text-ivory transition-colors duration-500 hover:bg-gold-dark disabled:opacity-60">
              {status === 'sending' ? t('product.sending') : `${t('product.submit')} · ${formatPrice(total, lang)}`}
            </button>

            {status === 'error' && (
              <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">
                {t(errorKey)}{' '}
                <a href={BRAND.telegramBot} target="_blank" rel="noreferrer" className="underline">{BRAND.telegramBotHandle}</a>
              </p>
            )}
            <p className="text-xs leading-relaxed text-mute">{t('product.secure_note')}</p>
          </form>
        </div>
      )}
    </div>
  )
}
