import { useLang } from '../i18n/index.jsx'
import { useWishlist } from '../lib/wishlist'

function Heart({ filled, className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path strokeLinejoin="round" d="M12 20.5s-7.5-4.6-9.2-9.3C1.6 7.9 3.4 4.8 6.6 4.8c1.9 0 3.5 1 5.4 3.1 1.9-2.1 3.5-3.1 5.4-3.1 3.2 0 5 3.1 3.8 6.4-1.7 4.7-9.2 9.3-9.2 9.3z" />
    </svg>
  )
}

export { Heart }

// variant="overlay": mahsulot kartasi ustidagi dumaloq tugma; "inline": mahsulot sahifasidagi tugma.
export default function HeartButton({ productId, variant = 'overlay' }) {
  const { t } = useLang()
  const { has, toggle } = useWishlist()
  const active = has(productId)
  const label = active ? t('wishlist.remove') : t('wishlist.add')

  const onClick = (e) => {
    e.preventDefault()
    e.stopPropagation()
    toggle(productId)
  }

  if (variant === 'inline') {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        aria-label={label}
        title={label}
        className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
          active ? 'border-gold bg-gold/15 text-gold-dark' : 'border-ink/15 text-ink/60 hover:border-gold hover:text-gold-dark'
        }`}
      >
        <Heart filled={active} className="h-4 w-4" />
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={`absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-ivory/90 shadow-md backdrop-blur transition-transform hover:scale-110 ${
        active ? 'text-gold-dark' : 'text-ink/60'
      }`}
    >
      <Heart filled={active} />
    </button>
  )
}
