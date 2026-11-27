import { useState } from 'react'
import { useLang } from '../../i18n/index.jsx'
import { supabase } from '../../lib/supabaseClient'

// Admin diagnostikasi: so'rov ADMIN sessiyasi (Supabase JWT) bilan yuboriladi; server uni is_admin() orqali tekshiradi.
// Ommaviy (anonim) so'rovga to'liq diagnostika qaytmaydi. Chat ID lar serverda maskalanadi.
export default function Diagnostics() {
  const { t } = useLang()
  const [state, setState] = useState('idle') // idle | loading | ok | denied | error
  const [data, setData] = useState(null)

  async function run() {
    setState('loading')
    try {
      const { data: s } = await supabase.auth.getSession()
      const jwt = s?.session?.access_token
      if (!jwt) return setState('denied')
      const res = await fetch('/.netlify/functions/notify-order?check=1', { headers: { Authorization: `Bearer ${jwt}` } })
      if (res.status === 401) return setState('denied')
      if (!res.ok) return setState('error')
      setData(await res.json())
      return setState('ok')
    } catch {
      return setState('error')
    }
  }

  return (
    <div className="px-4">
      <button onClick={run} disabled={state === 'loading'} className="text-left text-sm text-ivory/50 hover:text-gold-light disabled:opacity-50">
        {state === 'loading' ? t('admin.loading') : t('admin.diagnostics')}
      </button>
      {state === 'denied' && <p className="mt-1 text-xs text-red-400">{t('admin.diagnostics_denied')}</p>}
      {state === 'error' && <p className="mt-1 text-xs text-red-400">{t('product.err_generic')}</p>}
      {state === 'ok' && data && (
        <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-ivory/5 p-2 text-[10px] leading-snug text-ivory/70">{JSON.stringify(data, null, 1)}</pre>
      )}
    </div>
  )
}
