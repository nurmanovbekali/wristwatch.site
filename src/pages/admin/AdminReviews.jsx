import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLang } from '../../i18n/index.jsx'
import { supabase } from '../../lib/supabaseClient'

const FILTERS = ['pending', 'approved', 'rejected', 'all']
const STYLE = {
  pending: 'bg-gold/15 text-gold-dark',
  approved: 'bg-green-50 text-green-600',
  rejected: 'bg-red-50 text-red-500',
}

export default function AdminReviews() {
  const { t } = useLang()
  const [reviews, setReviews] = useState([])
  const [products, setProducts] = useState({})
  const [filter, setFilter] = useState('pending')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    const [r, p] = await Promise.all([
      supabase.from('reviews').select('*').order('created_at', { ascending: false }).limit(500),
      supabase.from('products').select('id, name_uz'),
    ])
    setError(r.error ? r.error.message : '')
    setReviews(r.data || [])
    setProducts(Object.fromEntries((p.data || []).map((x) => [x.id, x.name_uz])))
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function setStatus(review, status) {
    const prev = reviews
    setReviews((list) => list.map((x) => (x.id === review.id ? { ...x, status } : x)))
    const { error: err } = await supabase.from('reviews').update({ status }).eq('id', review.id)
    if (err) {
      setReviews(prev)
      setError(err.message)
    }
  }

  async function remove(review) {
    if (!window.confirm(t('admin.confirm_delete'))) return
    const { error: err } = await supabase.from('reviews').delete().eq('id', review.id)
    if (err) setError(err.message)
    else setReviews((list) => list.filter((x) => x.id !== review.id))
  }

  const shown = filter === 'all' ? reviews : reviews.filter((r) => r.status === filter)
  const pendingCount = reviews.filter((r) => r.status === 'pending').length

  return (
    <div>
      <h1 className="mb-6 font-display text-3xl">{t('admin.reviews')}</h1>
      <div className="mb-6 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full border px-4 py-2 text-xs uppercase tracking-wide transition-colors ${filter === f ? 'border-ink bg-ink text-ivory' : 'border-ink/15 text-ink/60 hover:border-gold'}`}
          >
            {t(`admin.review_${f}`)}
            {f === 'pending' && pendingCount > 0 ? ` (${pendingCount})` : ''}
          </button>
        ))}
      </div>

      {error && <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}

      {loading ? (
        <p className="text-ink/40">{t('admin.loading')}</p>
      ) : shown.length === 0 ? (
        <p className="text-ink/40">{t('admin.no_reviews')}</p>
      ) : (
        <div className="space-y-3">
          {shown.map((r) => (
            <div key={r.id} className="rounded-xl border border-ink/10 bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-ink/40">{new Date(r.created_at).toLocaleString('ru-RU')}</p>
                  <p className="mt-1 font-medium">
                    {r.author_name} <span className="text-gold">{'★'.repeat(r.rating)}</span>
                    <span className="text-ink/15">{'★'.repeat(5 - r.rating)}</span>
                  </p>
                  {products[r.product_id] && (
                    <Link to={`/product/${r.product_id}`} target="_blank" className="text-sm text-gold-dark hover:underline">
                      {products[r.product_id]}
                    </Link>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className={`rounded-full px-4 py-1.5 text-xs font-medium uppercase tracking-wide ${STYLE[r.status] || STYLE.pending}`}>
                    {t(`admin.review_${r.status}`)}
                  </span>
                  <span className={`rounded-full px-3 py-1 text-[10px] font-medium uppercase tracking-wide ${r.verified_purchase ? 'bg-green-50 text-green-700' : 'bg-ink/5 text-ink/45'}`}>
                    {t(r.verified_purchase ? 'admin.review_verified' : 'admin.review_unverified')}
                  </span>
                </div>
              </div>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink/70">{r.body}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {r.status !== 'approved' && (
                  <button onClick={() => setStatus(r, 'approved')} className="rounded-full bg-green-600 px-4 py-1.5 text-xs uppercase tracking-wide text-white hover:bg-green-700">{t('admin.approve')}</button>
                )}
                {r.status !== 'rejected' && (
                  <button onClick={() => setStatus(r, 'rejected')} className="rounded-full border border-ink/20 px-4 py-1.5 text-xs uppercase tracking-wide hover:border-gold">{t('admin.reject')}</button>
                )}
                <button onClick={() => remove(r)} className="rounded-full px-4 py-1.5 text-xs uppercase tracking-wide text-red-500 hover:bg-red-50">{t('admin.delete')}</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
