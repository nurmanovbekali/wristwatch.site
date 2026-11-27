import { useState } from 'react'
import { useLang } from '../i18n/index.jsx'
import { formatPrice } from '../lib/utils'
import { formatToken } from '../lib/tracking'

// Buyurtma tasdig'i: ma'lumotlar SERVER javobidan (bazadagi nom/narx/jami), brauzerdagi taxminiy hisobdan emas.
// Kuzatish tokeni faqat shu yerda BIR MARTA ko'rsatiladi (bazada faqat hash saqlanadi).
export default function OrderReceipt({ result }) {
  const { t, lang } = useLang()
  const [copied, setCopied] = useState(false)
  if (!result) return null
  const token = result.token ? formatToken(result.token) : ''

  async function copy() {
    try {
      await navigator.clipboard.writeText(token)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* nusxalab bo'lmadi */
    }
  }

  return (
    <>
      {result.ref && <p className="mb-4 text-sm tracking-wide text-mute">{t('product.order_no', { id: result.ref })}</p>}
      {result.items?.length > 0 && (
        <ul className="mx-auto mb-4 max-w-sm divide-y divide-ink/10 text-left text-sm">
          {result.items.map((it, i) => (
            <li key={i} className="flex justify-between gap-3 py-2">
              <span>{it.name} ×{it.qty}</span>
              <span className="whitespace-nowrap">{formatPrice(Number(it.price) * Number(it.qty), lang)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-3 py-2 font-medium">
            <span>{t('cart.total')}</span>
            <span className="text-gold-dark">{formatPrice(result.total, lang)}</span>
          </li>
        </ul>
      )}
      {token && (
        <div className="mx-auto mb-6 max-w-sm rounded-2xl border border-ink/10 bg-white/70 p-4">
          <p className="mb-1 text-xs uppercase tracking-widest text-mute">{t('track.token_label')}</p>
          <p className="break-all font-mono text-sm tracking-wider" data-testid="tracking-token">{token}</p>
          <button type="button" onClick={copy} className="mt-2 text-xs uppercase tracking-wide text-gold-dark hover:underline">
            {copied ? t('track.copied') : t('track.copy')}
          </button>
          <p className="mt-2 text-xs text-mute">{t('track.token_note')}</p>
        </div>
      )}
    </>
  )
}
