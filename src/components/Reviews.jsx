import { useEffect, useState } from 'react'
import { useLang } from '../i18n/index.jsx'
import { supabase } from '../lib/supabaseClient'
import { normalizePhone } from '../lib/utils'
import { normalizeToken } from '../lib/tracking'

function Stars({ value, size = 'text-lg' }) {
  return (
    <span className={`${size} tracking-widest text-gold`} aria-label={`${value} / 5`}>
      {'★'.repeat(value)}
      <span className="text-ink/15">{'★'.repeat(5 - value)}</span>
    </span>
  )
}

const inputCls = 'w-full rounded-xl border border-ink/15 bg-transparent px-4 py-3 text-[15px] outline-none transition-colors focus:border-gold'

const LIST_LIMIT = 50
const VERIFY_ERRORS = ['order_not_completed', 'purchase_not_verified', 'already_reviewed', 'rate_limited']

// Sharhlar: faqat admin tasdiqlaganlari ko'rinadi. Yangi sharh avval "kutilmoqda" holatida saqlanadi.
// "Tasdiqlangan xarid" belgisi FAQAT bazada verified_purchase=true bo'lgan sharhlarda chiqadi (buyurtma tokeni + telefon tekshirilgan).
// Reyting va soni BARCHA tasdiqlangan sharhlardan (review_summary RPC) hisoblanadi — ro'yxatdagi oxirgi 50 tadan emas.
export default function Reviews({ productId, onSummary }) {
  const { t } = useLang()
  const [reviews, setReviews] = useState([])
  const [summary, setSummary] = useState({ count: 0, avg: 0, verified: 0 })
  const [name, setName] = useState('')
  const [rating, setRating] = useState(5)
  const [body, setBody] = useState('')
  const [token, setToken] = useState('')
  const [phone, setPhone] = useState('')
  const [website, setWebsite] = useState('')
  const [status, setStatus] = useState('idle') // idle | sending | done | doneVerified | error | limit
  const [formError, setFormError] = useState('')

  useEffect(() => {
    let active = true
    supabase
      .from('reviews')
      .select('id, author_name, rating, body, created_at, verified_purchase')
      .eq('product_id', productId)
      .eq('status', 'approved')
      .order('created_at', { ascending: false })
      .limit(LIST_LIMIT)
      .then(({ data, error }) => {
        if (!active || error) return
        setReviews(data || [])
      })
    supabase.rpc('review_summary', { p_product_id: productId }).then(({ data, error }) => {
      if (!active || error) return
      const row = Array.isArray(data) ? data[0] : data
      const count = Number(row?.review_count) || 0
      setSummary({ count, avg: count ? Number(row.average_rating) || 0 : 0, verified: Number(row?.verified_count) || 0 })
    })
    return () => {
      active = false
    }
  }, [productId])

  const { count, avg, verified } = summary

  useEffect(() => {
    onSummary?.(count ? { count, avg: Math.round(avg * 10) / 10 } : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, avg])

  async function handleSubmit(e) {
    e.preventDefault()
    if (status === 'sending') return
    if (name.trim().length < 2 || body.trim().length < 5) {
      setFormError(t('reviews.err_fields'))
      return
    }
    const wantsVerify = token.trim() !== '' || phone.trim() !== ''
    let normalizedPhone = null
    let normalizedToken = null
    if (wantsVerify) {
      normalizedPhone = normalizePhone(phone)
      normalizedToken = normalizeToken(token)
      if (!normalizedPhone || !normalizedToken) {
        setFormError(t('reviews.err_verify'))
        return
      }
    }
    setFormError('')
    if (website) {
      setStatus('done')
      return
    }
    setStatus('sending')
    const { data, error } = await supabase.rpc('submit_review', {
      p_product_id: productId,
      p_author_name: name.trim(),
      p_rating: rating,
      p_body: body.trim(),
      p_token: normalizedToken,
      p_phone: normalizedPhone,
    })
    if (error) {
      console.error('Sharh xatosi:', error)
      setStatus(String(error.message || '').includes('too_many_reviews') ? 'limit' : 'error')
      return
    }
    if (data && data.ok === false) {
      // Xaridni tasdiqlab bo'lmadi: sharh SAQLANMAYDI (jim "tasdiqlanmagan" bo'lib ketmaydi) — foydalanuvchi tuzatadi yoki maydonlarni bo'shatadi
      setFormError(t(VERIFY_ERRORS.includes(data.error) ? `reviews.err_${data.error}` : 'reviews.err_verify'))
      setStatus('idle')
      return
    }
    setName('')
    setBody('')
    setRating(5)
    setToken('')
    setPhone('')
    setStatus(data?.verified ? 'doneVerified' : 'done')
  }

  return (
    <section className="mt-20" aria-labelledby="reviews-title">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
        <h2 id="reviews-title" className="font-display text-3xl">{t('reviews.title')}</h2>
        {count > 0 && (
          <p className="flex items-center gap-2 text-sm text-mute">
            <Stars value={Math.round(avg)} /> {avg.toFixed(1)} · {t('reviews.count', { n: count })}
            {verified > 0 && <span className="text-mute"> · {t('reviews.verified_count', { n: verified })}</span>}
          </p>
        )}
      </div>

      <div className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
        <div>
          {count === 0 ? (
            <p className="text-mute">{t('reviews.empty')}</p>
          ) : (
            <ul className="space-y-5">
              {reviews.map((r) => (
                <li key={r.id} className="rounded-2xl border border-ink/10 bg-white/50 p-5">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <span className="font-medium">
                      {r.author_name}
                      {r.verified_purchase && (
                        <span className="ml-2 rounded-full bg-green-50 px-2.5 py-0.5 align-middle text-[10px] font-medium uppercase tracking-wide text-green-700">
                          {t('reviews.verified_badge')}
                        </span>
                      )}
                    </span>
                    <Stars value={r.rating} size="text-sm" />
                  </div>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-ink/65">{r.body}</p>
                  <p className="mt-2 text-xs text-mute">{new Date(r.created_at).toLocaleDateString('ru-RU')}</p>
                </li>
              ))}
            </ul>
          )}
          {count > reviews.length && reviews.length > 0 && <p className="mt-4 text-xs text-mute">{t('reviews.showing_latest', { shown: reviews.length, n: count })}</p>}
          {count > 0 && <p className="mt-4 text-xs text-mute">{t('reviews.unverified_note')}</p>}
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-3 self-start rounded-3xl border border-ink/10 bg-white/60 p-6">
          <h3 className="font-display text-xl">{t('reviews.write')}</h3>
          {status === 'done' || status === 'doneVerified' ? (
            <p className="rounded-xl bg-gold/10 px-4 py-3 text-sm text-gold-dark">{t(status === 'doneVerified' ? 'reviews.thanks_verified' : 'reviews.thanks')}</p>
          ) : (
            <>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('reviews.name')} maxLength={60} autoComplete="name" className={inputCls} />
              <div className="flex items-center gap-1" role="radiogroup" aria-label={t('reviews.rating')}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={rating === n}
                    aria-label={`${n} / 5`}
                    onClick={() => setRating(n)}
                    className={`text-2xl transition-transform hover:scale-110 ${n <= rating ? 'text-gold' : 'text-ink/15'}`}
                  >
                    ★
                  </button>
                ))}
              </div>
              <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={t('reviews.body')} rows={4} maxLength={1000} className={`${inputCls} resize-none`} />
              <fieldset className="space-y-2 rounded-xl border border-ink/10 p-3">
                <legend className="px-1 text-xs uppercase tracking-widest text-mute">{t('reviews.verify_title')}</legend>
                <p className="text-xs leading-relaxed text-mute">{t('reviews.verify_hint')}</p>
                <input value={token} onChange={(e) => setToken(e.target.value)} placeholder={t('reviews.token_ph')} maxLength={48} autoComplete="off" spellCheck={false} className={`${inputCls} font-mono text-sm uppercase`} />
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t('reviews.phone_ph')} type="tel" inputMode="tel" autoComplete="tel" maxLength={20} className={inputCls} />
              </fieldset>
              <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', height: 0, overflow: 'hidden' }}>
                <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" />
              </div>
              {formError && <p className="text-sm text-red-500">{formError}</p>}
              {status === 'error' && <p className="text-sm text-red-500">{t('product.err_generic')}</p>}
              {status === 'limit' && <p className="text-sm text-red-500">{t('reviews.err_limit')}</p>}
              <button type="submit" disabled={status === 'sending'} className="w-full rounded-full bg-ink py-3 text-sm uppercase tracking-widest2 text-ivory transition-colors hover:bg-gold-dark disabled:opacity-60">
                {status === 'sending' ? t('product.sending') : t('reviews.submit')}
              </button>
              <p className="text-xs text-mute">{t('reviews.moderation_note')}</p>
            </>
          )}
        </form>
      </div>
    </section>
  )
}
